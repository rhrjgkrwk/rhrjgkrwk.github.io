/* ============================================================
   cron-regex-lab — 화면 배선 (calc.js 사용)
   ============================================================ */
(function () {
  'use strict';

  var L = window.CronRegexLab;
  var T = window.Tools || {};

  function $(id) { return document.getElementById(id); }
  function text(id, v) { var el = $(id); if (el) el.textContent = v; }
  function html(id, v) { var el = $(id); if (el) el.innerHTML = v; }
  function val(id, d) { var el = $(id); return el ? el.value : (d == null ? '' : d); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  function setStatus(id, msg, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status' + (kind ? ' is-' + kind : '');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function tzLabel(minutes) {
    var m = Number(minutes);
    if (m === 540) return 'KST 기준';
    if (m === 0) return 'UTC 기준';
    if (m === -300) return 'EST 기준';
    if (m === 60) return 'CET 기준';
    return 'UTC' + (m >= 0 ? '+' : '') + (m / 60) + ' 기준';
  }

  var FIELD_LABEL = { minute: '분', hour: '시', dom: '일', month: '월', dow: '요일' };
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  function renderCron() {
    var expr = val('cron-expr', '0 9 * * *').trim();
    var tz = val('cron-tz', '540');
    var start = val('cron-start', '2026-12-16T00:00');
    text('cron-tz-note', tzLabel(tz));

    var desc = L.describe(expr);
    if (!desc.ok) {
      text('cron-status', desc.text, 'bad');
      text('cron-describe', '표현식을 확인하세요');
      html('cron-fields', '');
      html('cron-runs', '');
      window.__cronLast = { ok: false, error: desc.text, expr: expr };
      return;
    }
    setStatus('cron-status', '유효한 표현식', 'good');
    text('cron-describe', desc.text);

    var f = desc.fields;
    var rows = [];
    Object.keys(FIELD_LABEL).forEach(function (key) {
      var field = f[key];
      var values = field.values;
      var shown;
      if (key === 'dow') shown = values.map(function (d) { return DOW[d] + '(' + d + ')'; }).join(', ');
      else if (key === 'month') shown = values.join(', ');
      else shown = values.length > 24 ? values.slice(0, 24).join(', ') + ' … (' + values.length + '개)' : values.join(', ');
      rows.push('<tr><td>' + FIELD_LABEL[key] + '</td><td>' + esc(shown) + (field.wildcard ? ' <span class="hint">(전체)</span>' : '') + '</td></tr>');
    });
    html('cron-fields', rows.join(''));

    var res = L.nextRuns(expr, start, 8, Number(tz));
    if (!res.ok) {
      setStatus('cron-status', res.error, 'bad');
      html('cron-runs', '');
      window.__cronLast = { ok: false, error: res.error, expr: expr, description: desc.text };
      return;
    }
    var now = new Date();
    html('cron-runs', res.runs.map(function (r, idx) {
      var wd = DOW[r.parts.dow];
      var extra = idx === 0 ? '<b>다음 실행</b>' : '';
      return '<li>' + esc(r.local) + ' (' + wd + ')' + extra + '</li>';
    }).join(''));
    window.__cronLast = {
      ok: true, expr: expr, description: desc.text, tz: tzLabel(tz),
      runs: res.runs.map(function (r) { return r.local; })
    };
  }

  function flagsValue() {
    return ['g', 'i', 'm', 's', 'u'].filter(function (f) { return checked('re-' + f); }).join('');
  }

  function renderRegex() {
    var pattern = val('re-pattern', '');
    var flags = flagsValue();
    var textValue = val('re-text', '');
    var replacement = val('re-replace', '');

    var c = L.compileRegex(pattern, flags);
    if (!c.ok) {
      setStatus('re-status', c.error, 'bad');
      text('re-count', '0건');
      html('re-summary', '');
      html('re-matches', '');
      html('re-tokens', '');
      html('re-risk', '');
      text('re-replaced', '-');
      window.__reLast = { ok: false, error: c.error };
      return;
    }
    setStatus('re-status', '패턴 정상', 'good');

    var m = L.matchAll(pattern, flags, textValue, 100);
    text('re-count', m.matches.length + '건' + (m.truncated ? ' (100건까지 표시)' : ''));
    html('re-summary', [
      '<li><span>패턴 길이</span><span>' + pattern.length + '자</span></li>',
      '<li><span>플래그</span><span>' + (flags || '없음') + '</span></li>',
      '<li><span>입력 길이</span><span>' + textValue.length + '자</span></li>',
      '<li><span>매치</span><span>' + m.matches.length + '건</span></li>'
    ].join(''));

    html('re-matches', m.matches.map(function (mm, idx) {
      var groups = mm.groups.map(function (gp, gi) {
        return '$' + (gi + 1) + '=' + esc(gp == null ? '(없음)' : gp);
      }).join(' · ');
      var named = '';
      if (mm.named) {
        named = Object.keys(mm.named).map(function (k) {
          return k + '=' + esc(mm.named[k]);
        }).join(' · ');
      }
      return '<li><span class="idx">#' + (idx + 1) + ' @ ' + mm.index + '</span><div class="val">' +
        esc(mm.value) + '</div>' + (groups ? '<div class="grp">' + groups + '</div>' : '') +
        (named ? '<div class="grp">' + named + '</div>' : '') + '</li>';
    }).join('') || '<li><span class="idx">매치 없음</span></li>');

    var rep = L.replaceAll(pattern, flags, textValue, replacement);
    text('re-replaced', rep.ok ? (rep.result || '(빈 문자열)') : rep.error);

    var risk = L.redosRisk(pattern);
    html('re-risk', '<span class="badge ' + risk.level + '">ReDoS 위험 ' +
      (risk.level === 'high' ? '높음' : risk.level === 'mid' ? '중간' : '낮음') + '</span>' +
      (risk.reasons.length ? '<ul>' + risk.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : ''));

    html('re-tokens', L.explain(pattern).slice(0, 40).map(function (tk) {
      return '<li><b>' + esc(tk.token) + '</b>' + esc(tk.desc) + '</li>';
    }).join(''));

    window.__reLast = {
      ok: true, pattern: pattern, flags: flags, count: m.matches.length,
      replaced: rep.ok ? rep.result : '', risk: risk.level
    };
  }

  function renderAll() {
    try { renderCron(); } catch (e) { setStatus('cron-status', '계산 오류: ' + e.message, 'bad'); }
    try { renderRegex(); } catch (e) { setStatus('re-status', '계산 오류: ' + e.message, 'bad'); }
  }

  function copyText(txt) {
    var fn = T.copy || function (t) {
      if (navigator.clipboard) navigator.clipboard.writeText(t);
    };
    fn(txt);
  }

  function init() {
    if (!L) return;
    ['cron-expr', 'cron-start', 'cron-tz'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', renderCron);
      if (el) el.addEventListener('change', renderCron);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-cron]'), function (btn) {
      btn.addEventListener('click', function () {
        var input = $('cron-expr');
        if (input) input.value = btn.getAttribute('data-cron');
        renderCron();
      });
    });
    ['re-pattern', 're-text', 're-replace'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', renderRegex);
    });
    ['re-g', 're-i', 're-m', 're-s', 're-u'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', renderRegex);
    });
    var cc = $('cron-copy');
    if (cc) cc.addEventListener('click', function () {
      var s = window.__cronLast;
      if (!s || !s.ok) { copyText('유효한 Cron 표현식이 아닙니다: ' + ((s || {}).error || '')); return; }
      copyText('[Cron] ' + s.expr + '\n해석: ' + s.description + '\n' + s.tz + ' 다음 실행:\n' +
        s.runs.map(function (r, i) { return (i + 1) + '. ' + r; }).join('\n'));
    });
    var rc = $('re-copy');
    if (rc) rc.addEventListener('click', function () {
      var s = window.__reLast;
      if (!s || !s.ok) { copyText('정규식 오류: ' + ((s || {}).error || '')); return; }
      copyText('[정규식] /' + s.pattern + '/' + s.flags + '\n매치 ' + s.count + '건\n치환 결과:\n' + s.replaced);
    });
    renderAll();
  }

  window.__labRenderCron = renderCron;
  window.__labRenderRegex = renderRegex;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
