/* 연봉 실수령액 계산기 — UI 배선 (계산은 calc.js + taxTable.js) */
(function () {
  'use strict';
  var S = window.SalaryCalc;
  var T = window.Tools;
  var $ = function (id) { return document.getElementById(id); };

  var el = {
    annual: $('annual'), meal: $('meal'), family: $('family'), children: $('children'),
    bonusAmount: $('bonus-amount'), svYears: $('sv-years'), offer: $('offer'),
    grossMonthView: $('gross-month-view'),
    netMonth: $('net-month'), netSub: $('net-sub'), effRate: $('eff-rate'), dedBody: $('ded-body'),
    salaryTable: $('salary-table-body'),
    bonusGross: $('bonus-gross'), bonusIns: $('bonus-ins'), bonusTax: $('bonus-tax'),
    bonusLocal: $('bonus-local'), bonusNet: $('bonus-net'), bonusRate: $('bonus-rate'),
    svTotal: $('sv-total'), svDed: $('sv-ded'), svTax: $('sv-tax'), svLocal: $('sv-local'), svNet: $('sv-net'),
    raiseDiff: $('raise-diff'), raisePct: $('raise-pct'), raiseNote: $('raise-note')
  };

  function opts() {
    return {
      family: parseInt(el.family.value, 10) || 1,
      children: parseInt(el.children.value, 10) || 0,
      nonTaxable: T.parseNumber(el.meal.value, { max: 2000000 })
    };
  }
  function annualValue() { return T.parseNumber(el.annual.value, { max: 10000000000 }); }

  function render() {
    var annual = annualValue();
    var o = opts();
    var m = S.monthly(annual, o);

    el.grossMonthView.textContent = T.won(m.grossMonthly);
    el.netMonth.textContent = T.comma(m.net);
    el.netSub.textContent = '세전 월급 ' + T.won(m.grossMonthly) + ' · 연 실수령 ' + T.won(m.netAnnual);
    el.effRate.textContent = '공제율 ' + m.effectiveRatePct.toFixed(1) + '%';

    var rows = [
      ['국민연금 (4.75%)', m.insurances.pension],
      ['건강보험 (3.595%)', m.insurances.health],
      ['장기요양 (건보료×13.14%)', m.insurances.care],
      ['고용보험 (0.9%)', m.insurances.employment],
      ['소득세 (간이세액표)', m.incomeTax],
      ['지방소득세 (소득세의 10%)', m.localTax]
    ];
    var html = rows.map(function (r) {
      var pct = m.grossMonthly > 0 ? r[1] / m.grossMonthly * 100 : 0;
      return '<tr><td>' + r[0] + '</td><td>' + T.won(r[1]) + '</td><td>' + pct.toFixed(1) + '%</td></tr>';
    }).join('');
    html += '<tr style="background:#f7fafb"><td><strong>공제 합계</strong></td><td><strong>' +
      T.won(m.deductions) + '</strong></td><td><strong>' + m.effectiveRatePct.toFixed(1) + '%</strong></td></tr>';
    el.dedBody.innerHTML = html;

    /* 성과급 */
    var b = S.bonus(annual, T.parseNumber(el.bonusAmount.value, { max: 10000000000 }), o);
    el.bonusGross.textContent = T.won(b.amount);
    el.bonusIns.textContent = (b.insurances ? '−' : '') + T.won(b.insurances);
    el.bonusTax.textContent = '−' + T.won(b.incomeTax);
    el.bonusLocal.textContent = '−' + T.won(b.localTax);
    el.bonusNet.textContent = T.won(b.net);
    el.bonusRate.textContent = b.effectiveRatePct.toFixed(1) + '%';

    /* 퇴직금 */
    var years = parseFloat(String(el.svYears.value).replace(/[^0-9.]/g, '')) || 0;
    var sv = S.severance(m.grossMonthly, years);
    var svt = S.severanceTax(sv.amount, years);
    el.svTotal.textContent = T.won(sv.amount);
    el.svDed.textContent = '−' + T.won(svt.serviceDeduction);
    el.svTax.textContent = '−' + T.won(svt.incomeTax);
    el.svLocal.textContent = '−' + T.won(svt.localTax);
    el.svNet.textContent = T.won(svt.net);

    /* 연봉 비교 */
    var offer = T.parseNumber(el.offer.value, { max: 10000000000 });
    var mo = S.monthly(offer, o);
    var diff = mo.net - m.net;
    el.raiseDiff.textContent = (diff >= 0 ? '+' : '−') + T.won(Math.abs(diff)) + '/월';
    el.raisePct.textContent = (annual > 0 ? ((offer - annual) / annual * 100) : 0).toFixed(1) + '%';
    el.raiseNote.textContent = '연 실수령 ' + (diff >= 0 ? '+' : '−') + T.won(Math.abs(diff) * 12) + ' · 세전 인상분 ' +
      T.won(offer - annual) + ' 중 ' + (offer - annual > 0 ? ((offer - annual - diff * 12) / (offer - annual) * 100).toFixed(1) : '0') +
      '%가 세금·보험으로 빠집니다.';

    /* 연봉별 표 */
    var list = [30000000, 40000000, 50000000, 60000000, 70000000, 80000000, 100000000];
    el.salaryTable.innerHTML = list.map(function (a) {
      var r = S.monthly(a, o);
      var label = a >= 100000000 ? (a / 100000000) + '억원' : T.comma(a / 10000) + '만원';
      return '<tr><td>' + label + '</td><td>' + T.won(r.grossMonthly) + '</td><td>' +
        T.won(r.insurances.total) + '</td><td>' + T.won(r.incomeTax + r.localTax) + '</td><td><strong>' +
        T.won(r.net) + '</strong></td><td>' + r.effectiveRatePct.toFixed(1) + '%</td></tr>';
    }).join('');
  }

  [el.annual, el.meal, el.bonusAmount, el.offer].forEach(function (input) {
    input.addEventListener('input', render);
    input.addEventListener('blur', function () {
      var v = T.parseNumber(input.value, { max: 10000000000 });
      if (v) input.value = T.comma(v);
      render();
    });
  });
  el.svYears.addEventListener('input', render);
  [el.family, el.children].forEach(function (s) { s.addEventListener('change', render); });

  render();
})();
