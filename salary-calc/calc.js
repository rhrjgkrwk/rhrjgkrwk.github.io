/* ============================================================
   SalaryCalc — 2026 연봉 실수령액 / 성과급 / 퇴직금 (DOM 비의존)
   4대보험: 국민연금 4.75%, 건강보험 3.595%, 장기요양 = 건강보험료×13.14%,
            고용보험 0.9% (2026년, 근로자 부담분)
   소득세: 2026년 근로소득 간이세액표(taxTable.js) 조회 + 지방소득세 10%
   ============================================================ */
(function (g) {
  'use strict';

  var RATE = {
    pension: 0.0475,
    health: 0.03595,
    careOfHealth: 0.1314,
    employment: 0.009,
    pensionBaseMin: 410000,
    pensionBaseMax: 6590000,
    localTax: 0.10
  };

  /* 기본세율 (2026년, 소득세법 제55조) */
  var BRACKETS = [
    { upTo: 14000000, rate: 0.06, sub: 0 },
    { upTo: 50000000, rate: 0.15, sub: 1260000 },
    { upTo: 88000000, rate: 0.24, sub: 5760000 },
    { upTo: 150000000, rate: 0.35, sub: 15440000 },
    { upTo: 300000000, rate: 0.38, sub: 19940000 },
    { upTo: 500000000, rate: 0.40, sub: 25940000 },
    { upTo: 1000000000, rate: 0.42, sub: 35940000 },
    { upTo: Infinity, rate: 0.45, sub: 65940000 }
  ];

  function calcTax(base) {
    var b = Math.max(0, base);
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i].upTo) return Math.max(0, b * BRACKETS[i].rate - BRACKETS[i].sub);
    }
    return 0;
  }

  function floor10(v) { return Math.floor(v / 10) * 10; }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }

  /* 4대보험 근로자 부담분 (월) */
  function insurances(monthlyTaxable) {
    var base = n(monthlyTaxable);
    var pensionBase = Math.min(RATE.pensionBaseMax, Math.max(RATE.pensionBaseMin, base));
    var pension = floor10(pensionBase * RATE.pension);
    var health = Math.floor(base * RATE.health);
    var care = Math.floor(health * RATE.careOfHealth);
    var employment = Math.floor(base * RATE.employment);
    return {
      pension: pension,
      health: health,
      care: care,
      employment: employment,
      total: pension + health + care + employment
    };
  }

  /* 월 원천징수 소득세 (간이세액표) + 지방소득세 */
  function withholding(monthlyTaxable, family, children) {
    var TT = g.TaxTable2026;
    var t = TT.tax(monthlyTaxable, family) - TT.childDeduction(children);
    if (t < 0) t = 0;
    var local = Math.floor(t * RATE.localTax / 10) * 10;
    return { incomeTax: t, localTax: local, total: t + local };
  }

  /* 연봉 → 월 실수령 상세 */
  function monthly(grossAnnual, opts) {
    var o = opts || {};
    var family = Math.min(11, Math.max(1, Math.round(o.family || 1)));
    var children = Math.max(0, Math.round(o.children || 0));
    var nonTaxable = Math.max(0, n(o.nonTaxable));
    var gross = Math.round(n(grossAnnual) / 12);
    var taxable = Math.max(0, gross - nonTaxable);
    var ins = insurances(taxable);
    var tax = withholding(taxable, family, children);
    var deductions = ins.total + tax.total;
    var net = gross - deductions;
    return {
      grossMonthly: gross,
      nonTaxable: nonTaxable,
      taxableMonthly: taxable,
      insurances: ins,
      incomeTax: tax.incomeTax,
      localTax: tax.localTax,
      deductions: deductions,
      net: net,
      netAnnual: net * 12,
      grossAnnual: gross * 12,
      effectiveRatePct: gross > 0 ? deductions / gross * 100 : 0
    };
  }

  /* 성과급 세후: 지급대상기간 월수로 나눠 월급여에 합산하는 원천징수 방식 근사 */
  function bonus(grossAnnual, bonusAmount, opts) {
    var o = opts || {};
    var spread = Math.max(1, Math.round(o.spreadMonths || 12));
    var family = Math.min(11, Math.max(1, Math.round(o.family || 1)));
    var children = Math.max(0, Math.round(o.children || 0));
    var nonTaxable = Math.max(0, n(o.nonTaxable));
    var gross = Math.round(n(grossAnnual) / 12);
    var taxable = Math.max(0, gross - nonTaxable);
    var amount = Math.max(0, n(bonusAmount));
    var addMonthly = amount / spread;

    var taxBase = withholding(taxable, family, children).incomeTax;
    var taxPlus = withholding(taxable + addMonthly, family, children).incomeTax;
    var incomeTax = Math.max(0, Math.round((taxPlus - taxBase) * spread));
    var localTax = Math.floor(incomeTax * RATE.localTax / 10) * 10;

    var insBase = insurances(taxable);
    var insPlus = insurances(taxable + addMonthly);
    var extraPension = Math.max(0, (insPlus.pension - insBase.pension) * spread);
    var extraHealth = Math.max(0, (insPlus.health - insBase.health) * spread);
    var extraCare = Math.max(0, (insPlus.care - insBase.care) * spread);
    var extraEmp = Math.max(0, (insPlus.employment - insBase.employment) * spread);
    var insTotal = extraPension + extraHealth + extraCare + extraEmp;

    var net = amount - insTotal - incomeTax - localTax;
    return {
      amount: amount,
      pension: extraPension, health: extraHealth, care: extraCare, employment: extraEmp,
      insurances: insTotal,
      incomeTax: incomeTax,
      localTax: localTax,
      deductions: insTotal + incomeTax + localTax,
      net: net,
      effectiveRatePct: amount > 0 ? (insTotal + incomeTax + localTax) / amount * 100 : 0,
      spreadMonths: spread
    };
  }

  /* 퇴직금 (1년 = 30일분 평균임금) */
  function severance(monthlyAvgWage, serviceYears) {
    var years = Math.max(0, n(serviceYears));
    var days = years * 365;
    var amount = n(monthlyAvgWage) * days / 365;
    return { amount: amount, years: years, days: days };
  }

  /* 근속연수 공제 */
  function serviceDeduction(years) {
    var y = Math.max(1, Math.floor(n(years)));
    if (y <= 5) return 1000000 * y;
    if (y <= 10) return 5000000 + 2000000 * (y - 5);
    if (y <= 20) return 15000000 + 2500000 * (y - 10);
    return 40000000 + 3000000 * (y - 20);
  }

  /* 환산급여 공제 (소득세법 제48조) */
  function convertedDeduction(converted) {
    var c = Math.max(0, n(converted));
    if (c <= 8000000) return c;
    if (c <= 70000000) return 8000000 + (c - 8000000) * 0.6;
    if (c <= 100000000) return 45200000 + (c - 70000000) * 0.55;
    if (c <= 300000000) return 61700000 + (c - 100000000) * 0.45;
    return 151700000 + (c - 300000000) * 0.35;
  }

  /* 퇴직소득세 (근속연수 1년 미만은 1년으로 계산) */
  function severanceTax(amount, serviceYears) {
    var years = Math.max(1, Math.floor(n(serviceYears) || 1));
    var pay = Math.max(0, n(amount));
    var serviceDed = serviceDeduction(years);
    var afterService = Math.max(0, pay - serviceDed);
    var converted = afterService / years * 12;
    var convDed = Math.max(0, convertedDeduction(converted));
    var base = Math.max(0, converted - convDed);
    var annual = calcTax(base);
    var tax = annual / 12 * years;
    tax = Math.floor(tax / 10) * 10;
    var local = Math.floor(tax * RATE.localTax / 10) * 10;
    return {
      serviceDeduction: serviceDed,
      converted: converted,
      convertedDeduction: convDed,
      taxBase: base,
      incomeTax: tax,
      localTax: local,
      total: tax + local,
      net: pay - tax - local
    };
  }

  var API = {
    RATE: RATE,
    calcTax: calcTax,
    insurances: insurances,
    withholding: withholding,
    monthly: monthly,
    bonus: bonus,
    severance: severance,
    severanceTax: severanceTax,
    serviceDeduction: serviceDeduction,
    convertedDeduction: convertedDeduction
  };
  g.SalaryCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
