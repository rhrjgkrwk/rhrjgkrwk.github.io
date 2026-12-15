/* ============================================================
   loan-calc/app.js — 화면 배선 (계산은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var COUPANG_PARTNER = 'AF8739977';
  var state = { type: 'annuity' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }

  function parseNum(v) {
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원₩%]/g, '');
    if (!s) return 0;
    var mult = 1;
    if (/억$/.test(s)) { mult = 100000000; s = s.replace(/억$/, ''); }
    else if (/만$/.test(s)) { mult = 10000; s = s.replace(/만$/, ''); }
    var n = parseFloat(s);
    if (!isFinite(n)) n = 0;
    return n * mult;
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

  function pct(x, digits) {
    var d = digits == null ? 1 : digits;
    return (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  function setText(id, text) {
    var e = $(id);
    if (e) e.textContent = text;
  }
  function setHtml(id, html) {
    var e = $(id);
    if (e) e.innerHTML = html;
  }

  function readInputs() {
    var years = Math.min(40, Math.max(1, Math.round(parseNum(val('years'))) || 1));
    var months = years * 12;
    return {
      principal: Math.min(1e12, Math.max(0, Math.round(parseNum(val('amount'))))),
      ratePct: Math.min(30, Math.max(0, parseNum(val('rate')))),
      years: years,
      months: months,
      graceMonths: Math.min(months - 1, Math.max(0, Math.round(parseNum(val('grace'))))),
      type: state.type
    };
  }

  function render() {
    var o = readInputs();
    var Calc = global.LoanCalc;
    if (!Calc) return;

    var current = Calc.schedule({
      principal: o.principal, ratePct: o.ratePct, months: o.months,
      graceMonths: o.graceMonths, type: o.type
    });

    /* -------------------------------------------------- 헤드라인 */
    var labels = { annuity: '원리금균등', equalPrincipal: '원금균등', bullet: '만기일시' };
    setText('headline-method', labels[o.type] + ' 월 상환액');
    setText('headline-note', o.months + '개월 · 금리 ' + (Math.round(o.ratePct * 100) / 100) + '%' +
      (o.graceMonths ? ' · 거치 ' + o.graceMonths + '개월' : ''));
    setText('headline-payment', comma(current.firstPayment));
    setText('headline-sub',
      (o.type === 'bullet' ? '월 이자 ' + won(current.firstPayment) + ' · 만기 원금 ' + won(o.principal)
        : '총 이자 ' + won(current.totalInterest) + ' · 총 상환 ' + won(current.totalPayment)));
    setText('headline-detail', {
      annuity: '원리금균등은 매달 같은 금액을 내고, 원금 비중이 갈수록 커집니다.',
      equalPrincipal: '원금균등은 첫 달 부담이 가장 크고 매달 납입액이 줄어듭니다.',
      bullet: '만기일시는 이자만 내다가 마지막 회차에 원금 전액을 갚습니다.'
    }[o.type]);

    setText('stat-total-interest', shortWon(current.totalInterest));
    setText('stat-total-payment', shortWon(current.totalPayment));
    setText('stat-ratio', pct(current.interestRatio * 100, 1).replace('%', ''));
    setText('stat-peak', shortWon(current.peakPayment));

    /* -------------------------------------------------- 비교 표 */
    var rows = Calc.compare({
      principal: o.principal, ratePct: o.ratePct, months: o.months, graceMonths: o.graceMonths
    });
    var minInterest = Math.min.apply(null, rows.map(function (r) { return r.totalInterest; }));
    var html = rows.map(function (r) {
      var best = Math.abs(r.totalInterest - minInterest) < 1;
      return '<tr' + (best ? ' class="is-best"' : '') + '>' +
        '<td>' + r.label + '</td>' +
        '<td>' + comma(r.firstPayment) + '원</td>' +
        '<td>' + comma(r.lastPayment) + '원</td>' +
        '<td class="num-strong">' + comma(r.totalInterest) + '원' +
        (best ? ' <span class="badge badge--good">총 이자 최소</span>' : '') + '</td>' +
        '<td>' + comma(r.totalPayment) + '원</td>' +
        '<td>' + pct(r.interestRatio * 100, 1) + '</td>' +
        '</tr>';
    }).join('');
    setHtml('compare-body', html);

    var ann = rows[0], eqp = rows[1], bul = rows[2];
    setText('compare-note', '이 조건에서 총 이자는 ' + eqp.label + ' ' + shortWon(eqp.totalInterest) + '원, ' +
      ann.label + ' ' + shortWon(ann.totalInterest) + '원, ' + bul.label + ' ' + shortWon(bul.totalInterest) +
      '원 순입니다. 원리금균등 대비 원금균등은 ' + shortWon(ann.totalInterest - eqp.totalInterest) +
      '원 적고, 만기일시는 ' + shortWon(bul.totalInterest - ann.totalInterest) + '원 많습니다.');

    /* -------------------------------------------------- 스케줄 */
    renderSchedule(o);
    renderSensitivity(o);
    renderEarly(o);
    syncTabs();
  }

  function renderSchedule(o) {
    var Calc = global.LoanCalc;
    var s = Calc.schedule({
      principal: o.principal, ratePct: o.ratePct, months: o.months,
      graceMonths: o.graceMonths, type: o.type
    });
    var yearly = Calc.yearly(s.rows);

    setHtml('year-body', yearly.map(function (y) {
      return '<tr><td>' + y.year + '년차</td><td>' + comma(y.payment) + '원</td><td>' + comma(y.principal) +
        '원</td><td>' + comma(y.interest) + '원</td><td>' + comma(y.balance) + '원</td></tr>';
    }).join(''));

    setHtml('sched-body', s.rows.map(function (r) {
      return '<tr><td>' + r.n + '회</td><td>' + comma(r.payment) + '원</td><td>' + comma(r.principal) +
        '원</td><td>' + comma(r.interest) + '원</td><td>' + comma(r.balance) + '원</td></tr>';
    }).join(''));

    scheduleCache = s;
  }

  var scheduleCache = null;

  function renderSensitivity(o) {
    var Calc = global.LoanCalc;
    var rows = Calc.sensitivity({
      principal: o.principal, ratePct: o.ratePct, months: o.months,
      type: o.type, graceMonths: o.graceMonths
    });
    var base = rows.filter(function (r) { return r.delta === 0; })[0] || rows[0];
    setHtml('sens-body', rows.map(function (r) {
      var diff = r.firstPayment - base.firstPayment;
      var label = r.delta === 0 ? '기준' : (r.delta > 0 ? '+' : '') + r.delta + '%p';
      var diffText = r.delta === 0 ? '—' : (diff > 0 ? '+' : '−') + comma(Math.abs(diff)) + '원';
      var cls = r.delta === 0 ? ' class="is-best"' : '';
      return '<tr' + cls + '><td>' + (Math.round(r.ratePct * 100) / 100) + '% <em>' + label + '</em></td><td>' +
        comma(r.firstPayment) + '원</td><td>' + comma(r.totalInterest) + '원</td><td>' +
        comma(r.totalPayment) + '원</td><td>' + diffText + '</td></tr>';
    }).join(''));
  }

  function renderEarly(o) {
    var Calc = global.LoanCalc;
    var r = Calc.earlyRepayment({
      principal: o.principal, ratePct: o.ratePct, months: o.months, type: o.type,
      graceMonths: o.graceMonths,
      prepayAmount: parseNum(val('prepay')),
      elapsedMonths: parseNum(val('elapsed')),
      feeRatePct: parseNum(val('fee-rate')),
      exemptMonths: parseNum(val('exempt'))
    });

    setText('ep-balance', won(r.balance));
    setText('ep-prepay', won(r.prepayAmount));
    setText('ep-interest-before', won(r.interestBefore));
    setText('ep-interest-after', won(r.interestAfter));
    setText('ep-fee', comma(r.fee));
    setText('ep-fee-sub', r.fee > 0
      ? comma(r.prepayAmount) + '원 × ' + (Math.round(r.feeRatePct * 100) / 100) + '% × (' +
        r.remainingMonths + '개월 ÷ ' + o.months + '개월)'
      : (r.exemptApplied ? '면제기간(' + r.elapsedMonths + '개월)이 지나 수수료가 없습니다' : '중도상환금액이 없습니다'));
    setText('ep-exempt-note', r.exemptApplied ? '면제기간 경과 · 수수료 0원' : '면제기간 이전');
    setText('ep-interest-saved', won(r.interestSaved));
    setText('ep-payment-change', comma(r.paymentBefore) + ' → ' + comma(r.paymentAfter) + '원');
    setText('ep-monthly-saving', won(r.monthlySaving));
    setText('ep-net', won(r.netBenefit));
    setText('ep-note', r.fee > 0
      ? '수수료 ' + won(r.fee) + '를 월 납입 감소분으로 회수하는 데 ' + r.breakEvenMonths + '개월이 걸립니다. 순이익은 ' + won(r.netBenefit) + '입니다.'
      : '수수료가 없으면 절감 이자 ' + won(r.interestSaved) + '가 그대로 이득입니다.');
  }

  function syncTabs() {
    var buttons = document.querySelectorAll('#sched-tabs button');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-sched') === state.type;
      buttons[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var segs = document.querySelectorAll('#type-seg button');
    for (var j = 0; j < segs.length; j++) {
      var on2 = segs[j].getAttribute('data-type') === state.type;
      segs[j].setAttribute('aria-pressed', on2 ? 'true' : 'false');
    }
  }

  function setType(type) {
    if (!type) return;
    state.type = type;
    var panel = $('sched-panel');
    if (panel) panel.hidden = false;
    render();
  }

  function downloadCsv() {
    var Calc = global.LoanCalc;
    if (!Calc || !scheduleCache) return;
    var csv = '\ufeff' + Calc.toCsv(scheduleCache.rows);
    try {
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'loan-schedule-' + state.type + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast('스케줄 CSV를 저장했습니다');
    } catch (e) {
      toast('이 브라우저에서는 저장할 수 없습니다');
    }
  }

  /* ---------------------------------------------------- 토스트 */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 1800);
  }

  /* ---------------------------------------------------- 광고/제휴 */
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

  function initAffiliate() {
    var links = document.querySelectorAll('a[data-coupang]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var subid = a.getAttribute('data-subid') || 'webtools';
      var href = a.getAttribute('href') || '';
      if (href.indexOf('link.coupang.com') < 0) {
        a.setAttribute('href', 'https://link.coupang.com/re/AFFSDP?lptag=' + COUPANG_PARTNER + '&subid=' + subid);
      }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'nofollow sponsored noopener');
    }
  }

  /* ---------------------------------------------------- 입력 배선 */
  function bind() {
    ['amount', 'rate', 'years', 'grace', 'prepay', 'elapsed', 'fee-rate', 'exempt'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('input', render);
      e.addEventListener('change', render);
      e.addEventListener('blur', function () {
        var v = parseNum(e.value);
        if (/amount|prepay/.test(id) && v) e.value = comma(v);
        render();
      });
    });

    var seg = document.querySelectorAll('#type-seg button');
    for (var i = 0; i < seg.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { setType(btn.getAttribute('data-type')); });
      })(seg[i]);
    }

    var tabs = document.querySelectorAll('#sched-tabs button');
    for (var j = 0; j < tabs.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () { setType(btn.getAttribute('data-sched')); });
      })(tabs[j]);
    }

    var csv = $('csv-button');
    if (csv) csv.addEventListener('click', downloadCsv);
  }

  function init() {
    initAds();
    initAffiliate();
    bind();
    render();
  }

  global.LoanApp = { render: render, setType: setType, readInputs: readInputs, state: state };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
