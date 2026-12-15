/* ============================================================
   JeonseCalc — 전세 vs 월세 실월부담 / 손익분기 / DSR (DOM 비의존)
   2026년 기준: 전세대출 소득공제 40%·연 400만원 한도,
   월세 세액공제 15%(총급여 8,000만 이하)·17%(5,500만 이하)·연 1,000만원 한도,
   지방소득세 10% 포함 절감액으로 환산.
   ============================================================ */
(function (g) {
  'use strict';

  var RATE = {
    jeonseDeductionRate: 0.40,     // 주택임차차입금 원리금 상환액 소득공제율
    jeonseDeductionCap: 4000000,   // 연 400만원 (청약저축 공제와 합산 한도)
    rentCreditLimit: 10000000,     // 월세액 연 1,000만원 한도
    localTaxRate: 0.10             // 지방소득세 = 소득세의 10%
  };

  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }

  /* 월세 세액공제율: 총급여 기준 (2026년 귀속) */
  function rentCreditRate(annualGross) {
    var gross = n(annualGross);
    if (gross > 0 && gross <= 55000000) return 0.17;
    if (gross > 0 && gross <= 80000000) return 0.15;
    return 0;
  }

  /* 한계세율(소득세 + 지방소득세) */
  function marginalWithLocal(marginalRatePct) {
    var r = n(marginalRatePct) / 100;
    return r * (1 + RATE.localTaxRate);
  }

  /* 대출 월 이자 (1년차 기준) */
  function monthlyInterest(principal, annualRatePct) {
    return n(principal) * n(annualRatePct) / 100 / 12;
  }

  /* 원리금균등 월 상환액 */
  function annuityPayment(principal, annualRatePct, months) {
    var P = n(principal), i = n(annualRatePct) / 100 / 12, m = Math.round(n(months));
    if (P <= 0 || m <= 0) return 0;
    if (i === 0) return P / m;
    return P * i / (1 - Math.pow(1 + i, -m));
  }

  /* 1년차 이자 합계와 원금 상환액 (상환방식별) */
  function firstYearLoan(principal, annualRatePct, years, type) {
    var P = n(principal), rate = n(annualRatePct) / 100, yrs = Math.max(1, n(years) || 1);
    var months = Math.round(yrs * 12);
    var i = rate / 12;
    var interest = 0, principalPaid = 0, payment = 0;
    if (P <= 0) return { interest: 0, principalPaid: 0, payment: 0, months: months };
    if (type === 'equal') {
      payment = annuityPayment(P, annualRatePct, months);
      var bal = P;
      for (var k = 0; k < Math.min(12, months); k++) {
        var it = bal * i;
        var pr = Math.min(bal, payment - it);
        interest += it; principalPaid += pr; bal -= pr;
      }
    } else if (type === 'principal') {
      var pp = P / months;
      var bal2 = P;
      for (var j = 0; j < Math.min(12, months); j++) {
        interest += bal2 * i;
        principalPaid += Math.min(bal2, pp);
        bal2 -= pp;
      }
      payment = pp + P * i;
    } else { // interest: 만기일시
      interest = P * rate;
      principalPaid = 0;
      payment = P * i;
    }
    return { interest: interest, principalPaid: principalPaid, payment: payment, months: months };
  }

  /* 전세 실월부담 */
  function jeonseCost(o) {
    var opt = o || {};
    var deposit = n(opt.deposit);
    var loan = Math.min(n(opt.loan), deposit);
    var own = Math.max(0, deposit - loan);
    var ly = firstYearLoan(loan, opt.ratePct, opt.years, opt.repayType || 'interest');
    var interestMonthly = ly.interest / 12;
    var oppMonthly = own * n(opt.ownReturnPct) / 100 / 12;
    var maintenance = n(opt.maintenance);
    var repayBase = ly.interest + ly.principalPaid;
    var deductionAmount = Math.min(repayBase * RATE.jeonseDeductionRate, RATE.jeonseDeductionCap);
    var taxSavingYear = deductionAmount * marginalWithLocal(opt.marginalRatePct || 15);
    var totalMonthly = interestMonthly + oppMonthly + maintenance - taxSavingYear / 12;
    return {
      deposit: deposit, loan: loan, own: own,
      interestMonthly: interestMonthly,
      oppMonthly: oppMonthly,
      maintenance: maintenance,
      taxSavingMonthly: taxSavingYear / 12,
      taxSavingYear: taxSavingYear,
      deductionBase: deductionAmount,
      repayBase: repayBase,
      totalMonthly: totalMonthly,
      totalYear: totalMonthly * 12,
      monthlyPayment: ly.payment
    };
  }

  /* 월세 실월부담 */
  function rentCost(o) {
    var opt = o || {};
    var deposit = n(opt.deposit);
    var rent = n(opt.rent);
    var oppMonthly = deposit * n(opt.ownReturnPct) / 100 / 12;
    var maintenance = n(opt.maintenance);
    var rateCredit = rentCreditRate(opt.annualGross);
    var yearRent = Math.min(rent * 12, RATE.rentCreditLimit);
    var creditYear = yearRent * rateCredit;
    var savingYear = creditYear * (1 + RATE.localTaxRate);
    var totalMonthly = rent + oppMonthly + maintenance - savingYear / 12;
    return {
      deposit: deposit, rent: rent,
      oppMonthly: oppMonthly,
      maintenance: maintenance,
      creditRatePct: rateCredit * 100,
      taxSavingMonthly: savingYear / 12,
      taxSavingYear: savingYear,
      totalMonthly: totalMonthly,
      totalYear: totalMonthly * 12
    };
  }

  /* 손익분기 월세: 전세 실월부담과 같아지는 월세 (이분법) */
  function breakEvenRent(jeonseMonthly, rentDeposit, ownReturnPct, maintenance, annualGross) {
    var target = n(jeonseMonthly);
    var lo = 0, hi = 8000000;
    var f = function (r) {
      return rentCost({
        deposit: rentDeposit, rent: r, ownReturnPct: ownReturnPct,
        maintenance: maintenance, annualGross: annualGross
      }).totalMonthly;
    };
    if (f(0) > target) return 0;
    if (f(hi) < target) return hi;
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      if (f(mid) < target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* 전월세 전환율: (월세×12) ÷ (전세보증금 − 월세보증금) × 100 */
  function conversionRate(jeonseDeposit, rentDeposit, monthlyRent) {
    var diff = n(jeonseDeposit) - n(rentDeposit);
    if (diff <= 0) return NaN;
    return n(monthlyRent) * 12 / diff * 100;
  }

  /* 전환율로 보증금을 올릴 때 월세 감소액 */
  function rentFromDeposit(baseMonthlyRent, extraDeposit, ratePct) {
    return n(baseMonthlyRent) - n(extraDeposit) * n(ratePct) / 100 / 12;
  }

  /* DSR */
  function dsr(annualIncome, existingAnnualDebt, newAnnualDebt) {
    var income = n(annualIncome);
    var total = n(existingAnnualDebt) + n(newAnnualDebt);
    return {
      totalAnnual: total,
      ratio: income > 0 ? total / income * 100 : NaN,
      residual: income - total,
      monthly: total / 12
    };
  }

  function dsrGrade(ratioPct) {
    var r = n(ratioPct);
    if (!isFinite(r) || r <= 0) return { label: '계산 불가', cls: 'muted' };
    if (r <= 30) return { label: '여유', cls: 'good' };
    if (r <= 40) return { label: '은행권 한도 이내', cls: 'good' };
    if (r <= 50) return { label: '2금융권 한도', cls: 'warn' };
    return { label: '한도 초과', cls: 'bad' };
  }

  var API = {
    RATE: RATE,
    rentCreditRate: rentCreditRate,
    marginalWithLocal: marginalWithLocal,
    monthlyInterest: monthlyInterest,
    annuityPayment: annuityPayment,
    firstYearLoan: firstYearLoan,
    jeonseCost: jeonseCost,
    rentCost: rentCost,
    breakEvenRent: breakEvenRent,
    conversionRate: conversionRate,
    rentFromDeposit: rentFromDeposit,
    dsr: dsr,
    dsrGrade: dsrGrade
  };
  g.JeonseCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
