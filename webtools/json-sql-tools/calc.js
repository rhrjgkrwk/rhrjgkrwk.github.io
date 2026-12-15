/* ============================================================
   json-sql-tools/calc.js — JSON ↔ YAML ↔ CSV ↔ SQL 변환 엔진 (순수 함수, DOM 없음)
   · parseJson / toJson(포맷·압축·키 정렬)
   · toYaml / fromYaml (블록 스타일 부분집합, 따옴표·숫자·불리언·null·중첩 지원)
   · toCsv / fromCsv (RFC4180 인용·줄바꿈·유니코드, 중첩 객체는 점 표기로 평탄화)
   · toInsert (여러 행 배치, '' 이스케이프, NULL·불리언·JSON 문자열)
   · toDdl (값 분포로 타입 추론)
   · parseInsert (INSERT INTO … VALUES 다중 튜플 파싱 → JSON)
   ============================================================ */
(function (global) {
  'use strict';

  function isPlainObject(v) {
    return Object.prototype.toString.call(v) === '[object Object]';
  }

  /* ------------------------------------------------ JSON */
  function parseJson(text) {
    try {
      var v = JSON.parse(String(text == null ? '' : text));
      return { ok: true, value: v };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'JSON 파싱 실패' };
    }
  }

  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (isPlainObject(v)) {
      var out = {};
      Object.keys(v).sort().forEach(function (k) { out[k] = sortKeys(v[k]); });
      return out;
    }
    return v;
  }

  function toJson(value, opts) {
    opts = opts || {};
    var v = opts.sortKeys ? sortKeys(value) : value;
    var space = opts.compact ? 0 : (opts.indent == null ? 2 : opts.indent);
    return JSON.stringify(v, null, space);
  }

  /* ------------------------------------------------ YAML 쓰기 */
  function yamlScalar(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
    var s = String(v);
    if (s === '') return '""';
    if (/^(true|false|null|yes|no|on|off|~)$/i.test(s)) return JSON.stringify(s);
    if (/^[-+]?(\d+|\d*\.\d+)([eE][-+]?\d+)?$/.test(s)) return JSON.stringify(s);
    if (/[:#\[\]{},&*!|>'"%@`]/.test(s) || /^[-?\s]/.test(s) || /\s$/.test(s) || /[\n\r\t]/.test(s)) {
      return JSON.stringify(s);
    }
    return s;
  }

  function toYaml(value, indentSize) {
    var ind = indentSize && indentSize > 0 ? indentSize : 2;
    function pad(n) { var s = ''; for (var i = 0; i < n; i++) s += ' '; return s; }

    function mapLines(obj, depth) {
      var lines = [];
      var keys = Object.keys(obj);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = obj[k];
        var key = /[:#\[\]{},&*!|>'"%@`]/.test(k) || k === '' ? JSON.stringify(k) : k;
        if (Array.isArray(v)) {
          if (!v.length) lines.push(pad(depth * ind) + key + ': []');
          else { lines.push(pad(depth * ind) + key + ':'); lines = lines.concat(seqLines(v, depth + 1)); }
        } else if (isPlainObject(v)) {
          if (!Object.keys(v).length) lines.push(pad(depth * ind) + key + ': {}');
          else { lines.push(pad(depth * ind) + key + ':'); lines = lines.concat(mapLines(v, depth + 1)); }
        } else {
          lines.push(pad(depth * ind) + key + ': ' + yamlScalar(v));
        }
      }
      return lines;
    }

    function seqLines(arr, depth) {
      var lines = [];
      for (var i = 0; i < arr.length; i++) {
        var v = arr[i];
        var head = pad(depth * ind) + '- ';
        if (Array.isArray(v)) {
          if (!v.length) lines.push(head + '[]');
          else { lines.push(pad(depth * ind) + '-'); lines = lines.concat(seqLines(v, depth + 1)); }
        } else if (isPlainObject(v)) {
          var sub = mapLines(v, depth + 1);
          if (!sub.length) { lines.push(head + '{}'); continue; }
          /* 첫 줄은 '- key: value' 형태로 붙인다 */
          lines.push(head + sub[0].replace(/^\s+/, ''));
          for (var j = 1; j < sub.length; j++) lines.push(sub[j]);
        } else {
          lines.push(head + yamlScalar(v));
        }
      }
      return lines;
    }

    if (Array.isArray(value)) {
      if (!value.length) return '[]';
      return seqLines(value, 0).join('\n');
    }
    if (isPlainObject(value)) {
      if (!Object.keys(value).length) return '{}';
      return mapLines(value, 0).join('\n');
    }
    return yamlScalar(value);
  }

  /* ------------------------------------------------ YAML 읽기 (부분집합) */
  function stripYamlComment(line) {
    var q = null;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (q === '"' && c === '\\') { i++; continue; }
        if (c === q) q = null;
      } else if (c === '"' || c === "'") {
        q = c;
      } else if (c === '#' && (i === 0 || line.charAt(i - 1) === ' ')) {
        return line.slice(0, i);
      }
    }
    return line;
  }

  function yamlScalarParse(s) {
    var t = String(s).trim();
    if (t === '') return null;
    if (t === '~' || /^null$/i.test(t)) return null;
    if (/^(true|yes|on)$/i.test(t)) return true;
    if (/^(false|no|off)$/i.test(t)) return false;
    if (t === '[]') return [];
    if (t === '{}') return {};
    if (t.charAt(0) === '"') {
      try { return JSON.parse(t); } catch (e) { return t.slice(1, -1); }
    }
    if (t.charAt(0) === "'" && t.charAt(t.length - 1) === "'") {
      return t.slice(1, -1).replace(/''/g, "'");
    }
    if (/^[-+]?\d+$/.test(t)) return parseInt(t, 10);
    if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(t)) return parseFloat(t);
    return t;
  }

  function splitYamlKey(text) {
    var q = null;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (q) {
        if (q === '"' && c === '\\') { i++; continue; }
        if (c === q) q = null;
      } else if (c === '"' || c === "'") {
        q = c;
      } else if (c === ':' && (i === text.length - 1 || /\s/.test(text.charAt(i + 1)))) {
        return { key: text.slice(0, i), rest: text.slice(i + 1).replace(/^\s+/, '') };
      }
    }
    return null;
  }

  function fromYaml(text) {
    var raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    var lines = [];
    for (var i = 0; i < raw.length; i++) {
      var body = stripYamlComment(raw[i]).replace(/\s+$/, '');
      if (!body.trim()) continue;
      if (body.trim() === '---' || body.trim() === '...') continue;
      var indent = body.length - body.replace(/^ +/, '').length;
      if (body.charAt(indent) === '\t') return { ok: false, error: (i + 1) + '행: 탭 대신 공백으로 들여쓰기하세요' };
      lines.push({ indent: indent, text: body.slice(indent), no: i + 1 });
    }
    if (!lines.length) return { ok: true, value: null };

    var cur = { i: 0 };

    function isSeq(text) { return text === '-' || /^-\s/.test(text); }

    function parseBlock(indent) {
      var ln = lines[cur.i];
      if (!ln || ln.indent < indent) return null;
      if (isSeq(ln.text)) return parseSeq(ln.indent);
      return parseMap(ln.indent);
    }

    function parseMap(indent) {
      var obj = {};
      while (cur.i < lines.length) {
        var ln = lines[cur.i];
        if (ln.indent < indent) break;
        if (ln.indent > indent) throw new Error(ln.no + '행: 들여쓰기가 맞지 않습니다');
        if (isSeq(ln.text)) break;
        var kv = splitYamlKey(ln.text);
        if (!kv) {
          if (Object.keys(obj).length === 0) { cur.i++; return yamlScalarParse(ln.text); }
          throw new Error(ln.no + '행: "키: 값" 형식이 아닙니다 → ' + ln.text);
        }
        var key = kv.key;
        if (key.charAt(0) === '"' || key.charAt(0) === "'") key = String(yamlScalarParse(key));
        cur.i++;
        if (kv.rest === '') {
          var next = lines[cur.i];
          if (next && next.indent > indent) obj[key] = parseBlock(next.indent);
          else obj[key] = null;
        } else {
          obj[key] = yamlScalarParse(kv.rest);
        }
      }
      return obj;
    }

    function parseSeq(indent) {
      var arr = [];
      while (cur.i < lines.length) {
        var ln = lines[cur.i];
        if (ln.indent !== indent || !isSeq(ln.text)) break;
        var rest = ln.text.replace(/^-\s?/, '');
        if (rest === '') {
          cur.i++;
          var nx = lines[cur.i];
          arr.push(nx && nx.indent > indent ? parseBlock(nx.indent) : null);
          continue;
        }
        var kv = splitYamlKey(rest);
        if (kv) {
          var nextIndent = (lines[cur.i + 1] && lines[cur.i + 1].indent > indent)
            ? lines[cur.i + 1].indent
            : indent + 2;
          lines[cur.i] = { indent: nextIndent, text: rest, no: ln.no };
          arr.push(parseMap(nextIndent));
        } else {
          arr.push(yamlScalarParse(rest));
          cur.i++;
        }
      }
      return arr;
    }

    try {
      var value = parseBlock(lines[0].indent);
      if (cur.i < lines.length) throw new Error(lines[cur.i].no + '행: 해석하지 못한 줄입니다 → ' + lines[cur.i].text);
      return { ok: true, value: value };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  }

  /* ------------------------------------------------ 행(row) 정리 */
  function rowsFrom(value) {
    if (Array.isArray(value)) {
      if (!value.length) return { ok: true, rows: [] };
      var rows = [];
      for (var i = 0; i < value.length; i++) {
        var v = value[i];
        if (isPlainObject(v)) rows.push(v);
        else if (Array.isArray(v)) {
          var o = {};
          for (var j = 0; j < v.length; j++) o['c' + (j + 1)] = v[j];
          rows.push(o);
        } else {
          rows.push({ value: v });
        }
      }
      return { ok: true, rows: rows };
    }
    if (isPlainObject(value)) return { ok: true, rows: [value] };
    return { ok: false, error: '객체 또는 객체 배열이 필요합니다 (예: [{"id":1}])' };
  }

  function flattenObject(obj, prefix, out) {
    out = out || {};
    var keys = Object.keys(obj || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = obj[k];
      var path = prefix ? prefix + '.' + k : k;
      if (Array.isArray(v)) out[path] = JSON.stringify(v);
      else if (isPlainObject(v)) flattenObject(v, path, out);
      else out[path] = v;
    }
    return out;
  }

  function columnsOf(rows) {
    var cols = [];
    var seen = {};
    for (var i = 0; i < rows.length; i++) {
      var flat = flattenObject(rows[i], '', {});
      Object.keys(flat).forEach(function (k) {
        if (!seen[k]) { seen[k] = true; cols.push(k); }
      });
    }
    return cols;
  }

  /* ------------------------------------------------ CSV */
  function csvValue(v) {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v) || isPlainObject(v)) return JSON.stringify(v);
    return String(v);
  }

  function csvEscape(s) {
    var t = String(s);
    if (/[",\n\r]/.test(t)) return '"' + t.replace(/"/g, '""') + '"';
    return t;
  }

  function toCsv(value, opts) {
    opts = opts || {};
    var r = rowsFrom(value);
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.rows.length) return { ok: true, text: '' };
    var cols = columnsOf(r.rows);
    var lines = [cols.map(csvEscape).join(',')];
    for (var i = 0; i < r.rows.length; i++) {
      var flat = flattenObject(r.rows[i], '', {});
      lines.push(cols.map(function (c) { return csvEscape(csvValue(flat[c])); }).join(','));
    }
    return { ok: true, text: lines.join(opts.crlf ? '\r\n' : '\n'), columns: cols, rows: r.rows.length };
  }

  function parseCsvRows(text) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var i = 0;
    while (i < s.length) {
      var c = s.charAt(i);
      if (inQuotes) {
        if (c === '"') {
          if (s.charAt(i + 1) === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQuotes = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (inQuotes) return { ok: false, error: '따옴표가 닫히지 않았습니다' };
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return { ok: true, rows: rows };
  }

  function fromCsv(text) {
    var parsed = parseCsvRows(text);
    if (!parsed.ok) return parsed;
    var rows = parsed.rows;
    if (!rows.length) return { ok: true, value: [] };
    var header = rows[0];
    if (header.length === 1 && header[0] === '') return { ok: true, value: [] };
    var out = [];
    for (var i = 1; i < rows.length; i++) {
      var obj = {};
      for (var j = 0; j < header.length; j++) obj[header[j]] = rows[i][j] === undefined ? null : rows[i][j];
      out.push(obj);
    }
    return { ok: true, value: out, columns: header };
  }

  /* ------------------------------------------------ SQL */
  function quoteIdent(name) {
    var n = String(name);
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) return n;
    return '"' + n.replace(/"/g, '""') + '"';
  }

  function sqlLiteral(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return isFinite(v) ? String(v) : 'NULL';
    if (Array.isArray(v) || isPlainObject(v)) return "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
    return "'" + String(v).replace(/'/g, "''") + "'";
  }

  function toInsert(value, opts) {
    opts = opts || {};
    var table = opts.table || 'my_table';
    var batch = Math.max(1, Math.round(opts.batch || 100));
    var r = rowsFrom(value);
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.rows.length) return { ok: false, error: '행이 없습니다' };
    var cols = columnsOf(r.rows);
    var colList = '(' + cols.map(quoteIdent).join(', ') + ')';
    var out = [];
    for (var start = 0; start < r.rows.length; start += batch) {
      var chunk = r.rows.slice(start, start + batch);
      var tuples = chunk.map(function (row) {
        var flat = flattenObject(row, '', {});
        return '(' + cols.map(function (c) { return sqlLiteral(flat[c]); }).join(', ') + ')';
      });
      out.push('INSERT INTO ' + quoteIdent(table) + ' ' + colList + ' VALUES\n  ' + tuples.join(',\n  ') + ';');
    }
    return { ok: true, text: out.join('\n\n'), rows: r.rows.length, columns: cols };
  }

  function inferType(values) {
    var nonNull = values.filter(function (v) { return v !== null && v !== undefined && v !== ''; });
    if (!nonNull.length) return 'TEXT';
    var allBool = nonNull.every(function (v) { return typeof v === 'boolean'; });
    if (allBool) return 'BOOLEAN';
    var allInt = nonNull.every(function (v) {
      return (typeof v === 'number' && Math.floor(v) === v) || /^[-+]?\d+$/.test(String(v));
    });
    if (allInt) {
      var maxAbs = 0;
      nonNull.forEach(function (v) { maxAbs = Math.max(maxAbs, Math.abs(Number(v))); });
      return maxAbs > 2147483647 ? 'BIGINT' : 'INTEGER';
    }
    var allNum = nonNull.every(function (v) {
      return (typeof v === 'number' && isFinite(v)) || /^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(String(v));
    });
    if (allNum) return 'NUMERIC(18,4)';
    var allDate = nonNull.every(function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v)); });
    if (allDate) return 'DATE';
    var allTs = nonNull.every(function (v) {
      return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?/.test(String(v));
    });
    if (allTs) return 'TIMESTAMP';
    var maxLen = 0;
    nonNull.forEach(function (v) { maxLen = Math.max(maxLen, String(v).length); });
    if (maxLen <= 50) return 'VARCHAR(50)';
    if (maxLen <= 255) return 'VARCHAR(255)';
    return 'TEXT';
  }

  function toDdl(value, opts) {
    opts = opts || {};
    var table = opts.table || 'my_table';
    var dialect = opts.dialect || 'postgres';
    var r = rowsFrom(value);
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.rows.length) return { ok: false, error: '행이 없습니다' };
    var cols = columnsOf(r.rows);
    var lines = cols.map(function (c) {
      var vals = r.rows.map(function (row) {
        var v = flattenObject(row, '', {})[c];
        return v === undefined ? null : v;
      });
      var type = inferType(vals);
      if (dialect === 'mysql') {
        if (type === 'BOOLEAN') type = 'TINYINT(1)';
        else if (type === 'TIMESTAMP') type = 'DATETIME';
        else if (type === 'TEXT') type = 'TEXT';
        else if (type === 'NUMERIC(18,4)') type = 'DECIMAL(18,4)';
      }
      return '  ' + quoteIdent(c) + ' ' + type;
    });
    var header = '-- ' + table + ' (' + r.rows.length + '행, ' + cols.length + '컬럼 기준 추론)';
    return {
      ok: true,
      text: header + '\nCREATE TABLE ' + quoteIdent(table) + ' (\n' + lines.join(',\n') + '\n);',
      rows: r.rows.length,
      columns: cols
    };
  }

  /* SQL INSERT → JSON */
  function parseInsert(sql) {
    var s = String(sql == null ? '' : sql);
    var lower = s.toLowerCase();
    var at = lower.indexOf('insert into');
    if (at < 0) return { ok: false, error: 'INSERT INTO 문을 찾지 못했습니다' };
    var statements = [];
    var i = at;
    var result = [];
    var tableName = null;
    try {
      while (i < s.length) {
        if (lower.slice(i, i + 11) !== 'insert into') break;
        i += 11;
        while (/\s/.test(s.charAt(i))) i++;
        var nameStart = i;
        var quote = null;
        if (s.charAt(i) === '"' || s.charAt(i) === '`') { quote = s.charAt(i); i++; nameStart = i; while (i < s.length && s.charAt(i) !== quote) i++; }
        else while (i < s.length && /[A-Za-z0-9_.$]/.test(s.charAt(i))) i++;
        var name = s.slice(nameStart, i);
        if (quote) i++;
        tableName = tableName || name;
        while (/\s/.test(s.charAt(i))) i++;

        var cols = null;
        if (s.charAt(i) === '(') {
          var close = s.indexOf(')', i);
          if (close < 0) throw new Error('컬럼 목록이 닫히지 않았습니다');
          cols = s.slice(i + 1, close).split(',').map(function (c) {
            return c.trim().replace(/^["`\[]|["`\]]$/g, '');
          });
          i = close + 1;
        }
        while (/\s/.test(s.charAt(i))) i++;
        if (!/^values/i.test(s.slice(i, i + 6))) throw new Error('VALUES 절을 찾지 못했습니다 (line ' + i + ')');
        i += 6;

        /* 튜플 목록 */
        while (i < s.length) {
          while (/\s|,/.test(s.charAt(i))) i++;
          if (s.charAt(i) !== '(') break;
          i++;
          var values = [];
          var cur = '';
          var inStr = false;
          var depth = 0;
          while (i < s.length) {
            var c = s.charAt(i);
            if (inStr) {
              if (c === "'") {
                if (s.charAt(i + 1) === "'") { cur += "'"; i += 2; continue; }
                inStr = false; i++; continue;
              }
              cur += c; i++; continue;
            }
            if (c === "'") { inStr = true; i++; continue; }
            if (c === '(') { depth++; cur += c; i++; continue; }
            if (c === ')') {
              if (depth === 0) { values.push(cur.trim()); cur = ''; i++; break; }
              depth--; cur += c; i++; continue;
            }
            if (c === ',' && depth === 0) { values.push(cur.trim()); cur = ''; i++; continue; }
            cur += c; i++;
          }
          var obj = {};
          var keys = cols || values.map(function (_, idx) { return 'c' + (idx + 1); });
          for (var v = 0; v < values.length; v++) {
            obj[keys[v]] = sqlRawToValue(values[v]);
          }
          result.push(obj);
        }
      }
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
    if (!result.length) return { ok: false, error: 'VALUES 튜플을 찾지 못했습니다' };
    return { ok: true, value: result, table: tableName, rows: result.length };
  }

  function sqlRawToValue(raw) {
    var t = String(raw).trim();
    if (t === '') return '';
    if (/^null$/i.test(t)) return null;
    if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
    if (/^[-+]?(\d+|\d*\.\d+|\d+\.\d*)([eE][-+]?\d+)?$/.test(t)) return Number(t);
    if (/^'([\s\S]*)'$/.test(t)) {
      var m = /^'([\s\S]*)'$/.exec(t);
      return m[1].replace(/''/g, "'");
    }
    if (/^"[\s\S]*"$/.test(t)) return t.slice(1, -1).replace(/""/g, '"');
    return t;   /* 함수 호출·식은 문자열 그대로 */
  }

  global.JsonSql = {
    isPlainObject: isPlainObject,
    parseJson: parseJson,
    toJson: toJson,
    sortKeys: sortKeys,
    toYaml: toYaml,
    fromYaml: fromYaml,
    rowsFrom: rowsFrom,
    flattenObject: flattenObject,
    columnsOf: columnsOf,
    toCsv: toCsv,
    fromCsv: fromCsv,
    parseCsvRows: parseCsvRows,
    quoteIdent: quoteIdent,
    sqlLiteral: sqlLiteral,
    toInsert: toInsert,
    toDdl: toDdl,
    inferType: inferType,
    parseInsert: parseInsert
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
