/* ============================================================
   retirement-calc/calc.js — 퇴직금·퇴직연금 세금 계산 엔진 (DOM 없음, 순수 함수)
   · 법정퇴직금(1일 평균임금×30×재직일수/365)
   · 근속연수 공제 → 환산급여 → 환산급여 공제 → 기본세율(6~45%) → 근속연수 환산
   · 지방소득세 10%
   · 수령방식(일시금 / 연금 10년차 이내 70% / 11년차 이후 60%) 비교
   기준: 소득세법 §48(퇴직소득공제)·§55(기본세율), 소득세법 시행령 §40의2(연금수령), 2026년 적용
   ============================================================ */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function round(n) { return Math.round(num(n)); }

  /* 종합소득 기본세율(2023 개정, 8단계) — 과세표준 구간별 누진공제 */
  var BASIC_BRACKETS = [
    { limit: 14000000, rate: 0.06, ded: 0 },
    { limit: 50000000, rate: 0.15, ded: 1260000 },
    { limit: 88000000, rate: 0.24, ded: 5760000 },
    { limit: 150000000, rate: 0.35, ded: 15440000 },
    { limit: 300000000, rate: 0.38, ded: 19940000 },
    { limit: 500000000, rate: 0.40, ded: 25940000 },
    { limit: 1000000000, rate: 0.42, ded: 35940000 },
    { limit: Infinity, rate: 0.45, ded: 65940000 }
  ];

  /** 기본세율 산출세액 (누진공제 방식) */
  function basicTax(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BASIC_BRACKETS.length; i++) {
      var br = BASIC_BRACKETS[i];
      if (b <= br.limit) return Math.max(0, round(b * br.rate - br.ded));
    }
    return 0;
  }

  /** 적용 한계세율(%) — 표·민감도 표시용 */
  function marginalRate(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BASIC_BRACKETS.length; i++) {
      if (b <= BASIC_BRACKETS[i].limit) return BASIC_BRACKETS[i].rate * 100;
    }
    return 45;
  }

  /** 'YYYY-MM-DD' → Date (UTC 자정). 형식이 틀리면 null */
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s).trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    return t;
  }

  /** 재직일수 = 퇴사일 − 입사일 + 1 (입·퇴사일 모두 재직일수에 포함) */
  function serveDays(startStr, endStr) {
    var a = parseDate(startStr), b = parseDate(endStr);
    if (a === null || b === null) return 0;
    var diff = Math.round((b - a) / 86400000) + 1;
    return diff > 0 ? diff : 0;
  }

  /** 근속연수(1년 미만 버림) — 세법상 공제·환산에 쓰는 값은 최소 1년 */
  function tenure(days) {
    var d = Math.max(0, Math.floor(num(days)));
    return { days: d, years: Math.max(1, Math.floor(d / 365)), yearsFloat: d / 365 };
  }

  /** 1일 평균임금 = 3개월 임금총액 ÷ 3개월 달력일수 */
  function avgDailyWage(monthlyWage, monthDays) {
    var md = num(monthDays) > 0 ? num(monthDays) : 91;
    return Math.max(0, num(monthlyWage)) * 3 / md;
  }

  /** 법정퇴직금 = 1일 평균임금 × 30일 × 재직일수 ÷ 365 */
  function severancePay(dailyWage, days) {
    var d = Math.max(0, Math.floor(num(days)));
    return Math.max(0, round(Math.max(0, num(dailyWage)) * 30 * d / 365));
  }

  /** 근속연수 공제 (소득세법 §48①) */
  function tenureDeduction(years) {
    var y = Math.max(0, num(years));
    if (y <= 5) return 1000000 * y;
    if (y <= 10) return 5000000 + 2000000 * (y - 5);
    if (y <= 20) return 15000000 + 2500000 * (y - 10);
    return 40000000 + 3000000 * (y - 20);
  }

  /** 환산급여 = (퇴직소득 − 근속연수 공제) ÷ 근속연수 × 12 */
  function convertedSalary(severance, ded, years) {
    var y = Math.max(1, num(years));
    var base = Math.max(0, num(severance) - num(ded));
    return base / y * 12;
  }

  /** 환산급여 공제 (소득세법 §48②) */
  function convertedDeduction(converted) {
    var c = Math.max(0, num(converted));
    if (c <= 8000000) return c;
    if (c <= 70000000) return 8000000 + (c - 8000000) * 0.6;
    if (c <= 100000000) return 45200000 + (c - 70000000) * 0.55;
    if (c <= 300000000) return 61700000 + (c - 100000000) * 0.45;
    return 151700000 + (c - 300000000) * 0.35;
  }

  /**
   * 퇴직소득세 전체 계산
   * @param {{severance:number, years:number}} o  years = 근속연수(정수)
   * @returns {{tenureDeduction,convertedSalary,convertedDeduction,taxBase,annualTax,tax,localTax,total,net,effectiveRate}}
   */
  function retireTax(o) {
    o = o || {};
    var sev = Math.max(0, round(o.severance));
    var years = Math.max(1, Math.floor(num(o.years)));
    var tDed = tenureDeduction(years);
    var conv = convertedSalary(sev, tDed, years);
    var cDed = convertedDeduction(conv);
    var taxBase = Math.max(0, conv - cDed);
    var annualTax = basicTax(taxBase);
    var tax = Math.max(0, round(annualTax / 12 * years));
    var localTax = Math.max(0, round(tax * 0.1));
    var total = tax + localTax;
    return {
      severance: sev,
      years: years,
      tenureDeduction: tDed,
      convertedSalary: round(conv),
      convertedDeduction: round(cDed),
      taxBase: round(taxBase),
      marginalRate: marginalRate(taxBase),
      annualTax: annualTax,
      tax: tax,
      localTax: localTax,
      total: total,
      net: sev - total,
      effectiveRate: sev > 0 ? total / sev * 100 : 0
    };
  }

  /* 연금수령 시 퇴직소득세 감면 비율 (소득세법 §63①) */
  var PENSION_RATE = { lump: 1, p1_10: 0.7, p11: 0.6 };

  /**
   * 수령방식 3종 비교
   * years: 연금 분할 연수(연금수령 기간)
   */
  function receivePlans(o) {
    var years = Math.max(1, num(o.years));
    var r = retireTax({ severance: o.severance, years: years });
    var yearly = years > 0 ? r.severance / years : r.severance;
    var plans = [
      { key: 'lump', label: '일시금', factor: PENSION_RATE.lump, span: '퇴직 시 전액' },
      { key: 'p1_10', label: '연금 1~10년차', factor: PENSION_RATE.p1_10, span: '연금수령 10년차까지' },
      { key: 'p11', label: '연금 11년차 이후', factor: PENSION_RATE.p11, span: '연금수령 11년차부터' }
    ];
    return plans.map(function (p) {
      var tax = round(r.total * p.factor);
      return {
        key: p.key,
        label: p.label,
        span: p.span,
        ratePct: p.factor * 100,
        tax: tax,
        net: r.severance - tax,
        saved: r.total - tax,
        yearlyNet: Math.round((r.severance - tax) / years)
      };
    });
  }

  /** 연금수령한도 = 연금계좌 평가액 ÷ (11 − 연금수령연차) × 120% */
  function withdrawalLimit(balance, yearIndex) {
    var y = Math.min(10, Math.max(1, Math.floor(num(yearIndex))));
    return Math.max(0, num(balance)) / (11 - y) * 1.2;
  }

  /** 연금계좌 운용수익에 대한 세금 — 연금수령 시 연령별 3.3~5.5%, 연금외수령 시 16.5% */
  function savingsGainTax(gain, mode, age) {
    var g = Math.max(0, num(gain));
    if (mode !== 'pension') return { ratePct: 16.5, tax: round(g * 0.165), label: '연금외수령(기타소득 16.5%)' };
    var a = num(age) || 60;
    var rate = a >= 80 ? 3.3 : (a >= 70 ? 4.4 : 5.5);
    return { ratePct: rate, tax: round(g * rate / 100), label: '연금수령(연금소득세 ' + rate + '%)' };
  }

  /** 같은 퇴직금에서 근속연수만 바뀔 때 세금 곡선 */
  function tenureCurve(severance, from, to) {
    var rows = [];
    var a = Math.max(1, Math.floor(num(from) || 3));
    var b = Math.max(a, Math.floor(num(to) || 30));
    for (var y = a; y <= b; y++) {
      var r = retireTax({ severance: severance, years: y });
      rows.push({ years: y, tax: r.total, net: r.net, effectiveRate: r.effectiveRate });
    }
    return rows;
  }

  global.RetireCalc = {
    num: num,
    basicTax: basicTax,
    marginalRate: marginalRate,
    parseDate: parseDate,
    serveDays: serveDays,
    tenure: tenure,
    avgDailyWage: avgDailyWage,
    severancePay: severancePay,
    tenureDeduction: tenureDeduction,
    convertedSalary: convertedSalary,
    convertedDeduction: convertedDeduction,
    retireTax: retireTax,
    receivePlans: receivePlans,
    withdrawalLimit: withdrawalLimit,
    savingsGainTax: savingsGainTax,
    tenureCurve: tenureCurve,
    PENSION_RATE: PENSION_RATE
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
