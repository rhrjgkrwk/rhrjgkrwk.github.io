/* ============================================================
   json-sql-tools/app.js — 변환기 화면 배선 (변환은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var state = { tab: 'json', yamlDir: 'toYaml', csvDir: 'toCsv' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }
  function checked(id) { var e = $(id); return !!(e && e.checked); }
  function setOut(id, text) { var e = $(id); if (e) e.value = text; }
  function setStatus(id, text, kind) {
    var e = $(id);
    if (!e) return;
    e.textContent = text;
    e.className = 'status-line' + (kind === 'bad' ? ' is-bad' : (kind === 'good' ? ' is-good' : ''));
  }

  /* ------------------------------------------------ 샘플 데이터 */
  var SAMPLES = {
    users: [
      { id: 1, name: '김창희', role: 'backend', joined: '2018-03-02', active: true, salary: 5200000 },
      { id: 2, name: '이수민', role: 'frontend', joined: '2020-07-13', active: true, salary: 4700000 },
      { id: 3, name: "O'Brien", role: 'data', joined: '2022-01-10', active: false, salary: 6100000 }
    ],
    orders: [
      {
        orderId: 'A-1001', orderedAt: '2026-12-01 14:20:00', paid: true,
        customer: { id: 7, name: '박지훈', grade: 'VIP' },
        items: [{ sku: 'SKU-1', qty: 2, price: 12900 }, { sku: 'SKU-2', qty: 1, price: 3500 }],
        memo: null
      },
      {
        orderId: 'A-1002', orderedAt: '2026-12-02 09:05:00', paid: false,
        customer: { id: 8, name: '최민서', grade: 'NEW' },
        items: [{ sku: 'SKU-3', qty: 5, price: 2100 }],
        memo: '주말 배송 요청'
      }
    ],
    insert: "INSERT INTO users (id, name, active) VALUES\n  (1, '김창희', TRUE),\n  (2, 'O''Brien', FALSE),\n  (3, NULL, NULL);"
  };

  function sampleTextFor(kind) {
    return JSON.stringify(SAMPLES[kind], null, 2);
  }

  /* ------------------------------------------------ 1) JSON 정리 */
  function runJson() {
    var raw = val('json-in');
    if (!raw.trim()) { setOut('json-out', ''); setStatus('json-status', 'JSON을 붙여넣으면 바로 정리합니다.', ''); return; }
    var p = global.JsonSql.parseJson(raw);
    if (!p.ok) { setOut('json-out', ''); setStatus('json-status', 'JSON 오류 — ' + p.error, 'bad'); return; }
    var out = global.JsonSql.toJson(p.value, { compact: checked('json-compact'), sortKeys: checked('json-sort') });
    setOut('json-out', out);
    setStatus('json-status', '정상 JSON · ' + describe(p.value) + ' · ' + out.length.toLocaleString() + '자', 'good');
  }

  function describe(v) {
    if (Array.isArray(v)) return '배열 ' + v.length + '항목';
    if (global.JsonSql.isPlainObject(v)) return '객체 키 ' + Object.keys(v).length + '개';
    if (v === null) return 'null';
    return typeof v + ' 값';
  }

  /* ------------------------------------------------ 2) YAML */
  function runYaml() {
    var raw = val('yaml-in');
    if (!raw.trim()) { setOut('yaml-out', ''); setStatus('yaml-status', 'JSON 또는 YAML을 붙여넣으세요.', ''); return; }
    if (state.yamlDir === 'toYaml') {
      var p = global.JsonSql.parseJson(raw);
      if (!p.ok) { setOut('yaml-out', ''); setStatus('yaml-status', 'JSON 오류 — ' + p.error, 'bad'); return; }
      var y = global.JsonSql.toYaml(p.value);
      setOut('yaml-out', y);
      setStatus('yaml-status', 'JSON → YAML · ' + y.split('\n').length + '줄', 'good');
    } else {
      var r = global.JsonSql.fromYaml(raw);
      if (!r.ok) { setOut('yaml-out', ''); setStatus('yaml-status', 'YAML 오류 — ' + r.error, 'bad'); return; }
      var j = global.JsonSql.toJson(r.value);
      setOut('yaml-out', j);
      setStatus('yaml-status', 'YAML → JSON · ' + describe(r.value), 'good');
    }
  }

  /* ------------------------------------------------ 3) CSV */
  function runCsv() {
    var raw = val('csv-in');
    if (!raw.trim()) { setOut('csv-out', ''); setStatus('csv-status', 'JSON 또는 CSV를 붙여넣으세요.', ''); return; }
    if (state.csvDir === 'toCsv') {
      var p = global.JsonSql.parseJson(raw);
      if (!p.ok) { setOut('csv-out', ''); setStatus('csv-status', 'JSON 오류 — ' + p.error, 'bad'); return; }
      var c = global.JsonSql.toCsv(p.value);
      if (!c.ok) { setOut('csv-out', ''); setStatus('csv-status', '변환 실패 — ' + c.error, 'bad'); return; }
      setOut('csv-out', c.text);
      setStatus('csv-status', 'JSON → CSV · ' + c.rows + '행 × ' + (c.columns || []).length + '열', 'good');
    } else {
      var r = global.JsonSql.fromCsv(raw);
      if (!r.ok) { setOut('csv-out', ''); setStatus('csv-status', 'CSV 오류 — ' + r.error, 'bad'); return; }
      setOut('csv-out', global.JsonSql.toJson(r.value));
      setStatus('csv-status', 'CSV → JSON · ' + r.value.length + '행 (값은 모두 문자열)', 'good');
    }
  }

  /* ------------------------------------------------ 4) SQL INSERT */
  function runInsert() {
    var raw = val('insert-in');
    if (!raw.trim()) { setOut('insert-out', ''); setStatus('insert-status', 'JSON 배열을 붙여넣으세요.', ''); return; }
    var p = global.JsonSql.parseJson(raw);
    if (!p.ok) { setOut('insert-out', ''); setStatus('insert-status', 'JSON 오류 — ' + p.error, 'bad'); return; }
    var r = global.JsonSql.toInsert(p.value, {
      table: val('insert-table') || 'my_table',
      batch: Number(val('insert-batch')) || 100
    });
    if (!r.ok) { setOut('insert-out', ''); setStatus('insert-status', '변환 실패 — ' + r.error, 'bad'); return; }
    setOut('insert-out', r.text);
    setStatus('insert-status', r.rows + '행 · ' + r.columns.length + '컬럼 → INSERT 문 ' +
      (r.text.split('INSERT INTO').length - 1) + '개', 'good');
  }

  /* ------------------------------------------------ 5) DDL */
  function runDdl() {
    var raw = val('ddl-in');
    if (!raw.trim()) { setOut('ddl-out', ''); setStatus('ddl-status', 'JSON 배열을 붙여넣으세요.', ''); return; }
    var p = global.JsonSql.parseJson(raw);
    if (!p.ok) { setOut('ddl-out', ''); setStatus('ddl-status', 'JSON 오류 — ' + p.error, 'bad'); return; }
    var r = global.JsonSql.toDdl(p.value, {
      table: val('ddl-table') || 'my_table',
      dialect: val('ddl-dialect') || 'postgres'
    });
    if (!r.ok) { setOut('ddl-out', ''); setStatus('ddl-status', '변환 실패 — ' + r.error, 'bad'); return; }
    setOut('ddl-out', r.text);
    setStatus('ddl-status', r.rows + '행 값으로 ' + r.columns.length + '컬럼 타입을 추론했습니다.', 'good');
  }

  /* ------------------------------------------------ 6) SQL → JSON */
  function runSql2Json() {
    var raw = val('sql-in');
    if (!raw.trim()) { setOut('sql-out', ''); setStatus('sql-status', 'INSERT 문을 붙여넣으세요.', ''); return; }
    var r = global.JsonSql.parseInsert(raw);
    if (!r.ok) { setOut('sql-out', ''); setStatus('sql-status', 'SQL 오류 — ' + r.error, 'bad'); return; }
    setOut('sql-out', global.JsonSql.toJson(r.value));
    setStatus('sql-status', r.table + ' · ' + r.rows + '행을 JSON으로 변환했습니다.', 'good');
  }

  function runAll() {
    runJson();
    runYaml();
    runCsv();
    runInsert();
    runDdl();
    runSql2Json();
  }

  /* ------------------------------------------------ 복사·저장 */
  function copyFrom(id) {
    var e = $(id);
    if (!e || !e.value) return;
    var finish = function (okFlag) { setStatus(id.replace('-out', '-status'), okFlag ? '결과를 복사했습니다.' : '복사가 막혔습니다. 직접 선택해 복사하세요.', okFlag ? 'good' : ''); };
    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(e.value).then(function () { finish(true); }, function () { finish(false); });
    } else {
      e.select();
      try { document.execCommand('copy'); finish(true); } catch (err) { finish(false); }
    }
  }

  function downloadFrom(id, filename) {
    var e = $(id);
    if (!e || !e.value) return;
    try {
      var blob = new Blob([e.value], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (err) { /* 다운로드 미지원 브라우저 */ }
  }

  /* ------------------------------------------------ 탭·이벤트 */
  function showTab(name) {
    state.tab = name;
    var tabs = document.querySelectorAll('#js-tabs button');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-pane') === name;
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var panes = document.querySelectorAll('.panel');
    for (var j = 0; j < panes.length; j++) {
      if (panes[j].getAttribute('data-pane') === name) panes[j].removeAttribute('hidden');
      else panes[j].setAttribute('hidden', '');
    }
  }

  function bind() {
    var inMap = {
      'json-in': runJson, 'yaml-in': runYaml, 'csv-in': runCsv,
      'insert-in': runInsert, 'ddl-in': runDdl, 'sql-in': runSql2Json
    };
    Object.keys(inMap).forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('input', inMap[id]);
    });
    ['json-compact', 'json-sort'].forEach(function (id) {
      var e = $(id);
      if (e) e.addEventListener('change', runJson);
    });
    ['insert-table', 'insert-batch'].forEach(function (id) {
      var e = $(id);
      if (e) e.addEventListener('input', runInsert);
    });
    ['ddl-table'].forEach(function (id) {
      var e = $(id);
      if (e) e.addEventListener('input', runDdl);
    });
    var dialect = $('ddl-dialect');
    if (dialect) dialect.addEventListener('change', runDdl);

    var tabs = document.querySelectorAll('#js-tabs button');
    for (var i = 0; i < tabs.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { showTab(btn.getAttribute('data-pane')); });
      })(tabs[i]);
    }

    var actions = document.querySelectorAll('[data-act]');
    for (var j = 0; j < actions.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-act');
          var target = btn.getAttribute('data-target');
          if (act === 'copy') copyFrom(target);
          else if (act === 'download') downloadFrom(target, btn.getAttribute('data-name') || 'output.txt');
          else if (act === 'sample') {
            var kind = btn.getAttribute('data-sample');
            var id = btn.getAttribute('data-input');
            var e = $(id);
            if (e) { e.value = sampleTextFor(kind); runAll(); }
          } else if (act === 'clear') {
            var input = $(btn.getAttribute('data-input'));
            var out = $(btn.getAttribute('data-target'));
            if (input) input.value = '';
            if (out) out.value = '';
            runAll();
          } else if (act === 'dir') {
            var group = btn.getAttribute('data-group');
            var dir = btn.getAttribute('data-dir');
            if (group === 'yaml') { state.yamlDir = dir; runYaml(); }
            else if (group === 'csv') { state.csvDir = dir; runCsv(); }
            var sib = document.querySelectorAll('[data-group="' + group + '"]');
            for (var k = 0; k < sib.length; k++) sib[k].setAttribute('aria-pressed', sib[k] === btn ? 'true' : 'false');
            var label = $(group + '-label');
            if (label) {
              label.textContent = dir === 'toYaml' ? 'JSON 입력' : (dir === 'toJson' ? 'YAML 입력' : (dir === 'toCsv' ? 'JSON 입력' : 'CSV 입력'));
            }
          }
        });
      })(actions[j]);
    }
  }

  /* ------------------------------------------------ 광고 */
  function initAds() {
    var slots = document.querySelectorAll('[data-ad]');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var id = slot.getAttribute('data-ad') || '';
      var ins = slot.querySelector('ins.adsbygoogle');
      var note = slot.querySelector('.ad-note');
      if (ins && /^\d{6,}$/.test(id)) {
        ins.setAttribute('data-ad-client', ADSENSE_CLIENT);
        ins.setAttribute('data-ad-slot', id);
        ins.setAttribute('data-ad-format', 'auto');
        ins.setAttribute('data-full-width-responsive', 'true');
        try { (global.adsbygoogle = global.adsbygoogle || []).push({}); } catch (e) { /* 승인 전 */ }
      } else if (ins) {
        ins.style.display = 'none';
        if (note) note.hidden = false;
      }
    }
  }

  function seed() {
    var pairs = [['json-in', 'users'], ['yaml-in', 'users'], ['csv-in', 'users'],
      ['insert-in', 'orders'], ['ddl-in', 'users']];
    for (var i = 0; i < pairs.length; i++) {
      var e = $(pairs[i][0]);
      if (e && !e.value) e.value = sampleTextFor(pairs[i][1]);
    }
    var s = $('sql-in');
    if (s && !s.value) s.value = SAMPLES.insert;
  }

  function init() {
    initAds();
    seed();
    bind();
    showTab('json');
    runAll();
  }

  global.JsonSqlApp = { runAll: runAll, showTab: showTab, state: state };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : this);
