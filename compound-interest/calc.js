/* ToolDeck — Compound Interest, DRIP & FIRE calculator
   Pure calculation layer (no DOM). Loaded by app.js and unit-tested headlessly. */
(function (root) {
  "use strict";

  var MONTHS = 12;

  function num(v, fallback) {
    if (typeof v === "number") return isFinite(v) ? v : fallback;
    if (v === null || v === undefined || v === "") return fallback;
    var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* Effective monthly rate from an annual percentage rate (compounded monthly). */
  function monthlyRate(annualPct) {
    var a = annualPct / 100;
    if (a <= -1) return -1;
    return Math.pow(1 + a, 1 / MONTHS) - 1;
  }

  function annualFromMonthly(m) { return Math.pow(1 + m, MONTHS) - 1; }

  /* Core simulation. Returns per-year rows plus totals.
     Model: capital growth at (annualReturn - fee), dividends at dividend yield,
     reinvested when requested (DRIP) or paid out as cash. Inflation deflates the
     ending balance for a "today's dollars" view. Contributions are monthly, at the
     start or the end of each month. */
  function simulate(input) {
    input = input || {};
    var years = clamp(Math.round(num(input.years, 20)), 0, 80);
    var initial = Math.max(0, num(input.initial, 10000));
    var monthly = Math.max(0, num(input.monthly, 500));
    var priceReturn = num(input.annualReturn, 5);
    var fee = clamp(num(input.fee, 0), 0, 10);
    var dividend = Math.max(0, num(input.dividend, 2));
    var inflation = num(input.inflation, 2.5);
    var reinvest = input.reinvest !== false;
    var timing = input.timing === "start" ? "start" : "end";

    var netAnnual = ((1 + priceReturn / 100) * (1 - fee / 100) - 1) * 100;
    var mr = monthlyRate(netAnnual);
    var dr = monthlyRate(dividend);

    var balance = initial;
    var contributed = initial;
    var growthTotal = 0;
    var divTotal = 0;
    var divPaidOut = 0;
    var monthlyBalances = [initial];

    var rows = [];
    var yearContrib = 0, yearGrowth = 0, yearDiv = 0, yearStart = initial;

    for (var m = 1; m <= years * MONTHS; m++) {
      if (timing === "start" && monthly > 0) {
        balance += monthly;
        contributed += monthly;
        yearContrib += monthly;
      }
      var div = balance * dr;
      if (reinvest) { balance += div; } else { divPaidOut += div; }
      var growth = balance * mr;
      balance += growth;
      divTotal += div;
      growthTotal += growth;
      yearDiv += div;
      yearGrowth += growth;

      if (timing === "end" && monthly > 0) {
        balance += monthly;
        contributed += monthly;
        yearContrib += monthly;
      }

      monthlyBalances.push(balance);

      if (m % MONTHS === 0) {
        var y = m / MONTHS;
        var deflator = Math.pow(1 + inflation / 100, y);
        rows.push({
          year: y,
          startBalance: yearStart,
          contributions: yearContrib,
          growth: yearGrowth,
          dividends: yearDiv,
          endBalance: balance,
          endReal: deflator > 0 ? balance / deflator : balance,
          investedCumulative: contributed,
          incomeForward: balance * (dividend / 100),
          gainCumulative: growthTotal + divTotal
        });
        yearStart = balance;
        yearContrib = yearGrowth = yearDiv = 0;
      }
    }

    var lastYear = rows.length ? rows[rows.length - 1] : null;
    var deflatorAll = Math.pow(1 + inflation / 100, years);

    return {
      years: years,
      netAnnual: netAnnual,
      monthlyRate: mr,
      rows: rows,
      monthlyBalances: monthlyBalances,
      lastYearDividends: lastYear ? lastYear.dividends : 0,
      totals: {
        ending: balance,
        contributed: contributed,
        growth: growthTotal,
        dividends: divTotal,
        dividendsPaidOut: divPaidOut,
        gain: growthTotal + divTotal,
        realEnding: deflatorAll > 0 ? balance / deflatorAll : balance,
        incomeAnnual: balance * (dividend / 100),
        incomeMonthly: (balance * (dividend / 100)) / MONTHS,
        multiple: contributed > 0 ? balance / contributed : 0,
        inflationLoss: balance - (deflatorAll > 0 ? balance / deflatorAll : balance)
      }
    };
  }

  /* FIRE: the portfolio needed to fund annual spending at a given withdrawal rate. */
  function fireNumber(annualSpending, swrPct) {
    var swr = num(swrPct, 4);
    if (swr <= 0) return Infinity;
    return Math.max(0, num(annualSpending, 0)) / (swr / 100);
  }

  /* First month (1-based) in which the balance reaches target, or null. */
  function monthsToTarget(sim, target) {
    if (!sim || !isFinite(target) || target <= 0) return null;
    var arr = sim.monthlyBalances;
    if (arr.length && arr[0] >= target) return 0;
    for (var i = 1; i < arr.length; i++) {
      if (arr[i] >= target) return i;
    }
    return null;
  }

  /* Coast FIRE: capital that can sit untouched and compound into the FIRE number
     by the retirement date, with no further contributions. */
  function coastNumber(fire, yearsToRetire, annualReturnPct, feePct) {
    var net = ((1 + num(annualReturnPct, 5) / 100) * (1 - clamp(num(feePct, 0), 0, 10) / 100) - 1);
    var y = Math.max(0, num(yearsToRetire, 0));
    if (net <= -1) return Infinity;
    return fire / Math.pow(1 + net, y);
  }

  /* Approximate years to double at a given rate (rule of 72). */
  function ruleOf72(annualPct) {
    var r = num(annualPct, 7);
    return r > 0 ? 72 / r : Infinity;
  }

  /* Ending balance matrix, holding other inputs fixed and varying return / horizon. */
  function sensitivity(input, rates, horizons) {
    var out = [];
    for (var i = 0; i < horizons.length; i++) {
      var row = { years: horizons[i], cells: [] };
      for (var j = 0; j < rates.length; j++) {
        var o = {};
        for (var k in input) if (Object.prototype.hasOwnProperty.call(input, k)) o[k] = input[k];
        o.annualReturn = rates[j];
        o.years = horizons[i];
        row.cells.push(simulate(o).totals.ending);
      }
      out.push(row);
    }
    return out;
  }

  var api = {
    simulate: simulate,
    fireNumber: fireNumber,
    monthsToTarget: monthsToTarget,
    coastNumber: coastNumber,
    ruleOf72: ruleOf72,
    sensitivity: sensitivity,
    monthlyRate: monthlyRate,
    annualFromMonthly: annualFromMonthly,
    num: num
  };

  root.CICalc = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : this);
