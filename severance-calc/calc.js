/* ============================================================
   severance-calc — 퇴직금·퇴직소득세·실업급여(구직급여) 계산 엔진
   - 퇴직금: 평균임금 × 30 × 재직일수/365 (근로기준법 제34조)
   - 퇴직소득세: 근속연수공제 → 환산급여 → 환산급여공제 → 기본세율 ÷12×근속연수
   - 구직급여: 1일 평균임금 60%, 2026년 상한 68,100원 / 하한 66,048원
     (고용노동부 2026.1.1 시행 — 기초일액 상한 113,500원 × 60%, 최저임금 10,320원 × 80% × 8시간)
   ============================================================ */
(function (g) {
  'use strict';

  var DAY = 86400000;

  var BENEFIT_2026 = {
    year: 2026,
    upperDaily: 68100,      // 1일 구직급여 상한
    lowerDaily: 66048,      // 최저임금 10,320원 × 80% × 8시간
    baseUpperDaily: 113500, // 급여기초임금일액 상한
    minHourly: 10320,
    minInsuredDays: 180,    // 이직 전 18개월간 피보험단위기간 180일 이상
    localTaxRate: 0.1
  };

  var BRACKETS = [
    [14000000, 6, 0],
    [50000000, 15, 1260000],
    [88000000, 24, 5760000],
    [150000000, 35, 15440000],
    [300000000, 38, 19940000],
    [500000000, 40, 25940000],
    [1000000000, 42, 35940000],
    [Infinity, 45, 65940000]
  ];

  function num(v) {
    var x = Number(v);
    return isFinite(x) ? x : 0;
  }

  function basicTax(base) {
    var b = Math.max(0, num(base));
    if (b === 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i][0]) return Math.max(0, Math.round(b * BRACKETS[i][1] / 100 - BRACKETS[i][2]));
    }
    return 0;
  }

  function parseDate(s) {
    if (!s || typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  /* 재직일수 (입사일·퇴사일 포함) */
  function serveDays(joinDate, leaveDate) {
    var a = parseDate(joinDate), b = parseDate(leaveDate);
    if (!a || !b) return 0;
    var d = Math.round((b - a) / DAY) + 1;
    return d > 0 ? d : 0;
  }

  function tenure(days) {
    var d = Math.max(0, Math.round(num(days)));
    var yearsFloat = d / 365;
    return {
      days: d,
      years: Math.max(d > 0 ? 1 : 0, Math.floor(yearsFloat)),
      yearsFloat: Math.round(yearsFloat * 10000) / 10000
    };
  }

  /* 평균임금: (3개월 임금총액 + 상여금×3/12 + 연차수당×3/12) ÷ 3개월 총일수 */
  function avgDailyWage(opts) {
    var o = opts || {};
    var total = Math.max(0, num(o.monthsWage));
    var bonus = Math.max(0, num(o.bonus));
    var annual = Math.max(0, num(o.annualLeave));
    var days = Math.max(1, Math.round(num(o.periodDays) || 91));
    return (total + bonus * 3 / 12 + annual * 3 / 12) / days;
  }

  function severancePay(dailyWage, days) {
    var w = Math.max(0, num(dailyWage));
    var d = Math.max(0, num(days));
    if (d < 365) return 0;
    return Math.round(w * 30 * d / 365);
  }

  /* 근속연수 공제 (소득세법 제48조) */
  function tenureDeduction(years) {
    var y = Math.max(0, num(years));
    if (y <= 0) return 0;
    if (y <= 5) return y * 1000000;
    if (y <= 10) return 5000000 + (y - 5) * 2000000;
    if (y <= 20) return 15000000 + (y - 10) * 2500000;
    return 40000000 + (y - 20) * 3000000;
  }

  function convertedSalary(severance, deduction, years) {
    var s = Math.max(0, num(severance));
    var d = Math.max(0, num(deduction));
    var y = Math.max(1, num(years));
    return Math.max(0, Math.round((s - d) * 12 / y));
  }

  function convertedDeduction(converted) {
    var c = Math.max(0, num(converted));
    if (c <= 8000000) return c;
    if (c <= 70000000) return Math.round(8000000 + (c - 8000000) * 0.6);
    if (c <= 100000000) return Math.round(45200000 + (c - 70000000) * 0.55);
    if (c <= 300000000) return Math.round(61700000 + (c - 100000000) * 0.45);
    return Math.round(151700000 + (c - 300000000) * 0.35);
  }

  function retireTax(opts) {
    var o = opts || {};
    var severance = Math.max(0, num(o.severance));
    var years = Math.max(0, num(o.years));
    var tDed = tenureDeduction(years);
    var converted = convertedSalary(severance, tDed, years);
    var cDed = convertedDeduction(converted);
    var base = Math.max(0, converted - cDed);
    var annualTax = basicTax(base);
    var incomeTax = Math.round(annualTax / 12 * Math.max(1, years));
    var localTax = Math.round(incomeTax * BENEFIT_2026.localTaxRate);
    return {
      tenureDeduction: tDed,
      convertedSalary: converted,
      convertedDeduction: cDed,
      taxBase: base,
      annualTax: annualTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: incomeTax + localTax,
      effectiveRate: severance > 0 ? Math.round((incomeTax + localTax) / severance * 10000) / 100 : 0
    };
  }

  /* 1일 구직급여 = 평균임금의 60%, 상·하한 적용 */
  function dailyBenefit(avgDaily, opts) {
    var o = opts || {};
    var upper = o.upper == null ? BENEFIT_2026.upperDaily : num(o.upper);
    var lower = o.lower == null ? BENEFIT_2026.lowerDaily : num(o.lower);
    var raw = num(avgDaily) * 0.6;
    var clamped = Math.min(upper, Math.max(lower, raw));
    var reason = '60% 적용';
    if (raw > upper) reason = '상한액 적용';
    else if (raw < lower) reason = '하한액 적용';
    return { daily: Math.round(clamped), raw: Math.round(raw), reason: reason, upper: upper, lower: lower };
  }

  /* 소정급여일수 — 고용보험법 별표1 (2019.10.1 이후 이직자) */
  function benefitDays(age, insuredYears, disabled) {
    var a = Math.max(0, num(age));
    var y = Math.max(0, num(insuredYears));
    var older = a >= 50 || !!disabled;
    var idx = y < 1 ? 0 : y < 3 ? 1 : y < 5 ? 2 : y < 10 ? 3 : 4;
    var standard = [120, 150, 180, 210, 240];
    var senior = [120, 180, 210, 240, 270];
    return (older ? senior : standard)[idx];
  }

  function insuranceYears(insuredDays) {
    return Math.round(num(insuredDays) / 365 * 100) / 100;
  }

  /**
   * 전체 계산
   * input: { joinDate, leaveDate, monthsWage, bonus, annualLeave, periodDays,
   *          age, insuredDays, disabled, upper, lower }
   */
  function calculate(input) {
    var i = input || {};
    var days = serveDays(i.joinDate, i.leaveDate);
    var t = tenure(days);
    var daily = avgDailyWage({
      monthsWage: i.monthsWage,
      bonus: i.bonus,
      annualLeave: i.annualLeave,
      periodDays: i.periodDays
    });
    var pay = severancePay(daily, days);
    var tax = retireTax({ severance: pay, years: t.years });
    var ben = dailyBenefit(daily, { upper: i.upper, lower: i.lower });
    var years = insuranceYears(i.insuredDays);
    var bDays = benefitDays(i.age, years, i.disabled);
    var eligible = num(i.insuredDays) >= BENEFIT_2026.minInsuredDays && days > 0;
    var total = eligible ? ben.daily * bDays : 0;
    var netSeverance = pay - tax.totalTax;
    return {
      serveDays: days,
      tenureYears: t.years,
      tenureYearsFloat: t.yearsFloat,
      avgDailyWage: Math.round(daily),
      severance: pay,
      retireTax: tax,
      netSeverance: netSeverance,
      dailyBenefit: ben.daily,
      dailyBenefitRaw: ben.raw,
      benefitReason: ben.reason,
      benefitDays: bDays,
      benefitWeeks: Math.round(bDays / 7 * 10) / 10,
      insuredYears: years,
      eligible: eligible,
      unemploymentTotal: total,
      monthlyAverageBenefit: Math.round(total / Math.max(1, bDays) * 30),
      totalPackage: netSeverance + total
    };
  }

  var API = {
    BENEFIT_2026: BENEFIT_2026,
    basicTax: basicTax,
    parseDate: parseDate,
    serveDays: serveDays,
    tenure: tenure,
    avgDailyWage: avgDailyWage,
    severancePay: severancePay,
    tenureDeduction: tenureDeduction,
    convertedSalary: convertedSalary,
    convertedDeduction: convertedDeduction,
    retireTax: retireTax,
    dailyBenefit: dailyBenefit,
    benefitDays: benefitDays,
    insuranceYears: insuranceYears,
    calculate: calculate
  };

  g.SeveranceCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
