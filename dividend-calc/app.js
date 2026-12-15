/* ============================================================
   dividend-calc/app.js — 화면 배선 (계산은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var state = { market: 'kr' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }
  function checked(id) { var e = $(id); return !!(e && e.checked); }
  function setText(id, t) { var e = $(id); if (e) e.textContent = t; }
  function setHtml(id, h) { var e = $(id); if (e) e.innerHTML = h; }

  function parseNum(v) {
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원₩$%]/g, '');
    if (!s) return 0;
    var mult = 1;
    if (/억$/.test(s)) { mult = 100000000; s = s.replace(/억$/, ''); }
    else if (/만$/.test(s)) { mult = 10000; s = s.replace(/만$/, ''); }
    var n = parseFloat(s);
    return isFinite(n) ? n * mult : 0;
  }
  function comma(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    v = Math.round(v);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }
  function won(n) { return comma(n) + '원'; }
  function shortWon(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var a = Math.abs(v);
    var out;
    if (a >= 100000000) {
      var eok = Math.floor(a / 100000000);
      var man = Math.round((a % 100000000) / 10000);
      out = comma(eok) + '억' + (man ? ' ' + comma(man) + '만' : '');
    } else if (a >= 10000) {
      out = comma(Math.round(a / 10000)) + '만';
    } else {
      out = comma(a);
    }
    return (neg ? '-' : '') + out;
  }
  function pct(v, d) {
    var dd = d == null ? 2 : d;
    return (Math.round(Number(v) * Math.pow(10, dd)) / Math.pow(10, dd)).toFixed(dd) + '%';
  }

  function currentTax() {
    var Calc = global.DividendCalc;
    var t = Calc.dividendTax({ market: state.market, treaty: !checked('d-no-treaty') });
    var custom = parseNum(val('d-tax'));
    if (custom > 0) {
      return { withheldPct: custom, extraPct: 0, totalPct: custom, note: '직접 입력한 세율 ' + custom + '%' };
    }
    return t;
  }

  function readInputs() {
    var tax = currentTax();
    return {
      principal: parseNum(val('d-principal')),
      yieldPct: parseNum(val('d-yield')),
      growthPct: parseNum(val('d-growth')),
      priceGrowthPct: parseNum(val('d-price')),
      monthlyAdd: parseNum(val('d-add')),
      years: Math.min(60, Math.max(1, Math.round(parseNum(val('d-years')) || 1))),
      taxPct: tax.totalPct,
      reinvest: checked('d-reinvest'),
      tax: tax
    };
  }

  /* ------------------------------------------------ SVG 막대 차트 */
  function barChart(rows) {
    var n = rows.length;
    if (!n) return '';
    var W = 720, H = 240, padL = 46, padR = 14, padT = 16, padB = 30;
    var iw = W - padL - padR, ih = H - padT - padB;
    var max = 0;
    for (var i = 0; i < n; i++) max = Math.max(max, rows[i].netDividend);
    if (max <= 0) max = 1;
    var bw = Math.max(2, (iw / n) * 0.66);
    var step = iw / n;
    var parts = [];
    parts.push('<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="연도별 세후 배당금 막대 차트">');
    /* 가로 눈금 3개 */
    for (var g = 0; g <= 2; g++) {
      var gy = padT + ih - ih * g / 2;
      var gv = max * g / 2;
      parts.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) +
        '" y2="' + gy.toFixed(1) + '" stroke="#eef3f7" stroke-width="1"/>');
      parts.push('<text x="' + (padL - 6) + '" y="' + (gy + 4).toFixed(1) +
        '" text-anchor="end" font-size="10" fill="#6b8194">' + shortWon(gv) + '</text>');
    }
    for (var k = 0; k < n; k++) {
      var r = rows[k];
      var h = Math.max(1, ih * r.netDividend / max);
      var x = padL + step * k + (step - bw) / 2;
      var y = padT + ih - h;
      parts.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) +
        '" height="' + h.toFixed(1) + '" rx="2" fill="#047857" opacity="' +
        (0.55 + 0.45 * (k + 1) / n).toFixed(2) + '"><title>' + r.year + '년차 ' + comma(r.netDividend) + '원</title></rect>');
      if (n <= 15 || k % Math.ceil(n / 12) === 0 || k === n - 1) {
        parts.push('<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 10) +
          '" text-anchor="middle" font-size="10" fill="#6b8194">' + r.year + '년</text>');
      }
    }
    parts.push('</svg>');
    return parts.join('');
  }

  /* ------------------------------------------------ 1) 배당·DRIP */
  function renderProjection() {
    var Calc = global.DividendCalc;
    if (!Calc) return;
    var o = readInputs();
    var r = Calc.projection(o);
    var yearlyGross = Math.round(o.principal * o.yieldPct / 100);
    var yearlyTax = Math.round(yearlyGross * o.taxPct / 100);
    var yearlyNet = yearlyGross - yearlyTax;

    setText('headline-monthly', comma(Math.round(yearlyNet / 12)));
    setText('headline-note', o.market === 'us' ? '미국 배당 · 실효 ' + o.taxPct + '%' : '국내 배당 · 15.4%');
    setText('headline-sub', '세전 연배당 ' + won(yearlyGross) + ' − 세금 ' + won(yearlyTax) +
      ' = 세후 ' + won(yearlyNet) + (o.reinvest ? ' · 전액 재투자 가정' : ' · 현금 수령 가정'));
    setText('stat-gross', shortWon(yearlyGross));
    setText('stat-tax', shortWon(yearlyTax));
    setText('stat-net', shortWon(yearlyNet));
    setText('stat-yield', (o.taxPct > 0 ? (o.yieldPct * (1 - o.taxPct / 100)).toFixed(2) : o.yieldPct.toFixed(2)));

    setText('kv-principal', won(o.principal));
    setText('kv-tax-rate', o.taxPct + '%');
    setText('kv-invested', won(r.invested));
    setText('kv-end', won(r.endValue));
    setText('kv-gain', (r.gain >= 0 ? '+' : '−') + won(Math.abs(r.gain)).replace('−', ''));
    setText('kv-cum-net', won(r.totalNet));
    setText('kv-cum-tax', won(r.totalTax));
    setText('kv-final-month', won(r.finalMonthlyNet));
    setText('tax-note', o.tax.note);

    setHtml('d-body', r.rows.map(function (row) {
      return '<tr><td>' + row.year + '년차</td><td>' + row.yieldPct.toFixed(2) + '%</td><td>' +
        comma(row.startValue) + '원</td><td>' + comma(row.grossDividend) + '원</td><td>' +
        comma(row.tax) + '원</td><td class="num-strong">' + comma(row.netDividend) + '원</td><td>' +
        comma(row.monthlyNet) + '원</td><td>' + comma(row.endValue) + '원</td></tr>';
    }).join(''));

    var chart = $('d-chart');
    if (chart) {
      chart.innerHTML = barChart(r.rows);
      chart.setAttribute('aria-label', '연도별 세후 배당금 차트');
    }
    setText('chart-note', r.rows.length + '년 동안 세후 배당금 합계 ' + won(r.totalNet) +
      ', 마지막 해 월평균 ' + won(r.finalMonthlyNet) + '입니다.');
  }

  /* ------------------------------------------------ 2) 목표 월배당 */
  function renderTarget() {
    var Calc = global.DividendCalc;
    if (!Calc) return;
    var target = parseNum(val('t-target'));
    var yieldPct = parseNum(val('t-yield'));
    var taxPct = currentTax().totalPct;
    var need = Calc.requiredPrincipal({ monthlyTarget: target, yieldPct: yieldPct, taxPct: taxPct });
    setText('t-need', isFinite(need.principal) ? comma(need.principal) : '계산 불가');
    setText('t-need-sub', '세후 배당수익률 ' + need.netYieldPct.toFixed(2) + '% · 연 ' + won(need.yearlyNet) + ' 필요');
    setText('t-tax', taxPct + '%');

    var o = readInputs();
    var reach = Calc.yearsToTarget({
      principal: o.principal, yieldPct: yieldPct || o.yieldPct, growthPct: o.growthPct,
      priceGrowthPct: o.priceGrowthPct, monthlyAdd: o.monthlyAdd, years: o.years,
      taxPct: taxPct, reinvest: o.reinvest, monthlyTarget: target
    });
    var nowMonthly = Math.round(o.principal * (yieldPct || o.yieldPct) / 100 * (1 - taxPct / 100) / 12);
    setText('t-now', won(nowMonthly));
    if (reach) {
      setText('t-reach', reach.years + '년차');
      setText('t-reach-note', '지금 조건(원금·수익률·성장률·재투자·추가 적립)으로 ' + reach.years +
        '년차에 세후 월배당 ' + won(reach.row.monthlyNet) + '에 도달합니다.');
    } else {
      setText('t-reach', '60년 내 미도달');
      setText('t-reach-note', '수익률·추가 적립·재투자를 조정하면 도달 시점이 앞당겨집니다.');
    }
  }

  /* ------------------------------------------------ 3) 금융소득 과세 비교 */
  function renderFinancial() {
    var Calc = global.DividendCalc;
    if (!Calc) return;
    var r = Calc.financialCompare({
      financialIncome: parseNum(val('f-fin')),
      otherIncome: parseNum(val('f-other')),
      deductions: parseNum(val('f-ded'))
    });
    setHtml('f-body', r.options.map(function (op) {
      var best = op.key === r.best.key;
      return '<tr' + (best ? ' class="is-best"' : '') + '><td>' + op.label +
        (best ? ' <span class="badge badge--good">유리</span>' : '') + '</td>' +
        '<td>' + comma(op.total) + '원</td><td>' + comma(op.additional) + '원</td>' +
        '<td>' + pct(r.financialIncome > 0 ? op.total / r.financialIncome * 100 : 0, 2) + '</td></tr>';
    }).join(''));
    var badge = $('f-badge');
    if (badge) {
      badge.textContent = r.overThreshold ? '종합과세 대상 (2,000만원 초과)' : '2,000만원 이하 — 분리과세';
      badge.className = 'badge ' + (r.overThreshold ? 'badge--warn' : 'badge--good');
    }
    setText('f-note', r.overThreshold
      ? '금융소득이 2,000만원을 넘어 종합과세 대상입니다. 이 계산에서는 ' + r.best.label +
        '이 가장 유리합니다(세금 ' + won(r.best.total) + ').'
      : '금융소득이 2,000만원 이하라 15.4% 원천징수로 종결됩니다. 종합과세 대상이 아닙니다.');
    setText('f-threshold', comma(r.threshold) + '원');
  }

  /* ------------------------------------------------ 광고·제휴 */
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

  function bind() {
    ['d-principal', 'd-yield', 'd-growth', 'd-price', 'd-add', 'd-years', 'd-tax',
      't-target', 't-yield', 'f-fin', 'f-other', 'f-ded'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('input', renderAll);
      e.addEventListener('change', renderAll);
      e.addEventListener('blur', function () {
        if (/yield|growth|price|tax/.test(id)) return;
        var v = parseNum(e.value);
        if (v) e.value = comma(v);
        renderAll();
      });
    });

    ['d-reinvest', 'd-no-treaty'].forEach(function (id) {
      var e = $(id);
      if (e) e.addEventListener('change', renderAll);
    });

    var seg = document.querySelectorAll('#d-market button');
    for (var i = 0; i < seg.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.market = btn.getAttribute('data-market');
          for (var k = 0; k < seg.length; k++) {
            seg[k].setAttribute('aria-pressed', seg[k] === btn ? 'true' : 'false');
          }
          var usOnly = $('us-option');
          if (usOnly) usOnly.hidden = state.market !== 'us';
          renderAll();
        });
      })(seg[i]);
    }
  }

  function renderAll() {
    renderProjection();
    renderTarget();
    renderFinancial();
  }

  function init() {
    initAds();
    bind();
    renderAll();
  }

  global.DividendApp = { renderAll: renderAll, state: state };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
