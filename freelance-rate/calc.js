/* ToolDeck — Freelance hourly rate & SaaS unit economics
   Pure calculation layer (no DOM). Loaded by app.js and unit-tested headlessly. */
(function (root) {
  "use strict";

  function num(v, fallback) {
    if (typeof v === "number") return isFinite(v) ? v : fallback;
    if (v === null || v === undefined || v === "") return fallback;
    var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : fallback;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* What an hour has to cost so the year actually pays out. */
  function ratePlan(o) {
    o = o || {};
    var takeHome = Math.max(0, num(o.takeHome, 90000));
    var taxRate = clamp(num(o.taxRate, 30), 0, 70);
    var expenses = Math.max(0, num(o.expenses, 12000));
    var retirement = Math.max(0, num(o.retirement, 0));
    var weeks = clamp(num(o.weeks, 46), 1, 52);
    var hoursWeek = clamp(num(o.hoursWeek, 40), 1, 100);
    var billableShare = clamp(num(o.billableShare, 65), 5, 100);
    var platformFee = clamp(num(o.platformFee, 0), 0, 40);
    var buffer = clamp(num(o.buffer, 10), 0, 60);

    var billableHoursYear = weeks * hoursWeek * (billableShare / 100);
    var billableHoursWeek = hoursWeek * (billableShare / 100);
    var overheadHoursYear = weeks * hoursWeek - billableHoursYear;

    /* revenue − costs − tax on profit = take-home (+ retirement set-aside) */
    var personalNeed = takeHome + retirement;
    var revenueBeforeBuffer = expenses + personalNeed / (1 - taxRate / 100);
    var revenueTarget = buffer < 99 ? revenueBeforeBuffer / (1 - buffer / 100) : revenueBeforeBuffer;

    var baseRate = billableHoursYear > 0 ? revenueTarget / billableHoursYear : 0;
    var quoteRate = platformFee > 0 ? baseRate / (1 - platformFee / 100) : baseRate;
    var breakEvenRate = billableHoursYear > 0 ? revenueBeforeBuffer / billableHoursYear : 0;
    var keepPerHour = billableHoursYear > 0 ? takeHome / billableHoursYear : 0;

    var grossProfit = revenueTarget - expenses;
    var taxOwed = (revenueTarget - expenses) * (taxRate / 100);

    return {
      billableHoursYear: billableHoursYear,
      billableHoursWeek: billableHoursWeek,
      overheadHoursYear: overheadHoursYear,
      revenueBeforeBuffer: revenueBeforeBuffer,
      revenueTarget: revenueTarget,
      baseRate: baseRate,
      quoteRate: quoteRate,
      breakEvenRate: breakEvenRate,
      keepPerHour: keepPerHour,
      dayRate: quoteRate * 8,
      weekRate: quoteRate * billableHoursWeek,
      monthRate: billableHoursYear > 0 ? quoteRate * (billableHoursYear / 12) : 0,
      monthlyTakeHome: takeHome / 12,
      expenses: expenses,
      taxOwed: taxOwed,
      taxRate: taxRate,
      platformFee: platformFee,
      buffer: buffer,
      utilization: billableShare,
      grossProfit: revenueTarget - expenses
    };
  }

  function projectPrice(hours, rate, bufferPct) {
    var h = Math.max(0, num(hours, 0));
    var r = Math.max(0, num(rate, 0));
    var b = clamp(num(bufferPct, 0), 0, 200);
    return h * r * (1 + b / 100);
  }

  /* What a given hourly rate actually leaves you, at your own hours and costs. */
  function rateLadder(plan, rates) {
    return rates.map(function (rate) {
      var revenue = rate * plan.billableHoursYear;
      var afterCosts = revenue - plan.expenses;
      var takeHome = afterCosts * (1 - plan.taxRate / 100);
      return {
        rate: rate,
        revenue: revenue,
        takeHome: takeHome,
        perBillableHour: plan.billableHoursYear > 0 ? takeHome / plan.billableHoursYear : 0
      };
    });
  }

  /* SaaS unit economics. */
  function saasMetrics(o) {
    o = o || {};
    var mrr = Math.max(0, num(o.mrr, 4900));
    var customers = Math.max(1, Math.round(num(o.customers, 100)));
    var cogsPerCustomer = Math.max(0, num(o.cogs, 8));
    var supportPerCustomer = Math.max(0, num(o.support, 4));
    var processingPct = clamp(num(o.processing, 2.9), 0, 15);
    var processingFixed = Math.max(0, num(o.processingFixed, 0.3));
    var fixedCosts = Math.max(0, num(o.fixed, 1500));
    var churn = clamp(num(o.churn, 3), 0.1, 100);
    var cac = Math.max(0, num(o.cac, 300));
    var targetMargin = clamp(num(o.targetMargin, 80), 1, 99);

    var arpu = mrr / customers;
    var processing = (arpu * processingPct) / 100 + processingFixed;
    var variableCost = cogsPerCustomer + supportPerCustomer + processing;
    var grossProfitPerCustomer = arpu - variableCost;
    var grossMargin = arpu > 0 ? (grossProfitPerCustomer / arpu) * 100 : 0;
    var churnRate = churn / 100;
    var lifetimeMonths = churnRate > 0 ? 1 / churnRate : 120;
    var ltv = grossProfitPerCustomer * lifetimeMonths;
    var paybackMonths = grossProfitPerCustomer > 0 ? cac / grossProfitPerCustomer : Infinity;
    var ltvCac = cac > 0 ? ltv / cac : Infinity;
    var breakEvenCustomers = grossProfitPerCustomer > 0 ? Math.ceil(fixedCosts / grossProfitPerCustomer) : Infinity;
    var priceFloor = targetMargin < 100 ? variableCost / (1 - targetMargin / 100) : Infinity;
    var monthlyGrossProfit = mrr - variableCost * customers;
    var netAfterFixed = monthlyGrossProfit - fixedCosts;
    var arr = mrr * 12;

    return {
      arpu: arpu,
      processing: processing,
      variableCost: variableCost,
      grossProfitPerCustomer: grossProfitPerCustomer,
      grossMargin: grossMargin,
      lifetimeMonths: lifetimeMonths,
      ltv: ltv,
      paybackMonths: paybackMonths,
      ltvCac: ltvCac,
      breakEvenCustomers: breakEvenCustomers,
      priceFloor: priceFloor,
      monthlyGrossProfit: monthlyGrossProfit,
      netAfterFixed: netAfterFixed,
      arr: arr,
      cac: cac,
      churn: churn
    };
  }

  var api = {
    ratePlan: ratePlan,
    projectPrice: projectPrice,
    rateLadder: rateLadder,
    saasMetrics: saasMetrics,
    num: num
  };

  root.FreelanceCalc = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
