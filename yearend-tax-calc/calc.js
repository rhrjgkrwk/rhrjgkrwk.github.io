/* ============================================================
   yearend-tax-calc — 연말정산 환급액 시뮬레이터 엔진 (DOM 없음)
   2026년 귀속 소득세법·소득세법 시행령 기준 주요 공제만 구현
   - 근로소득공제 / 인적공제 / 국민연금 / 신용카드 등 / 주택임차차입금 / 노란우산
   - 연금계좌·보장성보험·의료비·교육비·월세·기부금·자녀 세액공제
   - 근로소득세액공제 / 표준세액공제 / 지방소득세
   - 기납부세액: 간이세액표(taxTable.js) 또는 직접 입력
   ============================================================ */
(function (g) {
  'use strict';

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

  var RULES = {
    year: 2026,
    personalDeduction: 1500000,
    standardTaxCredit: 130000,
    pensionSavingLimit: 6000000,      // 연금저축 세액공제 한도
    irpExtraLimit: 3000000,           // IRP 추가 한도 (연금계좌 합계 900만)
    insuranceLimit: 1000000,          // 보장성보험료
    medicalLimit: 7000000,            // 의료비 세액공제 한도
    medicalThresholdRate: 0.03,       // 총급여 3% 초과분
    educationLimit: 9000000,          // 교육비 한도(대학 기준)
    rentLimit: 7500000,               // 월세액 한도
    rentRateLow: 0.17,                // 총급여 5,500만 이하
    rentRateHigh: 0.15,
    pensionRateLow: 0.15,             // 총급여 5,500만 이하
    pensionRateHigh: 0.12,
    donationThreshold: 10000000,
    localTaxRate: 0.1,
    cardLimitLow: 3000000,            // 총급여 7,000만 이하
    cardLimitMid: 2500000,            // 7,000만~1.2억
    cardLimitHigh: 2000000,           // 1.2억 초과
    housingLoanLimit: 3000000,
    housingLoanRate: 0.4,
    yellowUmbrellaLimit: 5000000
  };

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

  function marginalRate(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < BRACKETS.length; i++) {
      if (b <= BRACKETS[i][0]) return BRACKETS[i][1];
    }
    return 45;
  }

  /* 근로소득공제 (한도 2,000만원) */
  function earnedIncomeDeduction(gross) {
    var s = Math.max(0, num(gross));
    var d;
    if (s <= 5000000) d = s * 0.7;
    else if (s <= 15000000) d = 3500000 + (s - 5000000) * 0.4;
    else if (s <= 45000000) d = 7500000 + (s - 15000000) * 0.15;
    else if (s <= 100000000) d = 12000000 + (s - 45000000) * 0.05;
    else d = 14750000 + (s - 100000000) * 0.02;
    return Math.round(Math.min(d, 20000000));
  }

  /* 신용카드 등 소득공제 — 총급여 25% 초과분, 공제율 높은 항목부터 */
  function cardDeduction(opts) {
    var o = opts || {};
    var gross = Math.max(0, num(o.gross));
    var threshold = gross * 0.25;
    var items = [
      { key: 'market', rate: 0.40, amount: Math.max(0, num(o.market)) },
      { key: 'transit', rate: 0.30, amount: Math.max(0, num(o.transit)) },
      { key: 'cash', rate: 0.30, amount: Math.max(0, num(o.cash)) },
      { key: 'card', rate: 0.15, amount: Math.max(0, num(o.card)) }
    ];
    var total = items.reduce(function (a, b) { return a + b.amount; }, 0);
    var over = Math.max(0, total - threshold);
    var remain = over, deduction = 0;
    items.forEach(function (it) {
      if (remain <= 0) return;
      var used = Math.min(it.amount, remain);
      deduction += used * it.rate;
      remain -= used;
    });
    var limit = gross <= 70000000 ? RULES.cardLimitLow
      : gross <= 120000000 ? RULES.cardLimitMid : RULES.cardLimitHigh;
    return {
      total: total,
      threshold: Math.round(threshold),
      over: Math.round(over),
      raw: Math.round(deduction),
      limit: limit,
      deduction: Math.round(Math.min(deduction, limit))
    };
  }

  function laborTaxCredit(calculatedTax, gross) {
    var tax = Math.max(0, num(calculatedTax));
    var raw = tax <= 1300000 ? tax * 0.55 : 1300000 * 0.55 + (tax - 1300000) * 0.30;
    var limit = gross <= 33000000 ? 740000
      : gross <= 70000000 ? 660000
        : gross <= 120000000 ? 500000 : 200000;
    return Math.round(Math.min(raw, limit));
  }

  function childTaxCredit(children) {
    var c = Math.max(0, Math.round(num(children)));
    if (c <= 0) return 0;
    if (c === 1) return 150000;
    if (c === 2) return 300000;
    return 400000 + (c - 3) * 300000;
  }

  function donationCredit(donation) {
    var d = Math.max(0, num(donation));
    if (d <= 0) return 0;
    var low = Math.min(d, RULES.donationThreshold) * 0.15;
    var high = Math.max(0, d - RULES.donationThreshold) * 0.30;
    return Math.round(low + high);
  }

  function medicalCredit(medical, gross) {
    var m = Math.max(0, num(medical));
    var baseline = Math.max(0, num(gross)) * RULES.medicalThresholdRate;
    var eligible = Math.max(0, m - baseline);
    return {
      baseline: Math.round(baseline),
      eligible: Math.round(eligible),
      credit: Math.round(Math.min(eligible, RULES.medicalLimit) * 0.15),
      capped: eligible > RULES.medicalLimit
    };
  }

  /* 기납부세액 — 간이세액표가 로드돼 있으면 월 급여로 추정 */
  function estimatePrepaid(gross, dependents, children) {
    var TT = g && g.TaxTable2026;
    if (!TT) return null;
    var monthly = Math.max(0, num(gross)) / 12;
    var monthlyTax = TT.tax(monthly, dependents) - TT.childDeduction(children);
    monthlyTax = Math.max(0, monthlyTax);
    var annual = Math.round(monthlyTax * 12);
    return { monthly: Math.round(monthlyTax), incomeTax: annual, localTax: Math.round(annual * RULES.localTaxRate) };
  }

  /**
   * 연말정산 계산
   * input: gross, dependents, children, nationalPension(연간), pensionSaving, irp,
   *        insurance, medical, education, rent, donation, card, cash, market, transit,
   *        housingLoan, yellowUmbrella, prepaidTax(직접 입력·null이면 간이세액표), useStandard
   */
  function calculate(input) {
    var i = input || {};
    var gross = Math.max(0, num(i.gross));
    var dependents = Math.max(1, Math.round(num(i.dependents) || 1));
    var children = Math.max(0, Math.round(num(i.children)));

    var earned = earnedIncomeDeduction(gross);
    var personal = dependents * RULES.personalDeduction;
    var pension = Math.max(0, num(i.nationalPension));
    var card = cardDeduction({
      gross: gross, card: i.card, cash: i.cash, market: i.market, transit: i.transit
    });
    var housingLoan = Math.round(Math.min(Math.max(0, num(i.housingLoan)), RULES.housingLoanLimit) * RULES.housingLoanRate);
    var yellow = Math.round(Math.min(Math.max(0, num(i.yellowUmbrella)), RULES.yellowUmbrellaLimit));

    var incomeDeductions = earned + personal + pension + card.deduction + housingLoan + yellow;
    var taxBase = Math.max(0, gross - incomeDeductions);
    var calculatedTax = basicTax(taxBase);

    /* 세액공제 */
    var pensionBase = Math.min(Math.max(0, num(i.pensionSaving)), RULES.pensionSavingLimit)
      + Math.min(Math.max(0, num(i.irp)), RULES.irpExtraLimit);
    var pensionRate = gross <= 55000000 ? RULES.pensionRateLow : RULES.pensionRateHigh;
    var pensionCredit = Math.round(pensionBase * pensionRate);
    var insuranceCredit = Math.round(Math.min(Math.max(0, num(i.insurance)), RULES.insuranceLimit) * 0.12);
    var medical = medicalCredit(i.medical, gross);
    var educationCredit = Math.round(Math.min(Math.max(0, num(i.education)), RULES.educationLimit) * 0.15);
    var rentCredit = Math.round(Math.min(Math.max(0, num(i.rent)), RULES.rentLimit) *
      (gross <= 55000000 ? RULES.rentRateLow : RULES.rentRateHigh));
    var donation = donationCredit(i.donation);
    var childCredit = childTaxCredit(children);
    var laborCredit = laborTaxCredit(calculatedTax, gross);
    var standard = i.useStandard ? RULES.standardTaxCredit : 0;

    var credits = {
      pension: pensionCredit,
      insurance: insuranceCredit,
      medical: medical.credit,
      education: educationCredit,
      rent: rentCredit,
      donation: donation,
      child: childCredit,
      labor: laborCredit,
      standard: standard
    };
    var creditTotal = credits.pension + credits.insurance + credits.medical + credits.education +
      credits.rent + credits.donation + credits.child + credits.labor + credits.standard;
    creditTotal = Math.min(creditTotal, calculatedTax);

    var determined = Math.max(0, calculatedTax - creditTotal);
    var localTax = Math.round(determined * RULES.localTaxRate);

    var prepaid;
    if (i.prepaidTax != null && i.prepaidTax !== '') {
      var p = Math.max(0, num(i.prepaidTax));
      prepaid = { monthly: Math.round(p / 12), incomeTax: p, localTax: Math.round(p * RULES.localTaxRate), source: 'manual' };
    } else {
      prepaid = estimatePrepaid(gross, dependents, children);
      if (prepaid) prepaid.source = 'table';
      else prepaid = { monthly: 0, incomeTax: 0, localTax: 0, source: 'none' };
    }

    var paidTotal = prepaid.incomeTax + prepaid.localTax;
    var dueTotal = determined + localTax;
    var refund = paidTotal - dueTotal;

    return {
      gross: gross,
      dependents: dependents,
      children: children,
      earnedDeduction: earned,
      personalDeduction: personal,
      nationalPension: pension,
      card: card,
      housingLoan: housingLoan,
      yellowUmbrella: yellow,
      incomeDeductions: incomeDeductions,
      taxBase: taxBase,
      marginalRate: marginalRate(taxBase),
      calculatedTax: calculatedTax,
      credits: credits,
      creditTotal: creditTotal,
      determinedTax: determined,
      localTax: localTax,
      dueTotal: dueTotal,
      prepaid: prepaid,
      paidTotal: paidTotal,
      refund: refund,
      refundWithLocal: refund,
      effectiveRate: gross > 0 ? Math.round(dueTotal / gross * 10000) / 100 : 0
    };
  }

  var API = {
    RULES: RULES,
    BRACKETS: BRACKETS,
    basicTax: basicTax,
    marginalRate: marginalRate,
    earnedIncomeDeduction: earnedIncomeDeduction,
    cardDeduction: cardDeduction,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    donationCredit: donationCredit,
    medicalCredit: medicalCredit,
    estimatePrepaid: estimatePrepaid,
    calculate: calculate
  };

  g.YearEndTaxCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
