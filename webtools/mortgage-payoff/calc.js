/* ToolDeck — US mortgage payoff, extra payment & refinance breakeven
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

  /* Level payment for a fully amortizing loan (US convention: rate / 12). */
  function monthlyPayment(principal, annualRatePct, years) {
    var P = Math.max(0, principal);
    var n = Math.max(1, Math.round(years * 12));
    var i = annualRatePct / 100 / 12;
    if (P === 0) return 0;
    if (i <= 0) return P / n;
    return (P * i) / (1 - Math.pow(1 + i, -n));
  }

  function addMonths(year, monthIndex0, add) {
    var total = year * 12 + monthIndex0 + add;
    return { year: Math.floor(total / 12), month0: ((total % 12) + 12) % 12 };
  }

  function monthLabel(year, month0) {
    var names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return names[month0] + " " + year;
  }

  /* Full amortization with extra payments and escrow (tax, insurance, PMI, HOA). */
  function amortize(o) {
    o = o || {};
    var loan = Math.max(0, num(o.loan, 360000));
    var rate = num(o.rate, 6.5);
    var years = clamp(num(o.years, 30), 1, 40);
    var homeValue = Math.max(0, num(o.homeValue, loan));
    var taxRate = Math.max(0, num(o.taxRate, 1.1));
    var insuranceYr = Math.max(0, num(o.insurance, 1800));
    var pmiRate = Math.max(0, num(o.pmiRate, 0.5));
    var hoa = Math.max(0, num(o.hoa, 0));
    var extraMonthly = Math.max(0, num(o.extraMonthly, 0));
    var extraOneTime = Math.max(0, num(o.extraOneTime, 0));
    var oneTimeMonth = Math.max(1, Math.round(num(o.oneTimeMonth, 12)));
    var startYear = Math.round(num(o.startYear, 2026));
    var startMonth0 = clamp(Math.round(num(o.startMonth0, 0)), 0, 11);

    var n = Math.round(years * 12);
    var i = rate / 100 / 12;
    var basePayment = monthlyPayment(loan, rate, years);

    var taxMo = (homeValue * taxRate) / 100 / 12;
    var insMo = insuranceYr / 12;
    var pmiBase = (loan * pmiRate) / 100 / 12;
    var pmiCutoff = homeValue * 0.8;
    var pmiApplies = loan > pmiCutoff + 0.5;

    var balance = loan;
    var rows = [];
    var yearly = [];
    var agg = null;
    var m = 0;
    var totalInterest = 0, totalPrincipal = 0, totalExtra = 0, totalPmi = 0, totalEscrow = 0, totalPI = 0;
    var maxMonths = n + 900;
    var pmiEndMonth = null;

    while (balance > 0.005 && m < maxMonths) {
      m++;
      var interest = balance * i;
      var scheduledPrincipal = Math.max(0, basePayment - interest);
      var extra = extraMonthly;
      if (extraOneTime > 0 && m === oneTimeMonth) extra += extraOneTime;

      var principal = scheduledPrincipal;
      if (principal + extra > balance) {
        var over = principal + extra - balance;
        if (extra >= over) { extra -= over; } else { principal -= (over - extra); extra = 0; }
      }
      if (principal > balance) principal = balance;

      var pmi = balance > pmiCutoff ? pmiBase : 0;
      if (pmi === 0 && pmiEndMonth === null && pmiBase > 0) pmiEndMonth = m;

      var escrow = taxMo + insMo + hoa;

      balance = balance - principal - extra;
      if (balance < 0.005) balance = 0;

      var dt = addMonths(startYear, startMonth0, m - 1);

      rows.push({
        m: m,
        year: dt.year,
        month0: dt.month0,
        label: monthLabel(dt.year, dt.month0),
        payment: principal + interest,
        principal: principal,
        interest: interest,
        extra: extra,
        pmi: pmi,
        tax: taxMo,
        insurance: insMo,
        hoa: hoa,
        escrow: escrow,
        total: principal + interest + extra + pmi + escrow,
        balance: balance
      });

      totalInterest += interest;
      totalPrincipal += principal;
      totalExtra += extra;
      totalPmi += pmi;
      totalEscrow += escrow;
      totalPI += principal + interest;

      if (!agg || agg.year !== dt.year) {
        if (agg) yearly.push(agg);
        agg = { year: dt.year, interest: 0, principal: 0, extra: 0, pmi: 0, escrow: 0, payments: 0, endBalance: 0 };
      }
      agg.interest += interest;
      agg.principal += principal;
      agg.extra += extra;
      agg.pmi += pmi;
      agg.escrow += escrow;
      agg.payments += 1;
      agg.endBalance = balance;
    }
    if (agg) yearly.push(agg);

    var last = rows.length ? rows[rows.length - 1] : null;
    var first = rows.length ? rows[0] : null;

    return {
      basePayment: basePayment,
      monthlyEscrow: taxMo + insMo + hoa,
      monthlyPmi: pmiApplies ? pmiBase : 0,
      monthlyTax: taxMo,
      monthlyInsurance: insMo,
      monthlyTotal: basePayment + taxMo + insMo + hoa + (pmiApplies ? pmiBase : 0),
      rows: rows,
      yearly: yearly,
      months: rows.length,
      payoffLabel: last ? last.label : "—",
      payoffYear: last ? last.year : startYear,
      pmiEndMonth: pmiEndMonth,
      totals: {
        interest: totalInterest,
        principal: totalPrincipal,
        extra: totalExtra,
        pmi: totalPmi,
        escrow: totalEscrow,
        pi: totalPI,
        cost: totalPI + totalExtra + totalPmi + totalEscrow,
        loan: loan
      },
      firstPayment: first
    };
  }

  /* Refinance economics against the remaining life of the current loan. */
  function refinance(o) {
    o = o || {};
    var balance = Math.max(0, num(o.balance, 300000));
    var currentRate = num(o.currentRate, 6.5);
    var remainingMonths = Math.max(1, Math.round(num(o.remainingMonths, 360)));
    var newRate = num(o.newRate, 5.5);
    var newTermYears = clamp(num(o.newTermYears, 30), 1, 40);
    var closingCosts = Math.max(0, num(o.closingCosts, 6000));

    var currentPayment = monthlyPayment(balance, currentRate, remainingMonths / 12);
    var newPayment = monthlyPayment(balance, newRate, newTermYears);

    var remainingInterest = Math.max(0, currentPayment * remainingMonths - balance);
    var newMonths = Math.round(newTermYears * 12);
    var newInterest = Math.max(0, newPayment * newMonths - balance);

    var monthlySavings = currentPayment - newPayment;
    var breakevenMonths = monthlySavings > 0.5 ? closingCosts / monthlySavings : null;
    var lifetimeSaving = remainingInterest - newInterest - closingCosts;

    return {
      currentPayment: currentPayment,
      newPayment: newPayment,
      monthlySavings: monthlySavings,
      closingCosts: closingCosts,
      remainingInterest: remainingInterest,
      newInterest: newInterest,
      newMonths: newMonths,
      breakevenMonths: breakevenMonths,
      lifetimeSaving: lifetimeSaving,
      rateDrop: currentRate - newRate
    };
  }

  /* Where the balance sits at the end of a given month. */
  function balanceAt(sim, month) {
    if (!sim || !sim.rows.length) return 0;
    if (month <= 0) return sim.rows[0].balance + sim.rows[0].principal + sim.rows[0].extra;
    if (month >= sim.rows.length) return 0;
    return sim.rows[month - 1].balance;
  }

  var api = {
    monthlyPayment: monthlyPayment,
    amortize: amortize,
    refinance: refinance,
    balanceAt: balanceAt,
    monthLabel: monthLabel,
    num: num
  };

  root.MortgageCalc = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
