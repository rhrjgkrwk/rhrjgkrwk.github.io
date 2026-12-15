/* 전세 vs 월세 계산기 — UI 배선 (계산은 calc.js) */
(function () {
  'use strict';
  var J = window.JeonseCalc;
  var T = window.Tools;
  var $ = function (id) { return document.getElementById(id); };

  var el = {
    jDeposit: $('j-deposit'), jLoan: $('j-loan'), jRate: $('j-rate'), jRepay: $('j-repay'),
    jYears: $('j-years'), jMaint: $('j-maint'), jOwnView: $('j-own-view'),
    rDeposit: $('r-deposit'), rRent: $('r-rent'), rMaint: $('r-maint'),
    ownReturn: $('own-return'), gross: $('gross'), marginal: $('marginal'),
    verdict: $('verdict'), verdictSub: $('verdict-sub'), verdictNote: $('verdict-note'),
    jTotal: $('j-total'), jInt: $('j-int'), jOpp: $('j-opp'), jMaintView: $('j-maint-view'), jTax: $('j-tax'),
    jIntBar: $('j-int-bar'), jOppBar: $('j-opp-bar'), jMaintBar: $('j-maint-bar'), jTaxBar: $('j-tax-bar'),
    rTotal: $('r-total'), rRentView: $('r-rent-view'), rOpp: $('r-opp'), rMaintView: $('r-maint-view'), rTax: $('r-tax'),
    rRentBar: $('r-rent-bar'), rOppBar: $('r-opp-bar'), rMaintBar: $('r-maint-bar'), rTaxBar: $('r-tax-bar'),
    compareBody: $('compare-body'),
    beBody: $('be-body'), beNote: $('be-note'),
    dsrExisting: $('dsr-existing'), dsrStress: $('dsr-stress'),
    dsrRatio: $('dsr-ratio'), dsrStressRatio: $('dsr-stress-ratio'),
    dsrBar: $('dsr-bar'), dsrStressBar: $('dsr-stress-bar'),
    dsrTotal: $('dsr-total'), dsrRoom: $('dsr-room'), dsrGrade: $('dsr-grade'),
    convRate: $('conv-rate'), convSub: $('conv-sub'), convLoan: $('conv-loan'),
    convGap: $('conv-gap'), convExtra: $('conv-extra')
  };

  function val(input, opts) { return T.parseNumber(input.value, opts || { max: 2000000000 }); }

  function readInputs() {
    return {
      jDeposit: val(el.jDeposit), jLoan: val(el.jLoan),
      jRate: parseFloat(String(el.jRate.value).replace(/[^0-9.]/g, '')) || 0,
      jRepay: el.jRepay.value,
      jYears: parseFloat(String(el.jYears.value).replace(/[^0-9.]/g, '')) || 0,
      jMaint: val(el.jMaint),
      rDeposit: val(el.rDeposit), rRent: val(el.rRent), rMaint: val(el.rMaint),
      ownReturn: parseFloat(String(el.ownReturn.value).replace(/[^0-9.]/g, '')) || 0,
      gross: val(el.gross),
      marginal: parseFloat(el.marginal.value) || 15
    };
  }

  function setBar(bar, value, max) {
    var w = max > 0 ? Math.max(0, Math.min(100, Math.abs(value) / max * 100)) : 0;
    bar.style.width = w.toFixed(1) + '%';
  }

  function render() {
    var s = readInputs();
    s.jLoan = Math.min(s.jLoan, s.jDeposit);
    el.jOwnView.textContent = T.comma(Math.max(0, s.jDeposit - s.jLoan)) + '원';

    var jc = J.jeonseCost({
      deposit: s.jDeposit, loan: s.jLoan, ratePct: s.jRate, years: s.jYears,
      repayType: s.jRepay, maintenance: s.jMaint, ownReturnPct: s.ownReturn,
      marginalRatePct: s.marginal
    });
    var rc = J.rentCost({
      deposit: s.rDeposit, rent: s.rRent, ownReturnPct: s.ownReturn,
      maintenance: s.rMaint, annualGross: s.gross
    });

    /* --- 대표 숫자 */
    var diff = jc.totalMonthly - rc.totalMonthly;
    var absDiff = Math.abs(diff);
    if (absDiff < 1000) {
      el.verdict.textContent = '두 조건이 거의 같습니다';
      el.verdict.nextElementSibling.textContent = '';
    } else {
      el.verdict.textContent = (diff > 0 ? '월세가 ' : '전세가 ') + T.comma(Math.round(absDiff / 100) * 100) + '원 유리';
      el.verdict.nextElementSibling.textContent = '';
    }
    var convRate = J.conversionRate(s.jDeposit, s.rDeposit, s.rRent);
    el.verdictSub.textContent = '연 기준 ' + T.comma(Math.round(absDiff * 12)) + '원 차이 · 전환율 ' +
      (isFinite(convRate) ? convRate.toFixed(2) : '–') + '%';

    el.jTotal.textContent = T.won(jc.totalMonthly);
    el.rTotal.textContent = T.won(rc.totalMonthly);
    el.jInt.textContent = T.won(jc.interestMonthly);
    el.jOpp.textContent = T.won(jc.oppMonthly);
    el.jMaintView.textContent = T.won(jc.maintenance);
    el.jTax.textContent = '−' + T.won(jc.taxSavingMonthly);
    el.rRentView.textContent = T.won(rc.rent);
    el.rOpp.textContent = T.won(rc.oppMonthly);
    el.rMaintView.textContent = T.won(rc.maintenance);
    el.rTax.textContent = '−' + T.won(rc.taxSavingMonthly);

    var max = Math.max(jc.interestMonthly, jc.oppMonthly, jc.maintenance, rc.rent, rc.oppMonthly, rc.maintenance, 1);
    setBar(el.jIntBar, jc.interestMonthly, max);
    setBar(el.jOppBar, jc.oppMonthly, max);
    setBar(el.jMaintBar, jc.maintenance, max);
    setBar(el.jTaxBar, jc.taxSavingMonthly, max);
    setBar(el.rRentBar, rc.rent, max);
    setBar(el.rOppBar, rc.oppMonthly, max);
    setBar(el.rMaintBar, rc.maintenance, max);
    setBar(el.rTaxBar, rc.taxSavingMonthly, max);

    /* --- 비교표 */
    function row(label, a, b, cls) {
      var d = a - b;
      var dtxt = Math.abs(d) < 1 ? '–' : (d > 0 ? '전세 +' : '월세 +') + T.comma(Math.round(Math.abs(d)));
      return '<tr class="' + (cls || '') + '"><td>' + label + '</td><td>' + T.comma(Math.round(a)) + '원</td><td>' +
        T.comma(Math.round(b)) + '원</td><td>' + dtxt + '원</td></tr>';
    }
    var rows = [
      row('대출이자 (월)', jc.interestMonthly, 0),
      row('보증금 기회비용 (월)', jc.oppMonthly, rc.oppMonthly),
      row('월세 (월)', 0, rc.rent),
      row('관리비 (월)', jc.maintenance, rc.maintenance),
      row('세제 혜택 (월, 절감)', -jc.taxSavingMonthly, -rc.taxSavingMonthly),
      '<tr style="background:#f7fafb"><td><strong>실월부담</strong></td><td><strong>' + T.won(jc.totalMonthly) +
        '</strong></td><td><strong>' + T.won(rc.totalMonthly) + '</strong></td><td><strong>' +
        (diff > 0 ? '월세 ' + T.comma(Math.round(diff)) + '원↓' : '전세 ' + T.comma(Math.round(-diff)) + '원↓') + '</strong></td></tr>',
      row('실연부담 (연)', jc.totalYear, rc.totalYear),
      row('초기 현금 필요 (보증금−대출)', jc.own, rc.deposit),
      '<tr><td>세제 혜택 방식</td><td>소득공제 ' + T.comma(jc.deductionBase) + '원 × ' + s.marginal + '%</td>' +
        '<td>세액공제 ' + rc.creditRatePct + '%</td><td>–</td></tr>'
    ];
    el.compareBody.innerHTML = rows.join('');

    /* --- 손익분기 */
    var deposits = [0, 10000000, 30000000, 50000000, 100000000];
    var beRows = deposits.map(function (d) {
      var be = J.breakEvenRent(jc.totalMonthly, d, s.ownReturn, rc.maintenance, s.gross);
      var cr = J.conversionRate(s.jDeposit, d, be);
      var favorable = be > s.rRent;
      return '<tr><td>' + (d === 0 ? '없음 (0원)' : T.comma(d) + '원') + '</td><td><strong>' +
        T.comma(Math.round(be / 1000) * 1000) + '원</strong></td><td>' + (isFinite(cr) ? cr.toFixed(2) + '%' : '–') +
        '</td><td><span class="badge badge--' + (favorable ? 'good' : 'warn') + '">' +
        (favorable ? '내 조건(월 ' + T.comma(s.rRent) + '원)은 월세 유리' : '내 조건은 전세 유리') + '</span></td></tr>';
    });
    el.beBody.innerHTML = beRows.join('');
    el.beNote.textContent = '관리비 ' + T.comma(rc.maintenance) + '원 동일 가정 · 월세 세액공제율 ' +
      (rc.creditRatePct || 0) + '% 적용 · 전세대출 소득공제는 한계세율 ' + s.marginal + '% 기준입니다.';

    /* --- DSR */
    var stress = parseFloat(String(el.dsrStress.value).replace(/[^0-9.]/g, '')) || 0;
    var newAnnual = 12 * (s.jRepay === 'interest' ? J.monthlyInterest(s.jLoan, s.jRate) :
      J.annuityPayment(s.jLoan, s.jRate, Math.max(1, s.jYears) * 12));
    var newAnnualStress = 12 * (s.jRepay === 'interest' ? J.monthlyInterest(s.jLoan, s.jRate + stress) :
      J.annuityPayment(s.jLoan, s.jRate + stress, Math.max(1, s.jYears) * 12));
    var existing = val(el.dsrExisting);
    var d1 = J.dsr(s.gross, existing, newAnnual);
    var d2 = J.dsr(s.gross, existing, newAnnualStress);
    el.dsrRatio.textContent = isFinite(d1.ratio) ? d1.ratio.toFixed(1) + '%' : '–';
    el.dsrStressRatio.textContent = isFinite(d2.ratio) ? d2.ratio.toFixed(1) + '%' : '–';
    el.dsrBar.style.width = Math.min(100, d1.ratio || 0).toFixed(1) + '%';
    el.dsrStressBar.style.width = Math.min(100, d2.ratio || 0).toFixed(1) + '%';
    el.dsrBar.style.background = d1.ratio > 50 ? '#c0392b' : (d1.ratio > 40 ? '#b7791f' : '');
    el.dsrTotal.textContent = T.won(d1.totalAnnual);
    el.dsrRoom.textContent = T.won(Math.max(0, d1.residual)) + ' 여유';
    var grade = J.dsrGrade(d1.ratio);
    el.dsrGrade.innerHTML = '<span class="badge badge--' + grade.cls + '">' + grade.label + '</span>';

    /* --- 전환율 */
    el.convRate.textContent = isFinite(convRate) ? convRate.toFixed(2) : '–';
    el.convSub.textContent = '(월세 ' + T.comma(s.rRent) + '원 × 12) ÷ (전세 ' + T.wonShort(s.jDeposit) +
      ' − 보증금 ' + T.wonShort(s.rDeposit) + ')';
    el.convLoan.textContent = s.jRate + '%';
    var gap = convRate - s.jRate;
    el.convGap.textContent = (gap > 0 ? '+' : (gap < 0 ? '−' : '')) + (isFinite(gap) ? Math.abs(gap).toFixed(2) : '–') + '%p';
    var extra = J.rentFromDeposit(s.rRent, 10000000, isFinite(convRate) ? convRate : 0);
    el.convExtra.textContent = T.won(Math.max(0, Math.round(extra / 1000) * 1000));
  }

  /* ---------------------------------------------------- 이벤트 */
  var moneyInputs = [el.jDeposit, el.jLoan, el.jMaint, el.rDeposit, el.rRent, el.rMaint, el.gross, el.dsrExisting];
  moneyInputs.forEach(function (input) {
    input.addEventListener('input', render);
    input.addEventListener('blur', function () {
      var v = T.parseNumber(input.value, { max: 3000000000 });
      if (v) input.value = T.comma(v);
      render();
    });
  });
  [el.jRate, el.jYears, el.ownReturn, el.dsrStress].forEach(function (input) {
    input.addEventListener('input', render);
  });
  [el.jRepay, el.marginal].forEach(function (input) {
    input.addEventListener('change', render);
  });

  render();
})();
