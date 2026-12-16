/* ============================================================
   capital-gains-calc — 양도소득세 간편 계산 엔진 (DOM 없음, 순수 함수)
   - 부동산(주택·토지·상가) / 해외주식 / 국내 대주주주식
   - 2026년 귀속 기준 소득세법 기본세율·장기보유특별공제·고가주택 안분
   - 브라우저(전역)와 quickjs 테스트(module.exports) 양쪽에서 동작
   ============================================================ */
(function (g) {
  'use strict';

  var DAY = 86400000;

  /* 기본세율(2023 개정, 2026년 귀속 동일) 구간: [상한, 세율%, 누진공제] */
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

  var BASIC_DEDUCTION = 2500000;      // 양도소득 기본공제 (연 1회, 개인)
  var HIGH_VALUE_HOUSE = 1200000000;  // 1세대1주택 고가주택 기준 12억원
  var LOCAL_TAX_RATE = 0.1;           // 지방소득세 = 소득세의 10%
  var OVERSEAS_STOCK_RATE = 22;       // 해외주식: 20% + 지방소득세 2%

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function basicTax(base) {
    var b = Math.max(0, num(base));
    if (b === 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i][0]) {
        return Math.max(0, Math.round(b * BRACKETS[i][1] / 100 - BRACKETS[i][2]));
      }
    }
    return 0;
  }

  function marginalRate(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i][0]) return BRACKETS[i][1];
    }
    return 45;
  }

  /* 중과(+20%p / +30%p) 적용 세액 — 누진공제는 그대로 두고 세율만 올린다 */
  function basicTaxWithSurcharge(base, surchargePct) {
    var b = Math.max(0, num(base));
    if (b === 0) return 0;
    if (!surchargePct) return basicTax(b);
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i][0]) {
        return Math.max(0, Math.round(b * (BRACKETS[i][1] + surchargePct) / 100 - BRACKETS[i][2]));
      }
    }
    return 0;
  }

  function parseDate(s) {
    if (!s || typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  /* 보유기간: 취득일~양도일 (일 단위, 양도일 포함) */
  function holdingPeriod(buyDate, saleDate) {
    var a = parseDate(buyDate), b = parseDate(saleDate);
    if (!a || !b) return { days: 0, years: 0, months: 0, yearsFloat: 0, valid: false };
    var days = Math.round((b - a) / DAY) + 1;
    if (days <= 0) return { days: 0, years: 0, months: 0, yearsFloat: 0, valid: false };
    var years = 0, cursor = new Date(a.getTime());
    while (true) {
      var next = new Date(cursor.getTime());
      next.setUTCFullYear(next.getUTCFullYear() + 1);
      if (next > b) break;
      years++;
      cursor = next;
    }
    var months = 0, mcur = new Date(cursor.getTime());
    while (true) {
      var mnext = new Date(mcur.getTime());
      mnext.setUTCMonth(mnext.getUTCMonth() + 1);
      if (mnext > b) break;
      months++;
      mcur = mnext;
    }
    var restDays = Math.round((b - cursor) / DAY) + (b.getTime() < cursor.getTime() ? 0 : 0);
    var yearsFloat = years + restDays / 365.25;
    return {
      days: days,
      years: years,
      months: months,
      yearsFloat: Math.round(yearsFloat * 10000) / 10000,
      valid: true
    };
  }

  /* 장기보유특별공제율(%)
     - 1세대1주택(고가주택 포함): 보유 연 4% + 거주 연 4%, 최대 80%, 보유 3년 이상
     - 그 외 부동산: 보유 연 2%, 최대 30%, 보유 3년 이상
     - 다주택 중과 대상: 0%                                            */
  function ltRate(opt) {
    var o = opt || {};
    /* 법문은 '보유기간 연수' 단위이므로 만년 미만은 버린다 */
    var hold = Math.floor(num(o.holdingYears)), res = Math.floor(num(o.residenceYears));
    if (o.heavy) return 0;
    if (o.oneHouse) {
      if (hold < 3) return 0;
      var rate = Math.min(80, hold * 4 + Math.min(hold, res) * 4);
      return rate;
    }
    if (hold < 3) return 0;
    return Math.min(30, hold * 2);
  }

  /* 고가주택(1세대1주택, 양도가 12억 초과) 과세대상 양도차익 안분 */
  function highValueTaxableGain(salePrice, gain, oneHouse, threshold) {
    var limit = threshold == null ? HIGH_VALUE_HOUSE : num(threshold);
    if (!oneHouse || num(salePrice) <= limit) return num(gain);
    var share = (num(salePrice) - limit) / num(salePrice);
    return Math.round(num(gain) * share);
  }

  /* 국내 주식 대주주 여부 — 종목당 보유액 기준(2026년 10억원) */
  function isMajorShareholder(holdingValue, threshold) {
    return num(holdingValue) >= (threshold == null ? 1000000000 : num(threshold));
  }

  /**
   * 양도소득세 계산
   * @param {object} input
   *  assetType: 'house' | 'land' | 'stock_overseas' | 'stock_domestic'
   *  buyDate, saleDate: 'YYYY-MM-DD'
   *  salePrice, buyPrice, expenses: 원
   *  oneHouse: 1세대1주택 여부 / residenceYears: 거주연수(소수)
   *  houseCount: 양도일 현재 주택수 / adjustedArea: 조정대상지역
   *  heavySurcharge: 다주택 중과 적용 여부 / basicDeductionUsed: 기본공제 이미 사용
   */
  function calculate(input) {
    var i = input || {};
    var type = i.assetType || 'house';
    var salePrice = num(i.salePrice);
    var buyPrice = num(i.buyPrice);
    var expenses = Math.max(0, num(i.expenses));
    var period = holdingPeriod(i.buyDate, i.saleDate);
    var gain = salePrice - buyPrice - expenses;
    var notes = [];
    var out = {
      assetType: type,
      salePrice: salePrice,
      buyPrice: buyPrice,
      expenses: expenses,
      gain: gain,
      holdingDays: period.days,
      holdingYears: period.years,
      holdingMonths: period.months,
      holdingYearsFloat: Math.round(period.yearsFloat * 100) / 100,
      ltRate: 0,
      ltAmount: 0,
      taxableGain: 0,
      basicDeduction: 0,
      taxBase: 0,
      appliedRate: 0,
      surchargeRate: 0,
      incomeTax: 0,
      localTax: 0,
      totalTax: 0,
      afterTaxGain: gain,
      effectiveRate: 0,
      notes: notes
    };

    if (!period.valid) {
      notes.push('취득일과 양도일을 정확히 입력하면 보유기간·장기보유특별공제가 계산됩니다.');
    }
    if (gain <= 0) {
      notes.push('양도차익이 0 이하이면 양도소득세는 없습니다(필요경비를 빠진 금액 기준).');
      return out;
    }

    if (type === 'stock_overseas') {
      out.basicDeduction = i.basicDeductionUsed ? 0 : Math.min(BASIC_DEDUCTION, gain);
      out.taxableGain = gain;
      out.taxBase = Math.max(0, gain - out.basicDeduction);
      out.appliedRate = OVERSEAS_STOCK_RATE;
      out.incomeTax = Math.round(out.taxBase * OVERSEAS_STOCK_RATE / 100);
      notes.push('해외주식 양도차익은 다른 소득과 합산하지 않고 22%(소득세 20% + 지방소득세 2%)로 분리과세됩니다.');
    } else if (type === 'stock_domestic') {
      out.basicDeduction = i.basicDeductionUsed ? 0 : Math.min(BASIC_DEDUCTION, gain);
      out.taxableGain = gain;
      out.taxBase = Math.max(0, gain - out.basicDeduction);
      out.appliedRate = marginalRate(out.taxBase);
      out.incomeTax = basicTax(out.taxBase);
      notes.push('국내 상장주식은 대주주(종목당 보유액 10억원 이상 등)만 양도세 과세 대상이며, 기본세율(6~45%)이 적용됩니다.');
      notes.push('소액주주는 양도차익이 비과세입니다. 대주주 판정 기준은 직전 사업연도 말 보유 현황으로 판정됩니다.');
    } else {
      /* 부동산 */
      var oneHouse = !!i.oneHouse && type === 'house';
      var houseCount = Math.max(0, Math.round(num(i.houseCount)));
      var heavy = !!i.heavySurcharge;
      if (heavy && !(i.adjustedArea && houseCount >= 2)) {
        heavy = false;
        notes.push('중과세율은 조정대상지역 2주택 이상일 때만 적용되므로, 입력값 기준으로는 일반세율로 계산했습니다.');
      }
      out.taxableGain = highValueTaxableGain(salePrice, gain, oneHouse);
      var rate = ltRate({
        oneHouse: oneHouse,
        heavy: heavy,
        holdingYears: period.yearsFloat,
        residenceYears: num(i.residenceYears)
      });
      out.ltRate = Math.round(rate * 100) / 100;
      out.ltAmount = Math.round(out.taxableGain * rate / 100);
      out.basicDeduction = i.basicDeductionUsed ? 0 : Math.min(BASIC_DEDUCTION, Math.max(0, out.taxableGain - out.ltAmount));
      out.taxBase = Math.max(0, out.taxableGain - out.ltAmount - out.basicDeduction);
      out.surchargeRate = heavy ? (houseCount >= 3 ? 30 : 20) : 0;
      out.appliedRate = marginalRate(out.taxBase) + out.surchargeRate;
      out.incomeTax = basicTaxWithSurcharge(out.taxBase, out.surchargeRate);

      if (oneHouse && salePrice > HIGH_VALUE_HOUSE) {
        notes.push('1세대1주택 12억원 초과분만 과세: 양도차익 × (양도가 − 12억) ÷ 양도가 로 안분했습니다.');
      }
      if (oneHouse && period.yearsFloat >= 3) {
        notes.push('1세대1주택 장기보유특별공제는 보유 연 4% + 거주 연 4%(최대 80%)입니다. 거주기간을 입력하면 공제가 늘어납니다.');
      }
      if (heavy) {
        notes.push('다주택 중과 적용 시 장기보유특별공제는 배제되고 세율에 +' + out.surchargeRate + '%p가 더해집니다.');
      }
      if (houseCount >= 2 && !heavy) {
        notes.push('다주택 중과는 2026년 5월 9일까지 한시 유예 중입니다. 유예 종료 후 양도하면 +20~30%p가 붙습니다.');
      }
      if (type === 'land') {
        notes.push('토지·상가는 1세대1주택 특례가 없어 보유 연 2%(최대 30%) 공제만 적용됩니다.');
      }
    }

    out.localTax = Math.round(out.incomeTax * LOCAL_TAX_RATE);
    out.totalTax = out.incomeTax + out.localTax;
    out.afterTaxGain = gain - out.totalTax;
    out.effectiveRate = gain > 0 ? Math.round(out.totalTax / gain * 10000) / 100 : 0;
    return out;
  }

  /* 필요경비 도우미 — 취득세(주택 1~3%)·중개보수·법무비 간이 추정 */
  function acquisitionTax(price, houseCount, adjustedArea) {
    var p = num(price), n = Math.max(1, Math.round(num(houseCount) || 1));
    var rate;
    if (n === 1) rate = p > 900000000 ? 3 : (adjustedArea ? 1 : 1);
    else if (n === 2) rate = adjustedArea ? 8 : 1;
    else if (n === 3) rate = adjustedArea ? 12 : 1;
    else rate = adjustedArea ? 12 : 1;
    return Math.round(p * rate / 100);
  }

  var API = {
    BRACKETS: BRACKETS,
    BASIC_DEDUCTION: BASIC_DEDUCTION,
    HIGH_VALUE_HOUSE: HIGH_VALUE_HOUSE,
    basicTax: basicTax,
    basicTaxWithSurcharge: basicTaxWithSurcharge,
    marginalRate: marginalRate,
    parseDate: parseDate,
    holdingPeriod: holdingPeriod,
    ltRate: ltRate,
    highValueTaxableGain: highValueTaxableGain,
    isMajorShareholder: isMajorShareholder,
    acquisitionTax: acquisitionTax,
    calculate: calculate
  };

  g.CapGainsCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
