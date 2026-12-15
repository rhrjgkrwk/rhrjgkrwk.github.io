/* ToolDeck — Mortgage payoff, extra payment & refinance breakeven · UI layer */
(function () {
  "use strict";

  var M = window.MortgageCalc;
  if (!M) return;

  var $ = function (id) { return document.getElementById(id); };
  var usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  var usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function compact(n) {
    var a = Math.abs(n);
    if (a >= 1e6) return "$" + (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
    if (a >= 1e3) return "$" + Math.round(n / 1e3) + "K";
    return "$" + Math.round(n);
  }
  function monthName(y, m0) { return M.monthLabel(y, m0); }

  var state = { view: "year", lastSim: null, lastBase: null, lastInput: null };

  function v(id, d) { var el = $(id); return el ? M.num(el.value, d) : d; }

  function read() {
    var price = Math.max(0, v("price", 450000));
    var downPct = Math.min(100, Math.max(0, v("down", 20)));
    var loan = Math.max(0, price * (1 - downPct / 100));
    var startVal = ($("start") && $("start").value) || "2026-01";
    var sp = startVal.split("-");
    return {
      price: price,
      downPct: downPct,
      loan: loan,
      rate: v("rate", 6.5),
      years: M.num($("term") ? $("term").value : 30, 30),
      startYear: parseInt(sp[0], 10) || 2026,
      startMonth0: (parseInt(sp[1], 10) || 1) - 1,
      taxRate: v("tax", 1.1),
      insurance: v("ins", 1800),
      pmiRate: v("pmi", 0.5),
      hoa: v("hoa", 0),
      extra: Math.max(0, v("extra", 200)),
      lump: Math.max(0, v("lump", 0)),
      lumpMonth: Math.max(1, Math.round(v("lump-month", 12))),
      refiRate: v("refi-rate", 5.75),
      refiTerm: M.num($("refi-term") ? $("refi-term").value : 30, 30),
      refiCost: Math.max(0, v("refi-cost", 6000))
    };
  }

  function simOptions(p, withExtra) {
    return {
      loan: p.loan, rate: p.rate, years: p.years, homeValue: p.price,
      taxRate: p.taxRate, insurance: p.insurance, pmiRate: p.pmiRate, hoa: p.hoa,
      extraMonthly: withExtra ? p.extra : 0,
      extraOneTime: withExtra ? p.lump : 0,
      oneTimeMonth: p.lumpMonth,
      startYear: p.startYear, startMonth0: p.startMonth0
    };
  }

  /* ---------------------------------------------------------------- chart */
  function drawChart(sim, base) {
    var svg = $("chart");
    if (!svg) return;
    var W = 760, H = 320, L = 62, R = 16, T = 14, B = 36;
    var maxM = Math.max(base.months, sim.months, 1);
    var maxY = Math.max(base.totals.loan, sim.totals.loan, 1) * 1.04;
    var x = function (m) { return L + (m / maxM) * (W - L - R); };
    var y = function (v) { return T + (1 - v / maxY) * (H - T - B); };

    function series(s) {
      var pts = [{ m: 0, v: s.totals.loan }];
      var rows = s.rows;
      var stepM = Math.max(1, Math.round(maxM / 120));
      for (var k = 0; k < rows.length; k += stepM) pts.push({ m: rows[k].m, v: rows[k].balance });
      if (rows.length) pts.push({ m: rows[rows.length - 1].m, v: 0 });
      return pts;
    }
    function path(pts) {
      return pts.map(function (p, i) { return (i ? "L" : "M") + x(p.m).toFixed(1) + "," + y(p.v).toFixed(1); }).join(" ");
    }

    var html = "";
    for (var g = 0; g <= 4; g++) {
      var gv = (maxY / 4) * g;
      var gy = y(gv);
      html += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="#e8eef4"/>';
      html += '<text x="' + (L - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#6b7f90">' + compact(gv) + "</text>";
    }
    var maxYears = Math.ceil(maxM / 12);
    var stepY = Math.max(1, Math.ceil(maxYears / 8));
    for (var yr = 0; yr <= maxYears; yr += stepY) {
      html += '<text x="' + x(yr * 12).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" fill="#6b7f90">' + (yr === 0 ? "start" : yr + "y") + "</text>";
    }

    html += '<path d="' + path(series(base)) + '" fill="none" stroke="#94a3b8" stroke-width="2.2" stroke-dasharray="6 4"/>';
    html += '<path d="' + path(series(sim)) + '" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/>';

    var simEnd = sim.rows.length;
    if (simEnd && simEnd < base.months) {
      html += '<circle cx="' + x(simEnd).toFixed(1) + '" cy="' + y(0).toFixed(1) + '" r="4.5" fill="var(--accent)"/>';
      html += '<text x="' + (x(simEnd) - 10).toFixed(1) + '" y="' + (y(0) - 12).toFixed(1) + '" text-anchor="end" font-size="11" font-weight="700" fill="var(--accent)" stroke="#fff" stroke-width="3" paint-order="stroke">paid off</text>';
    }
    svg.innerHTML = html;
  }

  /* ---------------------------------------------------------------- tables */
  function renderYearTable(sim) {
    $("year-body").innerHTML = sim.yearly.map(function (r) {
      return "<tr><td>" + r.year + "</td><td>" + usd0.format(r.interest) + "</td><td>" + usd0.format(r.principal) +
        "</td><td>" + (r.extra ? usd0.format(r.extra) : "—") + "</td><td>" + (r.pmi ? usd0.format(r.pmi) : "—") +
        "</td><td>" + usd0.format(r.escrow) + "</td><td><b>" + usd0.format(r.endBalance) + "</b></td></tr>";
    }).join("");
    $("t-interest").textContent = usd0.format(sim.totals.interest);
    $("t-principal").textContent = usd0.format(sim.totals.principal);
    $("t-extra").textContent = sim.totals.extra ? usd0.format(sim.totals.extra) : "—";
    $("t-pmi").textContent = sim.totals.pmi ? usd0.format(sim.totals.pmi) : "—";
    $("t-escrow").textContent = usd0.format(sim.totals.escrow);
    $("t-balance").textContent = usd0.format(sim.rows.length ? sim.rows[sim.rows.length - 1].balance : 0);
  }

  function renderMonthTable(sim) {
    $("month-body").innerHTML = sim.rows.map(function (r) {
      return "<tr><td>" + r.m + "</td><td>" + r.label + "</td><td>" + usd0.format(r.payment + r.extra) +
        "</td><td>" + usd0.format(r.interest) + "</td><td>" + usd0.format(r.principal) +
        "</td><td>" + (r.extra ? usd0.format(r.extra) : "—") + "</td><td>" + usd0.format(r.pmi + r.escrow) +
        "</td><td>" + usd0.format(r.balance) + "</td></tr>";
    }).join("");
  }

  function setView(view) {
    state.view = view;
    $("view-year").setAttribute("aria-pressed", view === "year" ? "true" : "false");
    $("view-month").setAttribute("aria-pressed", view === "month" ? "true" : "false");
    $("table-year-wrap").hidden = view !== "year";
    $("table-month-wrap").hidden = view !== "month";
    if (!state.lastSim) return;
    if (view === "month") renderMonthTable(state.lastSim);
    else renderYearTable(state.lastSim);
  }

  /* ---------------------------------------------------------------- update */
  function update() {
    var p = read();
    var sim = M.amortize(simOptions(p, true));
    var base = M.amortize(simOptions(p, false));
    state.lastSim = sim;
    state.lastBase = base;
    state.lastInput = p;

    var ltv = p.price > 0 ? (p.loan / p.price) * 100 : 0;
    $("loan-note").textContent = "Loan " + usd0.format(p.loan) + " · LTV " + ltv.toFixed(1) + "%" +
      (ltv > 80 ? " · PMI applies until the balance reaches " + usd0.format(p.price * 0.8) : " · no PMI at this LTV");

    var first = sim.rows[0] || { pmi: 0, tax: 0, insurance: 0, hoa: 0 };
    $("out-payment").textContent = usd0.format(sim.monthlyTotal);
    $("out-breakdown").textContent =
      usd2.format(sim.basePayment) + " principal + interest · " + usd0.format(first.tax) + " tax · " +
      usd0.format(first.insurance) + " insurance" + (first.pmi ? " · " + usd0.format(first.pmi) + " PMI" : "") +
      (p.hoa ? " · " + usd0.format(p.hoa) + " HOA" : "");

    $("out-loan").textContent = usd0.format(p.loan);
    $("out-interest").textContent = usd0.format(sim.totals.interest);
    $("out-payoff").textContent = sim.payoffLabel;

    var saved = Math.max(0, base.totals.interest - sim.totals.interest);
    $("out-saved").textContent = usd0.format(saved);

    var share = (p.loan + sim.totals.interest) > 0 ? (p.loan / (p.loan + sim.totals.interest)) * 100 : 0;
    $("prin-pct").textContent = share.toFixed(0) + "% of P&I";
    $("prin-bar").style.width = share.toFixed(1) + "%";

    $("cmp-months").textContent = sim.months;
    $("cmp-payoff").textContent = sim.payoffLabel;
    $("base-months").textContent = base.months;
    $("base-payoff").textContent = base.payoffLabel;
    var cut = Math.max(0, base.months - sim.months);
    $("cut-time").textContent = cut;
    $("cut-interest").textContent = usd0.format(saved) + " interest saved";
    $("pay-note").textContent = sim.months < base.months ? "paid off " + cut + " payments early" : "principal, interest & escrow";

    drawChart(sim, base);
    $("chart-note").textContent =
      "Scheduled-only payments finish in " + base.months + " payments (" + base.payoffLabel + "). With " +
      usd0.format(p.extra) + "/mo extra" + (p.lump ? " and " + usd0.format(p.lump) + " at payment " + p.lumpMonth : "") +
      ", the loan closes in " + sim.months + " payments (" + sim.payoffLabel + ") and saves " + usd0.format(saved) + " of interest.";

    /* refinance */
    var r = M.refinance({
      balance: p.loan, currentRate: p.rate, remainingMonths: Math.round(p.years * 12),
      newRate: p.refiRate, newTermYears: p.refiTerm, closingCosts: p.refiCost
    });
    $("refi-payment").textContent = usd2.format(r.newPayment) + " (now " + usd2.format(r.currentPayment) + ")";
    $("refi-save").textContent = (r.monthlySavings >= 0 ? usd2.format(r.monthlySavings) : "−" + usd2.format(Math.abs(r.monthlySavings))) + "/mo";
    $("refi-newint").textContent = usd0.format(r.newInterest) + " vs " + usd0.format(r.remainingInterest) + " left";
    $("refi-lifetime").textContent = (r.lifetimeSaving >= 0 ? "+" : "−") + usd0.format(Math.abs(r.lifetimeSaving));

    if (r.breakevenMonths === null) {
      $("refi-breakeven").textContent = "never — payment does not fall";
    } else {
      var bm = Math.ceil(r.breakevenMonths);
      var bd = M.monthLabel(p.startYear + Math.floor((p.startMonth0 + bm) / 12), (p.startMonth0 + bm) % 12);
      $("refi-breakeven").textContent = bm + " months (" + bd + ")";
      $("refi-note").textContent = "Closing costs " + usd0.format(r.closingCosts) + " ÷ " + usd2.format(r.monthlySavings) + " monthly saving = " + bm + " payments.";
    }
    if (r.breakevenMonths === null) $("refi-note").textContent = "A " + M.num(p.refiRate, 0).toFixed(2) + "% rate on this balance does not lower the payment.";

    var verdict = $("refi-verdict");
    if (r.monthlySavings <= 0) {
      verdict.innerHTML = '<span class="badge badge--bad">Not worth it</span> The new payment is not lower. A refinance costs money; without a payment reduction there is no breakeven to wait for.';
    } else if (r.lifetimeSaving < 0) {
      verdict.innerHTML = '<span class="badge badge--warn">Cheaper per month, dearer overall</span> You pay less each month but about ' + usd0.format(Math.abs(r.lifetimeSaving)) + ' more in total, because the term restarts. Only worth it if monthly cash flow is the real constraint.';
    } else if (r.breakevenMonths <= 48) {
      verdict.innerHTML = '<span class="badge badge--good">Pays back fast</span> Break-even inside four years and about ' + usd0.format(r.lifetimeSaving) + ' cheaper over the life of the loan, after closing costs.';
    } else {
      verdict.innerHTML = '<span class="badge badge--warn">Slow payback</span> Break-even is ' + Math.ceil(r.breakevenMonths) + ' months (' + (r.breakevenMonths / 12).toFixed(1) + ' years). If you sell or refinance before then, you lose money on the deal.';
    }

    /* schedule */
    setView(state.view);
    $("sched-cap").textContent =
      sim.months + " payments from " + (sim.rows[0] ? sim.rows[0].label : "—") + " to " + sim.payoffLabel +
      ". Interest over the life of the loan " + usd0.format(sim.totals.interest) +
      "; total cost including escrow " + usd0.format(sim.totals.cost) + ".";

    window.__lastSummary =
      "Mortgage summary\n" +
      "Loan " + usd0.format(p.loan) + " at " + p.rate + "% for " + p.years + " years (" + usd0.format(p.price) + " home, " + p.downPct + "% down)\n" +
      "Monthly payment " + usd0.format(sim.monthlyTotal) + " (P&I " + usd2.format(sim.basePayment) + ")\n" +
      "Payoff " + sim.payoffLabel + " after " + sim.months + " payments, total interest " + usd0.format(sim.totals.interest) + "\n" +
      "Extra " + usd0.format(p.extra) + "/mo saves " + usd0.format(saved) + " and " + cut + " payments\n" +
      "Refinance at " + p.refiRate + "%: payment " + usd2.format(r.newPayment) + ", breakeven " +
      (r.breakevenMonths === null ? "n/a" : Math.ceil(r.breakevenMonths) + " months");
  }

  /* ---------------------------------------------------------------- csv */
  function downloadCsv() {
    var sim = state.lastSim;
    if (!sim) return;
    var lines = ["Payment,Date,Payment amount,Interest,Principal,Extra principal,PMI,Tax,Insurance,HOA,Remaining balance"];
    sim.rows.forEach(function (r) {
      lines.push([r.m, r.label, (r.payment + r.extra).toFixed(2), r.interest.toFixed(2), r.principal.toFixed(2),
        r.extra.toFixed(2), r.pmi.toFixed(2), r.tax.toFixed(2), r.insurance.toFixed(2), r.hoa.toFixed(2), r.balance.toFixed(2)].join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "mortgage-amortization.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast("CSV downloaded");
  }

  /* ---------------------------------------------------------------- wiring */
  var raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; try { update(); } catch (e) { console.error(e); } });
  }

  ["price", "down", "rate", "start", "tax", "ins", "pmi", "hoa", "extra", "lump", "lump-month", "refi-rate", "refi-cost"].forEach(function (id) {
    var el = $(id);
    if (el) el.addEventListener("input", schedule);
  });
  ["term", "refi-term"].forEach(function (id) {
    var el = $(id);
    if (el) el.addEventListener("change", update);
  });

  $("view-year").addEventListener("click", function () { setView("year"); });
  $("view-month").addEventListener("click", function () { setView("month"); });
  $("csv-btn").addEventListener("click", downloadCsv);

  ["price", "ins", "lump", "refi-cost"].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("blur", function () {
      el.value = M.num(el.value, 0).toLocaleString("en-US");
      update();
    });
  });

  var copyBtn = $("copy-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var text = window.__lastSummary || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast("Summary copied"); }, function () { legacyCopy(text); });
      } else { legacyCopy(text); }
    });
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    toast("Summary copied");
  }

  var toastEl;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove("is-on"); }, 1800);
  }

  update();
})();
