/* ============================================================
   vat-calc/app.js — 화면 배선 (계산은 calc.js)
   ============================================================ */
(function (global) {
  'use strict';

  var ADSENSE_CLIENT = 'ca-pub-9274941720298569';
  var COUPANG_PARTNER = 'AF8739977';
  var state = { convMode: 'supply' };

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? e.value : ''; }
  function setText(id, text) { var e = $(id); if (e) e.textContent = text; }
  function setHtml(id, html) { var e = $(id); if (e) e.innerHTML = html; }

  function parseNum(v) {
    if (v == null) return 0;
    var s = String(v).replace(/[,\s원₩%]/g, '');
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

  /* ------------------------------------------------ 1) 공급가액 ↔ 부가세 */
  function renderConvert() {
    var Calc = global.VatCalc;
    if (!Calc) return;
    var amount = parseNum(val('conv-amount'));
    var r = Calc.convert(amount, state.convMode);
    setText('conv-supply', comma(r.supply) + '원');
    setText('conv-vat', comma(r.vat) + '원');
    setText('conv-total', comma(r.total) + '원');
    setText('conv-note', state.convMode === 'total'
      ? '합계 ' + comma(amount) + '원은 공급가액 ' + comma(r.supply) + '원 + 부가세 ' + comma(r.vat) + '원입니다.'
      : '공급가액 ' + comma(amount) + '원의 부가세는 ' + comma(r.vat) + '원, 합계는 ' + comma(r.total) + '원입니다.');
  }

  /* ------------------------------------------------ 2) 일반과세자 */
  function renderGeneral() {
    var Calc = global.VatCalc;
    if (!Calc) return;
    var r = Calc.generalVat({
      sales: parseNum(val('g-sales')),
      purchases: parseNum(val('g-purchases')),
      cardSales: parseNum(val('g-card'))
    });
    setText('g-output', won(r.outputTax));
    setText('g-input', won(r.inputTax));
    setText('g-credit', won(r.cardCredit));
    setText('g-payable', comma(r.payable));
    setText('g-badge', r.refund > 0 ? '환급 예상' : (r.payable === 0 ? '납부 없음' : '납부 예상'));
    setText('g-note', r.refund > 0
      ? '매입세액이 더 커서 ' + won(r.refund) + '을 환급받는 구조입니다. 실제 환급은 신고 내용과 세무서 심사로 확정됩니다.'
      : '매출세액 ' + won(r.outputTax) + ' − 매입세액 ' + won(r.inputTax) + ' − 신용카드 세액공제 ' +
        won(r.cardCredit) + ' = ' + won(r.payable) + '입니다.');
    setText('g-effective', pct(r.sales > 0 ? r.payable / r.sales * 100 : 0, 2));
  }

  /* ------------------------------------------------ 3) 간이과세자 */
  function renderSimple() {
    var Calc = global.VatCalc;
    if (!Calc) return;
    var r = Calc.simpleVat({
      salesTotal: parseNum(val('s-sales')),
      purchasesTotal: parseNum(val('s-purchases')),
      industry: val('s-industry')
    });
    setText('s-output', won(r.outputTax));
    setText('s-deduction', won(r.deduction));
    setText('s-payable', comma(r.payable));
    setText('s-effective', pct(r.effectiveRatePct, 2));
    setText('s-rate', r.addRatePct + '%');
    setText('s-note', '공급대가 ' + comma(r.sales) + '원 × 부가율 ' + r.addRatePct +
      '% × 10% = ' + won(r.outputTax) + ', 매입 공제 ' + won(r.deduction) + '을 빼면 ' +
      won(r.rawBefore) + '입니다.');
    var warn = [];
    if (r.exempt) warn.push('연 공급대가가 ' + shortWon(r.exemptThreshold) + '원 미만이라 납부의무가 면제됩니다(신고는 하지 않아도 됩니다).');
    if (r.overLimit) warn.push('공급대가가 ' + shortWon(r.simpleLimit) + '원 이상이면 다음 해 7월 1일 일반과세자로 전환됩니다.');
    var w = $('s-warn');
    if (w) {
      w.hidden = warn.length === 0;
      w.innerHTML = warn.length ? warn.map(function (t) { return '<li>' + t + '</li>'; }).join('') : '';
    }
  }

  /* ------------------------------------------------ 4) 프리랜서 3.3% */
  function renderFreelancer() {
    var Calc = global.VatCalc;
    if (!Calc) return;
    var r = Calc.freelancer({
      revenue: parseNum(val('f-revenue')),
      expenseRatePct: parseNum(val('f-expense')),
      deductions: parseNum(val('f-deductions')),
      taxCredits: parseNum(val('f-credits'))
    });
    setText('f-expense-amount', won(r.expense));
    setText('f-income', won(r.businessIncome));
    setText('f-base', won(r.taxBase) + ' (한계세율 ' + r.marginalRate + '%)');
    setText('f-computed', won(r.computedTax));
    setText('f-credit', won(r.credits));
    setText('f-decided', won(r.decidedTotal));
    setText('f-paid', won(r.paidTotal));
    setText('f-net-received', won(r.netReceived));
    setText('f-diff', comma(r.refund > 0 ? r.refund : r.extra));
    setText('f-diff-label', r.refund > 0 ? '환급 예상액' : (r.extra > 0 ? '추납 예상액' : '추가 납부 없음'));
    setText('f-note', r.refund > 0
      ? '3.3%로 ' + won(r.paidTotal) + '을 이미 냈고 결정세액은 ' + won(r.decidedTotal) +
        '이라, 5월 종합소득세 신고에서 ' + won(r.refund) + '을 돌려받는 구조입니다.'
      : (r.extra > 0
        ? '3.3%로 낸 ' + won(r.paidTotal) + '보다 결정세액 ' + won(r.decidedTotal) + '이 커서 ' +
          won(r.extra) + '을 더 내야 합니다. 경비율·소득공제를 실제 자료로 다시 확인하세요.'
        : '3.3%로 낸 세금과 결정세액이 비슷해 환급·추납이 거의 없습니다.'));
  }

  /* ------------------------------------------------ 3.3% 표 */
  function render33Table() {
    var Calc = global.VatCalc;
    if (!Calc) return;
    var amounts = [10000000, 20000000, 30000000, 50000000, 100000000];
    setHtml('w33-body', amounts.map(function (a) {
      var r = Calc.withholding33(a);
      return '<tr><td>' + comma(a) + '원</td><td>' + comma(r.incomeTax) + '원</td><td>' +
        comma(r.localTax) + '원</td><td>' + comma(r.total) + '원</td><td class="num-strong">' +
        comma(r.net) + '원</td></tr>';
    }).join(''));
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

  function fillIndustries() {
    var sel = $('s-industry');
    if (!sel) return;
    var list = global.VatCalc.SIMPLE_RATES;
    var html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<option value="' + list[i].key + '">' + list[i].label + ' (' + list[i].rate + '%)</option>';
    }
    sel.innerHTML = html;
    sel.value = 'other';
  }

  function bind() {
    ['conv-amount', 'g-sales', 'g-purchases', 'g-card', 's-sales', 's-purchases',
      'f-revenue', 'f-expense', 'f-deductions', 'f-credits'].forEach(function (id) {
      var e = $(id);
      if (!e) return;
      e.addEventListener('input', renderAll);
      e.addEventListener('change', renderAll);
      e.addEventListener('blur', function () {
        if (id === 'f-expense') return;
        var v = parseNum(e.value);
        if (v) e.value = comma(v);
        renderAll();
      });
    });

    var sel = $('s-industry');
    if (sel) sel.addEventListener('change', renderSimple);

    var seg = document.querySelectorAll('#conv-mode button');
    for (var i = 0; i < seg.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.convMode = btn.getAttribute('data-mode');
          for (var k = 0; k < seg.length; k++) {
            seg[k].setAttribute('aria-pressed', seg[k] === btn ? 'true' : 'false');
          }
          var label = $('conv-label');
          if (label) label.textContent = state.convMode === 'total' ? '합계 금액 (부가세 포함)' : '공급가액 (부가세 제외)';
          renderConvert();
        });
      })(seg[i]);
    }
  }

  function renderAll() {
    renderConvert();
    renderGeneral();
    renderSimple();
    renderFreelancer();
  }

  function init() {
    initAds();
    initAffiliate();
    fillIndustries();
    render33Table();
    bind();
    renderAll();
  }

  global.VatApp = { renderAll: renderAll, state: state };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
