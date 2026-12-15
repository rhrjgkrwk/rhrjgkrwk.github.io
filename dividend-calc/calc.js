/* ============================================================
   dividend-calc/calc.js — 배당소득·DRIP 복리·목표 월배당 엔진 (순수 함수)
   · 국내 배당소득세 15.4%(소득세 14% + 지방소득세 1.4%)
   · 미국 배당 원천징수 15%(한미 조약) / 22%(W-8BEN 미제출) + 외국납부세액공제 차액 0.4%
   · DRIP 재투자 시뮬레이션(월 단위, 배당 성장률·주가 상승률·추가 적립)
   · 목표 세후 월배당 역산, 도달 연수
   · 금융소득 종합과세(2,000만원) vs 15.4% 분리과세 vs 고배당 분리과세(2026 신설, 14~30%)
   기준: 소득세법 §14·§17·§55, 조세특례제한법 §104조의27(2026.1.1 지급분부터), 2026년 적용
   ============================================================ */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function round(n) { return Math.round(num(n)); }

  var KR_RATE = 15.4;          /* 국내 배당소득세 14% + 지방소득세 1.4% */
  var KR_NATIONAL = 14;        /* 소득세 14% (지방세 제외) */
  var LOCAL_MULT = 1.1;        /* 지방소득세 10% 포함 배수 */
  var US_TREATY = 15;          /* 한미 조세조약 배당 원천징수율 */
  var US_NO_TREATY = 22;
  var FINANCIAL_THRESHOLD = 20000000; /* 금융소득 종합과세 기준 2,000만원 */

  var BRACKETS = [
    { limit: 14000000, rate: 0.06, ded: 0 },
    { limit: 50000000, rate: 0.15, ded: 1260000 },
    { limit: 88000000, rate: 0.24, ded: 5760000 },
    { limit: 150000000, rate: 0.35, ded: 15440000 },
    { limit: 300000000, rate: 0.38, ded: 19940000 },
    { limit: 500000000, rate: 0.40, ded: 25940000 },
    { limit: 1000000000, rate: 0.42, ded: 35940000 },
    { limit: Infinity, rate: 0.45, ded: 65940000 }
  ];

  function incomeTax(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i].limit) return Math.max(0, round(b * BRACKETS[i].rate - BRACKETS[i].ded));
    }
    return 0;
  }
  function marginalRate(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BRACKETS.length; i++) if (b <= BRACKETS[i].limit) return BRACKETS[i].rate * 100;
    return 45;
  }

  /**
   * 배당소득 세율
   * @param {{market:'kr'|'us', treaty:boolean}} o
   * @returns {{withheldPct:number, extraPct:number, totalPct:number, note:string}}
   */
  function dividendTax(o) {
    o = o || {};
    if (o.market === 'us') {
      var w = o.treaty === false ? US_NO_TREATY : US_TREATY;
      var extra = w < KR_RATE ? KR_RATE - w : 0;   /* 외국납부세액공제 후 국내 추가분 */
      return {
        withheldPct: w,
        extraPct: Math.round(extra * 100) / 100,
        totalPct: Math.round((w + extra) * 100) / 100,
        note: w === US_NO_TREATY
          ? '미국 원천징수 22%(W-8BEN 미제출). 국내 추가 과세는 없고 원천징수로 종결됩니다.'
          : '미국 원천징수 15% + 외국납부세액공제 후 국내 0.4% = 실효 15.4%'
      };
    }
    return {
      withheldPct: KR_RATE,
      extraPct: 0,
      totalPct: KR_RATE,
      note: '국내 배당소득세 14% + 지방소득세 1.4% = 15.4% 원천징수'
    };
  }

  /** 세후 금액 */
  function afterTax(amount, taxPct) {
    var a = Math.max(0, num(amount));
    var t = Math.min(100, Math.max(0, num(taxPct)));
    return a * (1 - t / 100);
  }

  /** 목표 세후 월배당에 필요한 원금 (수익률 일정 가정) */
  function requiredPrincipal(o) {
    o = o || {};
    var target = Math.max(0, num(o.monthlyTarget));
    var yieldPct = Math.max(0, num(o.yieldPct));
    var taxPct = Math.min(100, Math.max(0, num(o.taxPct)));
    var netYield = yieldPct / 100 * (1 - taxPct / 100);
    if (netYield <= 0) return { principal: Infinity, netYieldPct: 0, yearlyNet: 0 };
    var yearlyNet = target * 12;
    return {
      principal: Math.round(yearlyNet / netYield),
      netYieldPct: netYield * 100,
      yearlyNet: Math.round(yearlyNet)
    };
  }

  /**
   * DRIP 시뮬레이션 (월 단위)
   * @param {{principal:number, yieldPct:number, growthPct:number, priceGrowthPct:number,
   *          monthlyAdd:number, years:number, taxPct:number, reinvest:boolean}} o
   */
  function projection(o) {
    o = o || {};
    var value = Math.max(0, num(o.principal));
    var yieldPct = Math.max(0, num(o.yieldPct));
    var growthPct = Math.max(0, num(o.growthPct));       /* 배당 성장률(연) */
    var pricePct = num(o.priceGrowthPct);                /* 주가 상승률(연) */
    var add = Math.max(0, num(o.monthlyAdd));
    var years = Math.min(60, Math.max(1, Math.round(num(o.years) || 1)));
    var taxPct = Math.min(100, Math.max(0, num(o.taxPct)));
    var reinvest = o.reinvest !== false;
    var monthlyPrice = Math.pow(1 + pricePct / 100, 1 / 12) - 1;

    var rows = [];
    var cumGross = 0, cumTax = 0, cumNet = 0, curYield = yieldPct;

    for (var y = 1; y <= years; y++) {
      var startValue = value;
      var grossYear = 0, taxYear = 0;
      for (var m = 1; m <= 12; m++) {
        var gross = value * curYield / 100 / 12;
        var tax = gross * taxPct / 100;
        grossYear += gross;
        taxYear += tax;
        if (reinvest) value += gross - tax;
        value *= (1 + monthlyPrice);
        if (m === 12) value += add;       /* 연말 추가 적립(월 적립액 × 12) */
      }
      cumGross += grossYear;
      cumTax += taxYear;
      cumNet += grossYear - taxYear;
      rows.push({
        year: y,
        startValue: round(startValue),
        endValue: round(value),
        grossDividend: round(grossYear),
        tax: round(taxYear),
        netDividend: round(grossYear - taxYear),
        cumNetDividend: round(cumNet),
        monthlyNet: Math.round((grossYear - taxYear) / 12),
        yieldPct: Math.round(curYield * 100) / 100
      });
      curYield *= (1 + growthPct / 100);
    }

    var last = rows[rows.length - 1];
    return {
      rows: rows,
      totalGross: round(cumGross),
      totalTax: round(cumTax),
      totalNet: round(cumNet),
      endValue: last ? last.endValue : round(value),
      finalMonthlyNet: last ? last.monthlyNet : 0,
      invested: round(Math.max(0, num(o.principal)) + add * years),
      gain: last ? round(last.endValue - (Math.max(0, num(o.principal)) + add * years)) : 0
    };
  }

  /** 목표 세후 월배당에 도달하는 연수 (재투자 시뮬레이션 기준). 도달하지 못하면 null */
  function yearsToTarget(o) {
    var target = Math.max(0, num(o.monthlyTarget));
    var max = 60;
    var r = projection({
      principal: o.principal, yieldPct: o.yieldPct, growthPct: o.growthPct,
      priceGrowthPct: o.priceGrowthPct, monthlyAdd: o.monthlyAdd, years: max,
      taxPct: o.taxPct, reinvest: o.reinvest
    });
    for (var i = 0; i < r.rows.length; i++) {
      if (r.rows[i].monthlyNet >= target) {
        return { years: r.rows[i].year, row: r.rows[i] };
      }
    }
    return null;
  }

  /** 고배당기업 배당소득 분리과세 (조특법 §104조의27, 2026.1.1 지급분부터) */
  function highDividendTax(amount) {
    var a = Math.max(0, num(amount));
    var t;
    if (a <= 20000000) t = a * 0.14;
    else if (a <= 300000000) t = 2800000 + (a - 20000000) * 0.20;
    else if (a <= 5000000000) t = 58800000 + (a - 300000000) * 0.25;
    else t = 1233800000 + (a - 5000000000) * 0.30;
    var income = round(t);
    var local = round(t * 0.1);
    return { incomeTax: income, localTax: local, total: income + local, effectiveRate: a > 0 ? (income + local) / a * 100 : 0 };
  }

  /**
   * 금융소득 과세방식 비교 — ① 15.4% 원천징수(분리) ② 금융소득 종합과세 ③ 고배당 분리과세
   * 모든 금액은 '금융소득 때문에 늘어나는 세금' 기준으로 비교한다.
   * @param {{financialIncome:number, otherIncome:number, deductions:number}} o
   */
  function financialCompare(o) {
    o = o || {};
    var fin = Math.max(0, num(o.financialIncome));
    var other = Math.max(0, num(o.otherIncome));
    var ded = Math.max(0, num(o.deductions));
    var withheld = round(fin * KR_RATE / 100);
    var overThreshold = fin > FINANCIAL_THRESHOLD;

    var baseOther = Math.max(0, other - ded);
    var baseAll = Math.max(0, other + fin - ded);
    var taxOther = incomeTax(baseOther);
    var taxAll = incomeTax(baseAll);
    /* 금융소득으로 늘어난 소득세 + 지방소득세 10% */
    var compositeIncremental = round((taxAll - taxOther) * LOCAL_MULT);
    var compositeAdditional = Math.max(0, compositeIncremental - withheld);

    var high = highDividendTax(fin);

    var options = [
      { key: 'split', label: '15.4% 원천징수(분리과세)', total: withheld, additional: 0 },
      { key: 'composite', label: '금융소득 종합과세', total: compositeIncremental, additional: compositeAdditional },
      { key: 'high', label: '고배당 분리과세(신청 시)', total: high.total, additional: Math.max(0, high.total - withheld) }
    ];
    var best = options[0];
    for (var i = 1; i < options.length; i++) if (options[i].total < best.total) best = options[i];

    return {
      financialIncome: round(fin),
      otherIncome: round(other),
      deductions: round(ded),
      threshold: FINANCIAL_THRESHOLD,
      overThreshold: overThreshold,
      withheld: withheld,
      splitTotal: withheld,
      otherTaxBase: baseOther,
      compositeBase: baseAll,
      compositeTax: taxAll,
      compositeIncremental: compositeIncremental,
      compositeAdditional: compositeAdditional,
      highDividendTotal: high.total,
      highDividendRate: high.effectiveRate,
      best: best,
      options: options
    };
  }

  global.DividendCalc = {
    num: num,
    KR_RATE: KR_RATE,
    KR_NATIONAL: KR_NATIONAL,
    LOCAL_MULT: LOCAL_MULT,
    US_TREATY: US_TREATY,
    US_NO_TREATY: US_NO_TREATY,
    FINANCIAL_THRESHOLD: FINANCIAL_THRESHOLD,
    incomeTax: incomeTax,
    marginalRate: marginalRate,
    dividendTax: dividendTax,
    afterTax: afterTax,
    requiredPrincipal: requiredPrincipal,
    projection: projection,
    yearsToTarget: yearsToTarget,
    highDividendTax: highDividendTax,
    financialCompare: financialCompare
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
