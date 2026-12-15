/* ============================================================
   DevTools — 브라우저 로컬 유틸리티 (DOM 비의존, 100% 클라이언트 계산)
   1) JSON → Java record/class   2) Java → JSON 샘플
   3) SQL 바인드 치환            4) Cron 해석·다음 실행 시각
   5) JWT 디코더
   ============================================================ */
(function (g) {
  'use strict';

  /* ------------------------------------------------------------ 공통 */
  var JAVA_KEYWORDS = ('abstract assert boolean break byte case catch char class const continue default do double else enum ' +
    'extends final finally float for goto if implements import instanceof int interface long native new package private ' +
    'protected public return short static strictfp super switch synchronized this throw throws transient try void ' +
    'volatile while var record yield sealed permits non-sealed true false null').split(' ');

  function isKeyword(s) { return JAVA_KEYWORDS.indexOf(s) >= 0; }

  function pascal(s) {
    var parts = String(s || '').split(/[^0-9a-zA-Z]+/).filter(Boolean);
    var out = parts.map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join('');
    if (!out) out = 'Value';
    if (/^[0-9]/.test(out)) out = '_' + out;
    return out;
  }

  function camel(s) {
    var p = pascal(s);
    return p.charAt(0).toLowerCase() + p.slice(1);
  }

  function fieldName(key) {
    var raw = String(key == null ? '' : key).trim();
    var name = raw.replace(/[^0-9a-zA-Z_$]/g, '_');
    /* snake_case·kebab 는 Java 관례(camelCase)로 바꾸고 원래 키는 @JsonProperty로 남긴다 */
    if (name.indexOf('_') >= 0) {
      name = name.replace(/_+([0-9a-zA-Z])/g, function (m, c) { return c.toUpperCase(); });
      name = name.replace(/_+/g, '');
    }
    if (!name) name = 'value';
    if (/^[0-9]/.test(name)) name = '_' + name;
    if (isKeyword(name)) name = name + '_';
    return name;
  }

  function singular(key) {
    var s = String(key || '');
    if (/ies$/i.test(s)) return s.slice(0, -3) + 'y';
    if (/(ses|xes|zes|ches|shes)$/i.test(s)) return s.slice(0, -2);
    if (/s$/i.test(s) && !/ss$/i.test(s) && s.length > 3) return s.slice(0, -1);
    return s;
  }

  function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /* ------------------------------------------------------------ JSON → Java */
  function inferType(value, key, ctx) {
    if (value === null) return { type: 'String', note: 'null 허용' };
    if (Array.isArray(value)) {
      if (!value.length) return { type: 'List<Object>', note: '빈 배열' };
      var el = inferType(value[0], singular(key), ctx);
      return { type: 'List<' + el.type + '>' };
    }
    if (isPlainObject(value)) {
      var name = ctx.uniqueName(pascal(key));
      ctx.build(name, value);
      return { type: name };
    }
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return {
        type: 'java.time.OffsetDateTime', note: null, hint: 'ISO-8601 문자열'
      };
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { type: 'java.time.LocalDate', note: null };
      return { type: 'String' };
    }
    if (typeof value === 'number') {
      var isInt = Math.floor(value) === value && Math.abs(value) < 1e15;
      if (isInt) return { type: ctx.opts.bigDecimal ? 'java.math.BigDecimal' : 'long' };
      return { type: ctx.opts.bigDecimal ? 'java.math.BigDecimal' : 'double' };
    }
    if (typeof value === 'boolean') return { type: 'boolean' };
    return { type: 'Object' };
  }

  function jsonToJava(input, opts) {
    var o = opts || {};
    var opts2 = { record: o.style !== 'class', bigDecimal: !!o.bigDecimal, jackson: !!o.jackson, lombok: o.lombok !== false };
    var root;
    try {
      root = typeof input === 'string' ? JSON.parse(input) : input;
    } catch (e) {
      return { ok: false, error: 'JSON 파싱 실패: ' + e.message };
    }
    if (root === null || typeof root !== 'object') {
      return { ok: false, error: '최상위 값이 객체나 배열이어야 합니다.' };
    }
    var rootIsArray = Array.isArray(root);
    var sample = rootIsArray ? root[0] : root;
    if (!isPlainObject(sample)) {
      return { ok: false, error: '배열 안에 객체가 하나 이상 있어야 타입을 만들 수 있습니다.' };
    }
    var used = {};
    var ctx = {
      opts: opts2,
      types: [],
      uniqueName: function (base) {
        var name = base, i = 2;
        while (used[name]) { name = base + i; i++; }
        var entry = { name: name, fields: [], built: false };
        used[name] = entry;
        ctx.types.push(entry);
        return name;
      },
      build: function (name, obj) {
        var entry = used[name];
        if (entry && entry.built) return name;
        if (!entry) { entry = { name: name, fields: [], built: false }; used[name] = entry; ctx.types.push(entry); }
        Object.keys(obj).forEach(function (key) {
          var t = inferType(obj[key], key, ctx);
          entry.fields.push({ key: key, name: fieldName(key), type: t.type, note: t.note });
        });
        entry.built = true;
        return name;
      }
    };

    var rootName = pascal(o.className || 'Root');
    if (used[rootName]) rootName = rootName + 'Dto';
    ctx.build(rootName, sample);

    var imports = {};
    ctx.types.forEach(function (t) {
      t.fields.forEach(function (f) {
        if (f.type.indexOf('List<') === 0) imports['java.util.List'] = 1;
        if (f.type.indexOf('java.') === 0) imports[f.type] = 1;
      });
    });
    var importList = Object.keys(imports).sort();

    var out = [];
    if (o.packageName) out.push('package ' + o.packageName + ';', '');
    if (importList.length) {
      out.push(importList.map(function (i) { return 'import ' + i + ';'; }).join('\n'), '');
    }
    ctx.types.forEach(function (t) {
      if (opts2.record) {
        if (opts2.jackson) out.push('@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)');
        out.push('public record ' + t.name + '(');
        var lines = t.fields.map(function (f, i) {
          var ann = opts2.jackson && f.name !== f.key
            ? '    @com.fasterxml.jackson.annotation.JsonProperty("' + f.key + '") ' : '    ';
          return ann + f.type + ' ' + f.name + (i < t.fields.length - 1 ? ',' : '');
        });
        out.push(lines.join('\n'));
        out.push(') {}', '');
      } else {
        if (opts2.lombok) out.push('@lombok.Data');
        if (opts2.jackson) out.push('@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)');
        out.push('public class ' + t.name + ' {');
        t.fields.forEach(function (f) {
          if (opts2.jackson && f.name !== f.key) {
            out.push('    @com.fasterxml.jackson.annotation.JsonProperty("' + f.key + '")');
          }
          out.push('    private ' + f.type + ' ' + f.name + ';');
        });
        out.push('}', '');
      }
    });

    return {
      ok: true,
      code: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n',
      rootName: rootName,
      rootIsArray: rootIsArray,
      typeCount: ctx.types.length,
      fieldCount: ctx.types.reduce(function (a, t) { return a + t.fields.length; }, 0),
      warnings: ctx.types.reduce(function (acc, t) {
        t.fields.forEach(function (f) { if (f.note) acc.push(t.name + '.' + f.name + ': ' + f.note); });
        return acc;
      }, [])
    };
  }

  /* ------------------------------------------------------------ Java → JSON 샘플 */
  function sampleValue(type) {
    var t = String(type).replace(/\s+/g, '');
    var listMatch = t.match(/^(?:List|Set|Collection|ArrayList)<(.+)>$/);
    if (listMatch) return [sampleValue(listMatch[1])];
    if (t.indexOf('[]') > 0) return [sampleValue(t.replace('[]', ''))];
    if (/^(Map|HashMap|JSONObject)/.test(t)) return { key: 'value' };
    if (/^(String|CharSequence)$/.test(t)) return 'string';
    if (/^(int|Integer|long|Long|short|Short|byte|Byte|BigInteger)$/.test(t)) return 0;
    if (/^(double|Double|float|Float|BigDecimal)$/.test(t)) return 0.0;
    if (/^(boolean|Boolean)$/.test(t)) return false;
    if (/^LocalDate$/.test(t)) return '2026-01-01';
    if (/^(LocalDateTime|OffsetDateTime|ZonedDateTime|Date|Instant)$/.test(t)) return '2026-01-01T09:00:00+09:00';
    return null;
  }

  function javaToJsonSample(source, opts) {
    var o = opts || {};
    var src = String(source || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    var fields = [];
    var rec = src.match(/record\s+\w+\s*\(([\s\S]*?)\)\s*\{/);
    if (rec) {
      var params = rec[1].split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      params.forEach(function (p) {
        var m = p.replace(/@\w+(\([^)]*\))?/g, '').trim().match(/^([\w.$]+(?:<[^>]*>)?(?:\[\])?)\s+(\w+)$/);
        if (m) fields.push({ type: m[1], name: m[2] });
      });
    }
    if (!fields.length) {
      var re = /(?:private|protected|public)\s+(?:final\s+)?([\w.$]+(?:<[^>]*>)?(?:\[\])?)\s+(\w+)\s*[;=]/g;
      var m2;
      while ((m2 = re.exec(src)) !== null) {
        if (/static|final\s+static/.test(m2[0])) continue;
        fields.push({ type: m2[1], name: m2[2] });
      }
    }
    if (!fields.length) {
      return { ok: false, error: '필드를 찾지 못했습니다. record 헤더나 private 필드 선언을 붙여넣어 주세요.' };
    }
    var obj = {};
    fields.forEach(function (f) {
      var name = o.snakeCase ? f.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase() : f.name;
      obj[name] = sampleValue(f.type);
    });
    return { ok: true, json: JSON.stringify(obj, null, 2), fields: fields };
  }

  /* ------------------------------------------------------------ SQL 바인드 */
  function parseParams(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return { style: 'empty', list: [] };
    if (text.charAt(0) === '[' || text.charAt(0) === '{') {
      try {
        var v = JSON.parse(text);
        if (Array.isArray(v)) return { style: 'array', list: v };
        var keys = Object.keys(v);
        return {
          style: 'named', map: v,
          list: keys.map(function (k) { return v[k]; })
        };
      } catch (e) { /* 아래 라인 파싱으로 */ }
    }
    var lines = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
    var named = {}, positional = [], anyNamed = false;
    lines.forEach(function (l) {
      var m = /^([A-Za-z_][\w.]*)\s*[=:]\s*([\s\S]*)$/.exec(l);
      if (m) { named[m[1]] = coerce(m[2]); anyNamed = true; }
      else positional.push(coerce(l));
    });
    if (anyNamed) {
      return { style: 'named', map: named, list: positional };
    }
    if (lines.length === 1 && lines[0].indexOf(',') >= 0) {
      return { style: 'array', list: lines[0].split(',').map(function (s) { return coerce(s.trim()); }) };
    }
    return { style: 'array', list: lines.map(coerce) };
  }

  function coerce(s) {
    var t = String(s).trim();
    if (t === '') return '';
    if (/^null$/i.test(t)) return null;
    if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
    if (/^-?\d+$/.test(t) && Math.abs(Number(t)) < 1e15) return Number(t);
    if (/^-?\d*\.\d+$/.test(t)) return Number(t);
    if ((t.charAt(0) === '"' && t.charAt(t.length - 1) === '"') ||
        (t.charAt(0) === "'" && t.charAt(t.length - 1) === "'")) return t.slice(1, -1);
    return s;
  }

  function sqlLiteral(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (Array.isArray(v) || isPlainObject(v)) {
      return "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
    }
    return "'" + String(v).replace(/'/g, "''") + "'";
  }

  function bindSql(sql, rawParams) {
    var text = String(sql || '');
    if (!text.trim()) return { ok: false, error: 'SQL을 입력하세요.' };
    var p = parseParams(rawParams);
    var out = '';
    var table = [];
    var i = 0, paramIndex = 0, posIndex = 0;
    var namedUsed = {};

    function lookupNamed(name) {
      if (!p.map) return undefined;
      if (Object.prototype.hasOwnProperty.call(p.map, name)) return p.map[name];
      var hit = Object.keys(p.map).filter(function (k) { return k.toLowerCase() === String(name).toLowerCase(); })[0];
      if (hit != null) return p.map[hit];
      return undefined;
    }
    function nextPositional() {
      if (!p.list || posIndex >= p.list.length) return undefined;
      return p.list[posIndex++];
    }

    while (i < text.length) {
      var ch = text.charAt(i);
      if (ch === "'" || ch === '"') {
        var quote = ch;
        out += ch; i++;
        while (i < text.length) {
          if (text.charAt(i) === quote && text.charAt(i + 1) === quote) { out += quote + quote; i += 2; continue; }
          out += text.charAt(i);
          if (text.charAt(i) === quote) { i++; break; }
          i++;
        }
        continue;
      }
      if (ch === '-' && text.charAt(i + 1) === '-') {
        var nl = text.indexOf('\n', i);
        if (nl < 0) { out += text.slice(i); break; }
        out += text.slice(i, nl); i = nl; continue;
      }
      if (ch === '/' && text.charAt(i + 1) === '*') {
        var end = text.indexOf('*/', i + 2);
        if (end < 0) { out += text.slice(i); break; }
        out += text.slice(i, end + 2); i = end + 2; continue;
      }
      if (ch === '?') {
        var v = nextPositional();
        if (v === undefined) {
          out += '?';
          table.push({ index: ++paramIndex, name: '#?', value: '(없음)', literal: '?', missing: true });
        } else {
          out += sqlLiteral(v);
          paramIndex++;
          table.push({ index: paramIndex, name: '#' + paramIndex, value: describe(v), literal: sqlLiteral(v) });
        }
        i++;
        continue;
      }
      if (ch === ':' && text.charAt(i + 1) === ':') { out += '::'; i += 2; continue; }
      if ((ch === ':' || (ch === '#' && text.charAt(i + 1) === '{'))) {
        var m = null, consumed = 0;
        if (ch === ':') {
          m = /^:([A-Za-z_][\w.]*)/.exec(text.slice(i));
          if (m) consumed = m[0].length;
        } else {
          m = /^#\{([^}]+)\}/.exec(text.slice(i));
          if (m) consumed = m[0].length;
        }
        if (m) {
          var name = m[1].trim();
          var val = lookupNamed(name);
          namedUsed[name] = 1;
          if (val === undefined) {
            out += text.substr(i, consumed);
            table.push({ index: table.length + 1, name: name, value: '(없음)', literal: text.substr(i, consumed), missing: true });
          } else {
            out += sqlLiteral(val);
            table.push({ index: table.length + 1, name: name, value: describe(val), literal: sqlLiteral(val) });
          }
          i += consumed;
          continue;
        }
      }
      out += ch; i++;
    }

    var missing = table.filter(function (t) { return t.missing; });
    return {
      ok: true,
      sql: out,
      table: table,
      count: table.length,
      style: p.style,
      missing: missing.length,
      unused: (p.style === 'named' && p.map)
        ? Object.keys(p.map).filter(function (k) { return !namedUsed[k]; })
        : []
    };
  }

  function describe(v) {
    if (v === null) return 'null';
    if (typeof v === 'string') return v;
    return String(v);
  }

  /* ------------------------------------------------------------ Cron */
  var MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  var DOW_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var MACROS = {
    '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *',
    '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *',
    '@hourly': '0 * * * *'
  };

  function parseField(str, min, max, names) {
    var s = String(str).trim();
    if (s === '' || s === '*' || s === '?') {
      var all = [];
      for (var v = min; v <= max; v++) all.push(v);
      return { ok: true, values: all, wildcard: true };
    }
    var set = {};
    var parts = s.split(',');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) return { ok: false, error: '"' + s + '" 안에 빈 항목이 있습니다.' };
      var step = 1;
      var stepSplit = part.split('/');
      if (stepSplit.length > 1) {
        step = parseInt(stepSplit[1], 10);
        if (!isFinite(step) || step <= 0) return { ok: false, error: '스텝 값이 올바르지 않습니다: ' + part };
        part = stepSplit[0];
      }
      var lo, hi;
      if (part === '*' || part === '?') { lo = min; hi = max; }
      else if (part.indexOf('-') > 0) {
        var ab = part.split('-');
        lo = tokenValue(ab[0], names);
        hi = tokenValue(ab[1], names);
      } else {
        lo = tokenValue(part, names);
        hi = stepSplit.length > 1 ? max : lo;
      }
      if (!isFinite(lo) || !isFinite(hi)) return { ok: false, error: '값을 해석할 수 없습니다: ' + part };
      if (lo < min || hi > max || lo > hi) {
        return { ok: false, error: '범위를 벗어났습니다(허용 ' + min + '~' + max + '): ' + part };
      }
      for (var v2 = lo; v2 <= hi; v2 += step) set[v2] = 1;
    }
    return { ok: true, values: Object.keys(set).map(Number).sort(function (a, b) { return a - b; }), wildcard: false };
  }

  function tokenValue(tok, names) {
    var t = String(tok).trim().toUpperCase();
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    if (names && names[t] != null) return names[t];
    return NaN;
  }

  function parseCron(expr) {
    var raw = String(expr || '').trim();
    if (!raw) return { ok: false, error: 'Cron 식을 입력하세요.' };
    var lower = raw.toLowerCase();
    if (MACROS[lower]) raw = MACROS[lower];
    var parts = raw.split(/\s+/);
    if (parts.length !== 5 && parts.length !== 6) {
      return { ok: false, error: '5개(분 시 일 월 요일) 또는 6개(초 포함) 필드가 필요합니다. 현재 ' + parts.length + '개입니다.' };
    }
    var hasSec = parts.length === 6;
    var p = hasSec ? parts.slice(1) : parts;
    var monthNames = {};
    MONTH_NAMES.forEach(function (n, i) { monthNames[n] = i + 1; });
    var dowNames = {};
    DOW_NAMES.forEach(function (n, i) { dowNames[n] = i; });

    var sec = hasSec ? parseField(parts[0], 0, 59, null) : { ok: true, values: [0], wildcard: false };
    var min = parseField(p[0], 0, 59, null);
    var hour = parseField(p[1], 0, 23, null);
    var dom = parseField(p[2], 1, 31, null);
    var mon = parseField(p[3], 1, 12, monthNames);
    var dow = parseField(p[4], 0, 7, dowNames);
    var err = [sec, min, hour, dom, mon, dow].filter(function (f) { return !f.ok; })[0];
    if (err) return { ok: false, error: err.error };
    if (!sec.values.length || !min.values.length || !hour.values.length || !dom.values.length || !mon.values.length) {
      return { ok: false, error: '실행 시각이 존재하지 않는 식입니다.' };
    }
    var dowSet = {};
    dow.values.forEach(function (d) { dowSet[d % 7] = 1; });
    return {
      ok: true,
      hasSeconds: hasSec,
      sec: sec, min: min, hour: hour, dom: dom, mon: mon, dow: dow,
      dowValues: Object.keys(dowSet).map(Number).sort(function (a, b) { return a - b; })
    };
  }

  function cronMatches(f, d) {
    function has(set, v) { return set.indexOf(v) >= 0; }
    if (!has(f.mon.values, d.getMonth() + 1)) return false;
    var domHit = has(f.dom.values, d.getDate());
    var dowHit = has(f.dowValues, d.getDay());
    if (f.dom.wildcard && f.dow.wildcard) { /* 둘 다 * → 통과 */ }
    else if (f.dom.wildcard) { if (!dowHit) return false; }
    else if (f.dow.wildcard) { if (!domHit) return false; }
    else if (!domHit && !dowHit) return false;
    if (!has(f.hour.values, d.getHours())) return false;
    if (!has(f.min.values, d.getMinutes())) return false;
    if (f.hasSeconds && !has(f.sec.values, d.getSeconds())) return false;
    return true;
  }

  function nextRuns(f, fromDate, count) {
    var list = [];
    var start = new Date(fromDate.getTime());
    start.setMilliseconds(0);
    var startMs = start.getTime();
    var y0 = start.getFullYear();
    var secs = f.hasSeconds ? f.sec.values : [0];
    outer:
    for (var y = y0; y <= y0 + 8; y++) {
      for (var mi = 0; mi < f.mon.values.length; mi++) {
        var month = f.mon.values[mi];
        if (new Date(y, month, 1).getTime() <= startMs) continue;   // 지난 달 통째로 건너뛰기
        var dayCount = new Date(y, month, 0).getDate();
        for (var d = 1; d <= dayCount; d++) {
          if (new Date(y, month - 1, d + 1, 0, 0, 0).getTime() <= startMs) continue;  // 지난 날짜 건너뛰기
          for (var hi = 0; hi < f.hour.values.length; hi++) {
            for (var mi2 = 0; mi2 < f.min.values.length; mi2++) {
              for (var si = 0; si < secs.length; si++) {
                var cand = new Date(y, month - 1, d, f.hour.values[hi], f.min.values[mi2], secs[si]);
                if (cand.getTime() <= start.getTime()) continue;
                if (cand.getMonth() !== (month - 1) || cand.getDate() !== d) continue; // DST 등
                if (!cronMatches(f, cand)) continue;
                list.push(cand);
                if (list.length >= count) break outer;
              }
            }
          }
        }
      }
    }
    return list;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + (d.getSeconds() ? ':' + pad2(d.getSeconds()) : '');
  }
  function fmtTime(h, m) { return pad2(h) + ':' + pad2(m); }

  function describeCron(f) {
    var mins = f.min.values, hours = f.hour.values;
    var dowKo = f.dowValues.map(function (d) { return DOW_KO[d] + '요일'; }).join(', ');
    var dowEn = f.dowValues.map(function (d) { return DOW_NAMES[d]; }).join(', ');
    var dowKey = f.dowValues.join(',');
    if (dowKey === '1,2,3,4,5') { dowKo = '평일'; dowEn = 'weekdays'; }
    if (dowKey === '0,6') { dowKo = '주말'; dowEn = 'weekends'; }
    var monKo = f.mon.values.map(function (m) { return m + '월'; }).join(', ');
    var monEn = f.mon.values.map(function (m) { return MONTH_NAMES[m - 1]; }).join(', ');
    var timeKo = hours.length === 1 && mins.length === 1 ? fmtTime(hours[0], mins[0]) + '에' :
      hours.map(function (h) { return pad2(h) + '시'; }).join(', ') + ' ' +
      mins.map(function (m) { return pad2(m) + '분'; }).join(', ') + '에';
    var timeEn = hours.length === 1 && mins.length === 1 ? 'at ' + fmtTime(hours[0], mins[0]) :
      'at ' + hours.map(function (h) { return pad2(h); }).join(', ') + ':' +
      mins.map(function (m) { return pad2(m); }).join(', ');

    /* 1) 시각이 열려 있는 경우 (반복 주기) */
    var allWild = f.mon.wildcard && f.dom.wildcard && (f.dow ? f.dow.wildcard : true);
    if (f.hour.wildcard && f.min.wildcard) {
      var ko = f.hasSeconds ? '매초' : '매분';
      var en = f.hasSeconds ? 'every second' : 'every minute';
      if (!allWild) {
        ko = dateScope(f, monKo, dowKo).ko + ' ' + ko;
        en = dateScope(f, monEn, dowEn).en + ', ' + en;
      }
      return { ko: ko, en: en };
    }
    if (f.hour.wildcard) {
      var stepMin = mins.length > 2 ? mins[1] - mins[0] : 0;
      var uniform = stepMin > 1 && mins.every(function (m, i) { return i === 0 || m - mins[i - 1] === stepMin; });
      var baseKo = uniform ? '매 ' + stepMin + '분마다' : '매시 ' + mins.join(', ') + '분에';
      var baseEn = uniform ? 'every ' + stepMin + ' minutes' : 'hourly at minute ' + mins.join(', ');
      if (allWild) return { ko: baseKo, en: baseEn };
      return { ko: dateScope(f, monKo, dowKo).ko + ' ' + baseKo, en: dateScope(f, monEn, dowEn).en + ' ' + baseEn };
    }
    if (hours.length > 2 && mins.length === 1) {
      var stepH = hours[1] - hours[0];
      var evenH = hours.every(function (h, i) { return i === 0 || h - hours[i - 1] === stepH; });
      if (evenH && stepH > 1) {
        if (allWild) {
          return {
            ko: '매 ' + stepH + '시간마다 ' + pad2(mins[0]) + '분에',
            en: 'every ' + stepH + ' hours at minute ' + mins[0]
          };
        }
        return {
          ko: dateScope(f, monKo, dowKo).ko + ' 매 ' + stepH + '시간마다 ' + pad2(mins[0]) + '분에',
          en: dateScope(f, monEn, dowEn).en + ' every ' + stepH + ' hours at minute ' + mins[0]
        };
      }
    }

    /* 2) 날짜 범위 + 시각 */
    var scope = dateScope(f, monKo, dowKo);
    var scopeEn = dateScope(f, monEn, dowEn);
    return { ko: scope.ko + ' ' + timeKo, en: scopeEn.en + ' ' + timeEn };
  }

  /* 날짜 범위 문구 */
  function dateScope(f, monText, dowText) {
    var dowWild = f.dow ? f.dow.wildcard : true;
    var monPart = f.mon.wildcard ? '' : monText + ' ';
    var ko, en;
    if (f.dom.wildcard && dowWild) {
      ko = f.mon.wildcard ? '매일' : '매년 ' + monPart + '매일';
      en = f.mon.wildcard ? 'daily' : 'every day in ' + monText;
    } else if (!f.dom.wildcard && dowWild) {
      ko = (f.mon.wildcard ? '매월 ' : '매년 ' + monPart) + f.dom.values.join(', ') + '일';
      en = (f.mon.wildcard ? 'monthly on day ' : 'yearly on day ') + f.dom.values.join(', ') +
        (f.mon.wildcard ? '' : ' of ' + monText);
    } else if (f.dom.wildcard && !dowWild) {
      var dayKo = (dowText === '평일' || dowText === '주말');
      var dayEn = (dowText === 'weekdays' || dowText === 'weekends');
      ko = (f.mon.wildcard ? '' : '매년 ' + monPart) + (dayKo ? dowText : '매주 ' + dowText);
      en = (f.mon.wildcard ? '' : 'in ' + monText + ', ') + (dayEn ? 'on ' + dowText : 'every ' + dowText);
    } else {
      ko = (f.mon.wildcard ? '' : '매년 ' + monPart) + f.dom.values.join(', ') + '일 또는 매주 ' + dowText;
      en = 'on day ' + f.dom.values.join(', ') + ' or every ' + dowText + (f.mon.wildcard ? '' : ' in ' + monText);
    }
    return { ko: ko, en: en };
  }

  function cronExplain(expr, nowDate) {
    var f = parseCron(expr);
    if (!f.ok) return f;
    var now = nowDate instanceof Date ? nowDate : new Date();
    var runs = nextRuns(f, now, 5);
    var d = describeCron(f);
    return {
      ok: true,
      ko: d.ko,
      en: d.en,
      next: runs.map(function (x) { return fmtDate(x); }),
      nextDates: runs,
      hasSeconds: f.hasSeconds
    };
  }

  /* ------------------------------------------------------------ JWT */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64urlDecode(str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    var out = [];
    var buffer = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var idx = B64.indexOf(s.charAt(i));
      if (idx < 0) throw new Error('Base64URL 형식이 아닙니다: ' + s.charAt(i));
      buffer = (buffer << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buffer >> bits) & 0xFF);
      }
    }
    return out;
  }
  function utf8Decode(bytes) {
    var out = '', i = 0;
    while (i < bytes.length) {
      var b = bytes[i++];
      if (b < 0x80) out += String.fromCharCode(b);
      else if (b >= 0xC0 && b < 0xE0) {
        out += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i++] & 0x3F));
      } else if (b >= 0xE0 && b < 0xF0) {
        out += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F));
      } else if (b >= 0xF0) {
        var cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
        cp -= 0x10000;
        out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      } else out += String.fromCharCode(0xFFFD);
    }
    return out;
  }
  function fmtDateTime(sec) {
    var d = new Date(sec * 1000);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function relTime(sec, nowSec) {
    var diff = sec - nowSec;
    var abs = Math.abs(diff);
    var unit = abs < 3600 ? [Math.round(abs / 60), '분'] : abs < 86400 ? [Math.round(abs / 3600), '시간'] : [Math.round(abs / 86400), '일'];
    return diff >= 0 ? unit[0] + unit[1] + ' 후' : unit[0] + unit[1] + ' 전';
  }

  function decodeJwt(token, nowSec) {
    var t = String(token || '').trim().replace(/^Bearer\s+/i, '');
    if (!t) return { ok: false, error: 'JWT를 입력하세요.' };
    var parts = t.split('.');
    if (parts.length < 2) return { ok: false, error: 'JWT는 점(.)으로 구분된 3개 부분이어야 합니다. 현재 ' + parts.length + '개입니다.' };
    var header, payload;
    try {
      header = JSON.parse(utf8Decode(b64urlDecode(parts[0])));
    } catch (e) {
      return { ok: false, error: '헤더 디코딩 실패: ' + e.message };
    }
    try {
      payload = JSON.parse(utf8Decode(b64urlDecode(parts[1])));
    } catch (e) {
      return { ok: false, error: '페이로드 디코딩 실패: ' + e.message };
    }
    var now = nowSec == null ? Math.floor(Date.now() / 1000) : nowSec;
    var claims = [];
    Object.keys(payload).forEach(function (k) {
      var v = payload[k];
      if (k === 'exp' || k === 'iat' || k === 'nbf' || k === 'auth_time') {
        claims.push({ key: k, raw: v, pretty: fmtDateTime(Number(v)), extra: relTime(Number(v), now) });
      } else if (Array.isArray(v)) {
        claims.push({ key: k, raw: v.join(', '), pretty: JSON.stringify(v), extra: '' });
      } else {
        claims.push({ key: k, raw: v, pretty: String(v), extra: '' });
      }
    });
    var exp = payload.exp;
    return {
      ok: true,
      header: header,
      payload: payload,
      headerText: JSON.stringify(header, null, 2),
      payloadText: JSON.stringify(payload, null, 2),
      claims: claims,
      expired: exp != null ? (Number(exp) * 1000 < now * 1000) : null,
      expiresAt: exp != null ? fmtDateTime(Number(exp)) : null,
      expiresIn: exp != null ? relTime(Number(exp), now) : null,
      hasSignature: parts.length >= 3 && parts[2] !== ''
    };
  }

  var API = {
    jsonToJava: jsonToJava,
    javaToJsonSample: javaToJsonSample,
    bindSql: bindSql,
    parseCron: parseCron,
    cronExplain: cronExplain,
    nextRuns: nextRuns,
    decodeJwt: decodeJwt,
    sqlLiteral: sqlLiteral,
    parseParams: parseParams
  };
  g.DevCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
