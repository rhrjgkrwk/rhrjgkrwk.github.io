/* ============================================================
   vat-calc/calc.js — 부가가치세·3.3% 원천징수·프리랜서 세금 엔진 (순수 함수)
   · 공급가액 ↔ 부가세(10%) ↔ 합계 양방향
   · 일반과세자 납부세액 = 매출세액 − 매입세액 − 신용카드 발행 세액공제
   · 간이과세자 = 공급대가 × 업종별 부가율 × 10% − 매입 공급대가 × 0.5%
   · 프리랜서 3.3%(소득세 3% + 지방소득세 0.3%) 원천징수 → 종합소득세 환급·추납 추정
   기준: 부가가치세법 §63·시행령 §111①(2021.7.1 이후 부가율), 소득세법 §55, 2026년 적용
   ============================================================ */
(function (global) {
  'use strict';

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }
  function round(n) { return Math.round(num(n)); }

  var VAT_RATE = 0.1;
  var SIMPLE_DEDUCTION_RATE = 0.005;   /* 간이과세자 매입 공제 = 공급대가 × 0.5% */
  var SIMPLE_EXEMPT_BELOW = 48000000;  /* 연 공급대가 4,800만원 미만 납부의무 면제 */
  var SIMPLE_LIMIT = 104000000;        /* 2024.7.1 이후 간이과세 기준금액 1억 400만원 */
  var CARD_CREDIT_RATE = 0.013;        /* 신용카드 매출전표 발행 세액공제 1.3% */
  var CARD_CREDIT_CAP = 10000000;      /* 연 한도 1,000만원 */
  var WITHHOLD_INCOME = 0.03;          /* 3.3% = 소득세 3% + 지방소득세 0.3% */
  var WITHHOLD_LOCAL = 0.003;

  /* 2021.7.1 이후 간이과세자 업종별 부가가치율(부가가치세법 시행령 §111①) */
  var SIMPLE_RATES = [
    { key: 'retail', label: '소매업·음식점업·재생용 재료 수집 및 판매업', rate: 15 },
    { key: 'manufacture', label: '제조업·농업·임업·어업·소화물 전문 운송업', rate: 20 },
    { key: 'lodging', label: '숙박업', rate: 25 },
    { key: 'construction', label: '건설업·운수 및 창고업·정보통신업', rate: 30 },
    { key: 'finance', label: '금융·보험·전문과학기술·사업지원·부동산임대업', rate: 40 },
    { key: 'other', label: '그 밖의 서비스업', rate: 30 }
  ];

  /* 종합소득 기본세율 (2023 개정 8단계) */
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

  /* ------------------------------------------------ 공급가액 ↔ 부가세 */
  function vatFromSupply(supply) { return Math.max(0, round(num(supply) * VAT_RATE * 100) / 100); }
  function totalFromSupply(supply) { return Math.max(0, num(supply)) + vatFromSupply(supply); }
  function supplyFromTotal(total) { return Math.max(0, num(total)) / (1 + VAT_RATE); }
  function vatFromTotal(total) { return Math.max(0, num(total)) - supplyFromTotal(total); }

  /** 부가세 변환기 — mode 'supply' | 'total' */
  function convert(amount, mode) {
    var a = Math.max(0, num(amount));
    var supply = mode === 'total' ? supplyFromTotal(a) : a;
    var vat = mode === 'total' ? vatFromTotal(a) : vatFromSupply(a);
    return {
      supply: round(supply),
      vat: round(vat),
      total: round(supply + vat),
      supplyExact: supply,
      vatExact: vat
    };
  }

  /* ------------------------------------------------ 일반과세자 */
  /**
   * @param {{sales:number, purchases:number, cardSales:number, cardRatePct:number}} o
   *   sales·purchases = 공급가액(부가세 제외). cardSales = 신용카드·현금영수증 발행분(공급가액)
   */
  function generalVat(o) {
    o = o || {};
    var sales = Math.max(0, num(o.sales));
    var purchases = Math.max(0, num(o.purchases));
    var card = Math.max(0, num(o.cardSales));
    var cardRate = num(o.cardRatePct) > 0 ? num(o.cardRatePct) / 100 : CARD_CREDIT_RATE;
    var outputTax = round(sales * VAT_RATE);
    var inputTax = round(purchases * VAT_RATE);
    var cardCredit = Math.min(round(card * cardRate), CARD_CREDIT_CAP);
    var raw = outputTax - inputTax - cardCredit;
    return {
      outputTax: outputTax,
      inputTax: inputTax,
      cardCredit: cardCredit,
      payable: Math.max(0, raw),
      refund: raw < 0 ? -raw : 0,
      sales: round(sales),
      purchases: round(purchases),
      cardSales: round(card),
      vatRatePct: VAT_RATE * 100
    };
  }

  /* ------------------------------------------------ 간이과세자 */
  /**
   * @param {{salesTotal:number, purchasesTotal:number, industry:string}} o
   *   salesTotal·purchasesTotal = 공급대가(부가세 포함)
   */
  function simpleVat(o) {
    o = o || {};
    var sales = Math.max(0, num(o.salesTotal));
    var purchases = Math.max(0, num(o.purchasesTotal));
    var industry = o.industry || 'other';
    var found = SIMPLE_RATES.filter(function (r) { return r.key === industry; })[0] || SIMPLE_RATES[5];
    var outputTax = round(sales * found.rate / 100 * VAT_RATE);
    var deduction = round(purchases * SIMPLE_DEDUCTION_RATE);
    var raw = outputTax - deduction;
    var exempt = sales > 0 && sales < SIMPLE_EXEMPT_BELOW;
    var payable = exempt ? 0 : Math.max(0, raw);
    return {
      industry: found.key,
      industryLabel: found.label,
      addRatePct: found.rate,
      sales: round(sales),
      purchases: round(purchases),
      outputTax: outputTax,
      deduction: deduction,
      payable: payable,
      rawBefore: raw,
      exempt: exempt,
      exemptThreshold: SIMPLE_EXEMPT_BELOW,
      simpleLimit: SIMPLE_LIMIT,
      overLimit: sales >= SIMPLE_LIMIT,
      effectiveRatePct: sales > 0 ? payable / sales * 100 : 0
    };
  }

  /* ------------------------------------------------ 3.3% 원천징수 */
  /** 사업소득 3.3% 원천징수 (소득세 3% + 지방소득세 0.3%) */
  function withholding33(amount) {
    var a = Math.max(0, num(amount));
    var income = round(a * WITHHOLD_INCOME);
    var local = round(a * WITHHOLD_LOCAL);
    return {
      gross: round(a),
      incomeTax: income,
      localTax: local,
      total: income + local,
      net: round(a) - income - local,
      ratePct: (WITHHOLD_INCOME + WITHHOLD_LOCAL) * 100
    };
  }

  /**
   * 프리랜서 종합소득세 추정 → 3.3% 기납부액과 비교
   * @param {{revenue:number, expenseRatePct:number, deductions:number, taxCredits:number}} o
   */
  function freelancer(o) {
    o = o || {};
    var revenue = Math.max(0, num(o.revenue));
    var expenseRate = Math.min(100, Math.max(0, num(o.expenseRatePct)));
    var deductions = Math.max(0, num(o.deductions));
    var credits = Math.max(0, num(o.taxCredits));
    var expense = round(revenue * expenseRate / 100);
    var businessIncome = Math.max(0, round(revenue - expense));
    var taxBase = Math.max(0, businessIncome - deductions);
    var computed = incomeTax(taxBase);
    var credit = Math.min(computed, credits);
    var decided = Math.max(0, computed - credit);
    var localTax = round(decided * 0.1);
    var decidedTotal = decided + localTax;
    var paid = withholding33(revenue);
    var diff = decidedTotal - paid.total;
    return {
      revenue: round(revenue),
      expenseRatePct: expenseRate,
      expense: expense,
      businessIncome: businessIncome,
      deductions: round(deductions),
      taxBase: taxBase,
      marginalRate: marginalRate(taxBase),
      computedTax: computed,
      credits: round(credit),
      decidedTax: decided,
      localTax: localTax,
      decidedTotal: decidedTotal,
      paidTotal: paid.total,
      paidIncome: paid.incomeTax,
      paidLocal: paid.localTax,
      netReceived: paid.net,
      diff: diff,
      refund: diff < 0 ? -diff : 0,
      extra: diff > 0 ? diff : 0,
      effectiveRatePct: revenue > 0 ? decidedTotal / revenue * 100 : 0
    };
  }

  global.VatCalc = {
    num: num,
    VAT_RATE: VAT_RATE,
    SIMPLE_RATES: SIMPLE_RATES,
    SIMPLE_EXEMPT_BELOW: SIMPLE_EXEMPT_BELOW,
    SIMPLE_LIMIT: SIMPLE_LIMIT,
    CARD_CREDIT_RATE: CARD_CREDIT_RATE,
    CARD_CREDIT_CAP: CARD_CREDIT_CAP,
    incomeTax: incomeTax,
    marginalRate: marginalRate,
    vatFromSupply: vatFromSupply,
    totalFromSupply: totalFromSupply,
    supplyFromTotal: supplyFromTotal,
    vatFromTotal: vatFromTotal,
    convert: convert,
    generalVat: generalVat,
    simpleVat: simpleVat,
    withholding33: withholding33,
    freelancer: freelancer
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
