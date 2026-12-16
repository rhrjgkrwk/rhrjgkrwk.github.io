/* ============================================================
   cron-regex-lab — Cron 표현식 파서·다음 실행 계산 + 정규식 테스터 엔진
   - 표준 5필드(분 시 일 월 요일) + 매크로(@daily 등) + 이름(JAN, MON)
   - 일·요일 동시 지정 시 표준 cron 의 OR 규칙
   - 정규식 컴파일·전체 매치·치환 미리보기·ReDoS 위험 정적 진단
   ============================================================ */
(function (g) {
  'use strict';

  var MONTH_NAMES = {
    JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
    JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12
  };
  var DOW_NAMES = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  var MACROS = {
    '@yearly': '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
    '@monthly': '0 0 1 * *',
    '@weekly': '0 0 * * 0',
    '@daily': '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@hourly': '0 * * * *'
  };

  var FIELDS = [
    { key: 'minute', label: '분', min: 0, max: 59 },
    { key: 'hour', label: '시', min: 0, max: 23 },
    { key: 'dom', label: '일', min: 1, max: 31 },
    { key: 'month', label: '월', min: 1, max: 12 },
    { key: 'dow', label: '요일', min: 0, max: 6 }
  ];

  function num(v) {
    var x = Number(v);
    return isFinite(x) ? x : 0;
  }

  function nameToNumber(token, fieldKey) {
    if (fieldKey === 'month' && MONTH_NAMES[token.toUpperCase()] != null) return MONTH_NAMES[token.toUpperCase()];
    if (fieldKey === 'dow' && DOW_NAMES[token.toUpperCase()] != null) return DOW_NAMES[token.toUpperCase()];
    return null;
  }

  /* 한 필드 파싱: 전체(*), 증가(／n), 범위(a-b), 범위+증가, 목록(a,b,c), 이름(JAN/MON) */
  function parseField(raw, spec) {
    var text = String(raw || '').trim();
    if (!text) throw new Error(spec.label + ' 값이 비어 있습니다');
    var values = {};
    var isWildcard = text === '*';
    var pieces = text.split(',');
    pieces.forEach(function (piece) {
      var p = piece.trim();
      if (!p) throw new Error(spec.label + ' 목록에 빈 값이 있습니다');
      var step = 1;
      var rangePart = p;
      var slash = p.indexOf('/');
      if (slash >= 0) {
        rangePart = p.slice(0, slash);
        step = Number(p.slice(slash + 1));
        if (!isFinite(step) || step <= 0 || Math.floor(step) !== step) {
          throw new Error(spec.label + ' 증가값이 잘못되었습니다: ' + p);
        }
      }
      var lo, hi;
      if (rangePart === '*') {
        lo = spec.min; hi = spec.max;
      } else if (rangePart.indexOf('-') >= 0) {
        var ab = rangePart.split('-');
        if (ab.length !== 2) throw new Error(spec.label + ' 범위 형식이 잘못되었습니다: ' + p);
        lo = toVal(ab[0], spec);
        hi = toVal(ab[1], spec);
        if (lo > hi) throw new Error(spec.label + ' 범위의 시작이 끝보다 큽니다: ' + p);
      } else {
        lo = toVal(rangePart, spec);
        hi = slash >= 0 ? spec.max : lo;
      }
      for (var v = lo; v <= hi; v += step) values[v] = true;
    });
    var list = Object.keys(values).map(Number).sort(function (a, b) { return a - b; });
    if (spec.key === 'dow') {
      /* 7 = 일요일 */
      var hasSeven = list.indexOf(7) >= 0;
      list = list.filter(function (v) { return v <= 6; });
      if (hasSeven && list.indexOf(0) < 0) list.unshift(0);
      list.sort(function (a, b) { return a - b; });
    }
    list.forEach(function (v) {
      if (v < spec.min || v > spec.max) {
        throw new Error(spec.label + ' 값이 범위(' + spec.min + '~' + spec.max + ')를 벗어났습니다: ' + v);
      }
    });
    if (!list.length) throw new Error(spec.label + ' 값이 비어 있습니다');
    return { values: list, wildcard: isWildcard };
  }

  function toVal(token, spec) {
    var t = String(token).trim();
    var named = nameToNumber(t, spec.key);
    var v = named != null ? named : Number(t);
    if (!isFinite(v) || Math.floor(v) !== v) {
      throw new Error(spec.label + ' 값이 숫자가 아닙니다: ' + t);
    }
    return v;
  }

  function parseCron(expr) {
    var src = String(expr == null ? '' : expr).trim().replace(/\s+/g, ' ');
    if (!src) return { ok: false, error: 'Cron 표현식이 비어 있습니다', fields: null };
    if (src.charAt(0) === '@') {
      var macro = MACROS[src.toLowerCase()];
      if (!macro) return { ok: false, error: '알 수 없는 매크로입니다: ' + src, fields: null };
      var m = parseCron(macro);
      if (m.ok) m.macro = src.toLowerCase();
      return m;
    }
    var parts = src.split(' ');
    if (parts.length === 6) parts = parts.slice(1);      // 초가 붙은 6필드는 초를 무시
    if (parts.length !== 5) {
      return { ok: false, error: '5개 필드(분 시 일 월 요일)가 필요합니다. 입력: ' + parts.length + '개', fields: null };
    }
    var parsed = {};
    try {
      FIELDS.forEach(function (spec, idx) {
        parsed[spec.key] = parseField(parts[idx], spec);
      });
    } catch (e) {
      return { ok: false, error: e.message, fields: null };
    }
    return { ok: true, error: null, fields: parsed, source: src };
  }

  function pad2(v) { return (v < 10 ? '0' : '') + v; }

  function formatInTz(epochMs, offsetMinutes) {
    var d = new Date(epochMs + num(offsetMinutes) * 60000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
      ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }

  function tzDateParts(epochMs, offsetMinutes) {
    var d = new Date(epochMs + num(offsetMinutes) * 60000);
    return {
      year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
      hour: d.getUTCHours(), minute: d.getUTCMinutes(), dow: d.getUTCDay()
    };
  }

  /* 현지 시각 문자열('YYYY-MM-DDTHH:MM')을 해당 시간대 epoch로 */
  function localToEpoch(local, offsetMinutes) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(String(local || '').trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0)) -
      num(offsetMinutes) * 60000;
  }

  function dayMatches(fields, parts) {
    var monthOk = fields.month.values.indexOf(parts.month) >= 0;
    if (!monthOk) return false;
    var domOk = fields.dom.values.indexOf(parts.day) >= 0;
    var dowOk = fields.dow.values.indexOf(parts.dow) >= 0;
    if (fields.dom.wildcard && fields.dow.wildcard) return true;
    if (fields.dom.wildcard) return dowOk;
    if (fields.dow.wildcard) return domOk;
    return domOk || dowOk;   // 표준 cron: 둘 다 지정되면 OR
  }

  /**
   * 다음 실행 시각 계산
   * @param {string} expr Cron
   * @param {string} fromLocal 'YYYY-MM-DDTHH:MM' (해당 시간대 기준)
   * @param {number} count 개수
   * @param {number} offsetMinutes 시간대 오프셋(분). KST=540
   */
  function nextRuns(expr, fromLocal, count, offsetMinutes) {
    var parsed = parseCron(expr);
    if (!parsed.ok) return { ok: false, error: parsed.error, runs: [] };
    var offset = offsetMinutes == null ? 540 : num(offsetMinutes);
    var start = fromLocal ? localToEpoch(fromLocal, offset) : Date.now();
    if (start == null) return { ok: false, error: '시작 시각 형식이 잘못되었습니다(YYYY-MM-DDTHH:MM)', runs: [] };
    var f = parsed.fields;
    var want = Math.max(1, Math.min(50, Math.round(num(count) || 5)));
    var runs = [];
    var cursor = start + 60000 - (start % 60000);   // 다음 분부터
    var maxMinutes = 60 * 24 * 366 * 8;             // 최대 8년
    var checked = 0;
    while (runs.length < want && checked < maxMinutes) {
      var parts = tzDateParts(cursor, offset);
      if (!dayMatches(f, parts)) {
        /* 다음 날 00:00으로 점프 */
        var d = new Date(cursor + offset * 60000);
        cursor = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0) - offset * 60000;
        checked += 1440;
        continue;
      }
      var hourOk = f.hour.values.indexOf(parts.hour) >= 0;
      if (!hourOk) {
        var nd = new Date(cursor + offset * 60000);
        cursor = Date.UTC(nd.getUTCFullYear(), nd.getUTCMonth(), nd.getUTCDate(), nd.getUTCHours() + 1, 0) - offset * 60000;
        checked += 60;
        continue;
      }
      if (f.minute.values.indexOf(parts.minute) >= 0) {
        runs.push({ epoch: cursor, local: formatInTz(cursor, offset), parts: parts });
      }
      cursor += 60000;
      checked += 1;
    }
    return { ok: true, error: null, runs: runs, fields: f, source: parsed.source };
  }

  function matches(expr, localDateTime, offsetMinutes) {
    var parsed = parseCron(expr);
    if (!parsed.ok) return false;
    var offset = offsetMinutes == null ? 540 : num(offsetMinutes);
    var epoch = localToEpoch(localDateTime, offset);
    if (epoch == null) return false;
    var parts = tzDateParts(epoch, offset);
    if (!dayMatches(parsed.fields, parts)) return false;
    return parsed.fields.hour.values.indexOf(parts.hour) >= 0 &&
      parsed.fields.minute.values.indexOf(parts.minute) >= 0;
  }

  function listText(values, max) {
    var v = values.slice(0, max == null ? 10 : max);
    return v.join(', ') + (values.length > v.length ? ' …' : '');
  }

  function describe(expr) {
    var parsed = parseCron(expr);
    if (!parsed.ok) return { ok: false, text: parsed.error };
    var f = parsed.fields;
    var minuteAll = f.minute.wildcard && f.minute.values.length === 60;
    var hourAll = f.hour.wildcard && f.hour.values.length === 24;
    var domAll = f.dom.wildcard;
    var dowAll = f.dow.wildcard;
    var monthAll = f.month.wildcard;
    var time = '';
    if (minuteAll && hourAll) time = '매분';
    else if (hourAll) time = '매시 ' + listText(f.minute.values, 12) + '분';
    else time = listText(f.hour.values, 6).split(', ').map(pad2).join(', ') + ':' +
      listText(f.minute.values, 6).split(', ').map(pad2).join(', ');

    var when;
    var dowNames = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    if (domAll && dowAll && monthAll) {
      when = time === '매분' || time.indexOf('매시') === 0 ? time : '매일 ' + time;
    } else if (domAll && !dowAll && monthAll) {
      when = '매주 ' + f.dow.values.map(function (d) { return dowNames[d]; }).join('·') + ' ' + time;
    } else if (!domAll && dowAll && monthAll) {
      when = '매월 ' + listText(f.dom.values, 12) + '일 ' + time;
    } else if (!domAll && dowAll && !monthAll) {
      when = '매년 ' + listText(f.month.values, 12) + '월 ' + listText(f.dom.values, 12) + '일 ' + time;
    } else if (domAll && !dowAll && !monthAll) {
      when = labelMonths(f.month.values) + ' 매주 ' + f.dow.values.map(function (d) { return dowNames[d]; }).join('·') + ' ' + time;
    } else {
      when = labelMonths(f.month.values) + ' ' + (domAll ? '' : listText(f.dom.values, 12) + '일 ') +
        (dowAll ? '' : f.dow.values.map(function (d) { return dowNames[d]; }).join('·') + ' ') + time;
    }
    return { ok: true, text: when, fields: f };
  }

  function labelMonths(values) {
    if (!values || values.length === 12) return '';
    return values.join('·') + '월';
  }

  /* ------------------------------------------------ 정규식 */
  function compileRegex(pattern, flags) {
    var p = String(pattern == null ? '' : pattern);
    var f = String(flags == null ? '' : flags).replace(/[^gimsuy]/g, '');
    if (!p) return { ok: false, error: '정규식이 비어 있습니다', re: null };
    try {
      return { ok: true, error: null, re: new RegExp(p, f) };
    } catch (e) {
      return { ok: false, error: e.message || '정규식 문법 오류', re: null };
    }
  }

  function matchAll(pattern, flags, text, limit) {
    var c = compileRegex(pattern, flags);
    if (!c.ok) return { ok: false, error: c.error, matches: [] };
    var src = String(text == null ? '' : text);
    var capped = (flags || '').indexOf('g') < 0;
    var re = capped ? new RegExp(c.re.source, (flags || '').replace(/g/g, '') + 'g') : c.re;
    re.lastIndex = 0;
    var out = [];
    var max = Math.max(1, Math.min(500, num(limit) || 200));
    var m;
    while ((m = re.exec(src)) !== null) {
      out.push({
        value: m[0],
        index: m.index,
        groups: Array.prototype.slice.call(m, 1),
        named: m.groups ? Object.assign({}, m.groups) : null,
        end: m.index + m[0].length
      });
      if (m[0] === '') re.lastIndex += 1;   // 빈 매치 무한루프 방지
      if (out.length >= max) break;
    }
    return { ok: true, error: null, matches: out, truncated: out.length >= max };
  }

  function replaceAll(pattern, flags, text, replacement) {
    var c = compileRegex(pattern, flags);
    if (!c.ok) return { ok: false, error: c.error, result: '' };
    var f = (flags || '').replace(/g/g, '') + 'g';
    try {
      return { ok: true, error: null, result: String(text == null ? '' : text).replace(new RegExp(c.re.source, f), String(replacement == null ? '' : replacement)) };
    } catch (e) {
      return { ok: false, error: e.message, result: '' };
    }
  }

  /* ReDoS 위험 정적 진단 — 중첩 수량자·겹치는 교차 선택·무한 반복 그룹 */
  function redosRisk(pattern) {
    var p = String(pattern == null ? '' : pattern);
    var reasons = [];
    var nested = p.match(/\([^()]*[+*][^()]*\)[+*]/g) || [];
    if (nested.length) reasons.push('그룹 안의 반복(*) 위에 다시 반복(+)이 붙었습니다 — 입력이 길어지면 급격히 느려집니다.');
    if (nested.length >= 2) reasons.push('중첩 반복 그룹이 ' + nested.length + '개 있습니다 — 백트래킹이 곱해집니다.');
    if (/\((?:[^()|]*\|)+[^()]*\)[+*]/.test(p)) reasons.push('여러 선택지(|)를 묶은 그룹에 반복이 붙었습니다 — 선택지가 겹치면 지수 시간이 걸립니다.');
    if (/(\.\*){2,}/.test(p)) reasons.push('.* 패턴이 여러 번 이어져 백트래킹이 커집니다.');
    if (/\(\?[^)]*[+*][^)]*\)/.test(p)) reasons.push('수량자가 있는 그룹에 복잡한 조건이 붙었습니다.');
    var level = reasons.length >= 2 ? 'high' : reasons.length === 1 ? 'mid' : 'low';
    return { level: level, reasons: reasons, length: p.length };
  }

  /* 패턴 토큰 해설 (교육용 간이 파서) */
  function explain(pattern) {
    var p = String(pattern == null ? '' : pattern);
    var out = [];
    var i = 0;
    var classes = { d: '숫자 0-9', D: '숫자 아님', w: '단어 문자 [A-Za-z0-9_]', W: '단어 문자 아님', s: '공백', S: '공백 아님', b: '단어 경계', B: '단어 경계 아님' };
    while (i < p.length) {
      var ch = p.charAt(i);
      var token = ch, desc = '';
      if (ch === '\\' && i + 1 < p.length) {
        var nx = p.charAt(i + 1);
        token = ch + nx;
        desc = classes[nx] ? classes[nx] : ('문자 ' + nx);
        i += 2;
      } else if (ch === '[') {
        var end = p.indexOf(']', i + 1);
        while (end > 0 && p.charAt(end - 1) === '\\') end = p.indexOf(']', end + 1);
        token = end > 0 ? p.slice(i, end + 1) : p.slice(i);
        desc = '문자 클래스 ' + token;
        i = end > 0 ? end + 1 : p.length;
      } else if (ch === '(') {
        var groupEnd = findGroupEnd(p, i);
        token = p.slice(i, groupEnd + 1);
        desc = /^\?<[A-Za-z]/.test(token) ? '이름 있는 그룹' : /^\?[:=!]/.test(token) ? '조건 그룹' : '그룹';
        i = groupEnd + 1;
      } else if (ch === '^') { desc = '문자열 시작'; i += 1; }
      else if (ch === '$') { desc = '문자열 끝'; i += 1; }
      else if (ch === '*') { desc = '0회 이상 반복'; i += 1; }
      else if (ch === '+') { desc = '1회 이상 반복'; i += 1; }
      else if (ch === '?') { desc = '0회 또는 1회'; i += 1; }
      else if (ch === '.') { desc = '임의의 한 문자'; i += 1; }
      else if (ch === '|') { desc = '또는'; i += 1; }
      else { desc = "문자 '" + ch + "'"; i += 1; }
      out.push({ token: token, desc: desc });
      if (out.length > 200) break;
    }
    return out;
  }

  function findGroupEnd(p, start) {
    var depth = 0;
    for (var i = start; i < p.length; i++) {
      var c = p.charAt(i);
      if (c === '\\') { i += 1; continue; }
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return p.length - 1;
  }

  var API = {
    MACROS: MACROS,
    parseCron: parseCron,
    nextRuns: nextRuns,
    matches: matches,
    describe: describe,
    formatInTz: formatInTz,
    localToEpoch: localToEpoch,
    compileRegex: compileRegex,
    matchAll: matchAll,
    replaceAll: replaceAll,
    redosRisk: redosRisk,
    explain: explain
  };

  g.CronRegexLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
