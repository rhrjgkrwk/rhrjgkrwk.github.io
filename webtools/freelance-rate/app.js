/* ToolDeck — Freelance rate & SaaS margin · UI layer */
(function () {
  "use strict";

  var F = window.FreelanceCalc;
  if (!F) return;

  var $ = function (id) { return document.getElementById(id); };
  var usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  var usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var pct1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "") + "%"; };

  function v(id, d) { var el = $(id); return el ? F.num(el.value, d) : d; }

  function readPlan() {
    return {
      takeHome: Math.max(0, v("takehome", 90000)),
      taxRate: v("tax", 30),
      expenses: Math.max(0, v("expenses", 12000)),
      retirement: Math.max(0, v("retirement", 0)),
      weeks: v("weeks", 46),
      hoursWeek: v("hours", 40),
      billableShare: v("billable", 65),
      platformFee: v("platform", 0),
      buffer: v("buffer", 10)
    };
  }

  function readSaas() {
    return {
      mrr: Math.max(0, v("mrr", 4900)),
      customers: Math.max(1, v("customers", 100)),
      cogs: Math.max(0, v("cogs", 8)),
      support: Math.max(0, v("support", 4)),
      processing: v("processing", 2.9),
      fixed: Math.max(0, v("fixed", 1500)),
      churn: v("churn", 3),
      cac: Math.max(0, v("cac", 300)),
      targetMargin: v("target-margin", 80)
    };
  }

  function update() {
    var p = readPlan();
    var plan = F.ratePlan(p);

    $("billable-val").textContent = Math.round(p.billableShare) + "%";
    $("hours-note").textContent =
      plan.billableHoursWeek.toFixed(1) + " billable hours a week · " + Math.round(plan.billableHoursYear) +
      " a year · " + Math.round(plan.overheadHoursYear) + " hours of selling, admin and gaps.";

    $("out-rate").textContent = usd0.format(plan.quoteRate);
    $("out-sub").textContent =
      usd0.format(p.takeHome) + " take-home needs " + usd0.format(plan.revenueTarget) + " of revenue at " +
      Math.round(plan.billableHoursYear) + " billable hours" + (p.platformFee ? " including a " + pct1(p.platformFee) + " platform fee" : "") + ".";

    $("out-hours").innerHTML = Math.round(plan.billableHoursYear).toLocaleString("en-US") + "<small>/yr</small>";
    $("out-day").textContent = usd0.format(plan.dayRate);
    $("out-month").textContent = usd0.format(plan.monthRate);
    $("out-keep").textContent = usd0.format(plan.keepPerHour);

    $("rev-label").textContent = usd0.format(plan.revenueTarget);
    $("exp-label").textContent = usd0.format(plan.expenses);
    $("tax-label").textContent = usd0.format(plan.taxOwed);
    $("net-label").textContent = usd0.format(p.takeHome);
    var base = plan.revenueTarget || 1;
    $("exp-bar").style.width = Math.min(100, (plan.expenses / base) * 100).toFixed(1) + "%";
    $("tax-bar").style.width = Math.min(100, (plan.taxOwed / base) * 100).toFixed(1) + "%";
    $("net-bar").style.width = Math.min(100, ((p.takeHome + p.retirement) / base) * 100).toFixed(1) + "%";

    /* project quote */
    var hours = Math.max(0, v("proj-hours", 40));
    var pbuf = v("proj-buffer", 15);
    var price = F.projectPrice(hours, plan.quoteRate, pbuf);
    $("out-proj").textContent = usd0.format(price);
    $("proj-sub").textContent = hours + " hours × " + usd0.format(plan.quoteRate) + "/hr + " + pct1(pbuf) + " buffer · " +
      usd0.format(hours * plan.quoteRate) + " at rate";

    /* ladder */
    var rates = [40, 60, 80, 100, 125, 150, 200, 250];
    var rows = F.rateLadder(plan, rates);
    $("ladder-body").innerHTML = rows.map(function (r) {
      var isTarget = Math.abs(r.rate - plan.quoteRate) < 12;
      var tag = r.takeHome >= p.takeHome ? '<span class="badge badge--good">hits target</span>' : '<span class="badge badge--muted">below target</span>';
      return "<tr" + (isTarget ? ' style="background:var(--accent-soft)"' : "") + "><td>$" + r.rate + "/hr" + (isTarget ? " ←" : "") +
        "</td><td>" + usd0.format(r.revenue) + "</td><td>" + usd0.format(r.takeHome) + "</td><td>" +
        usd0.format(r.perBillableHour) + "</td><td>" + tag + "</td></tr>";
    }).join("");
    $("ladder-cap").textContent =
      "Based on " + Math.round(plan.billableHoursYear) + " billable hours, " + usd0.format(plan.expenses) +
      " of expenses and a " + pct1(p.taxRate) + " effective tax rate.";

    /* SaaS */
    var s = readSaas();
    var m = F.saasMetrics(s);
    $("out-gm").textContent = pct1(m.grossMargin);
    $("saas-arr").textContent = usd0.format(m.arr) + " ARR";
    $("out-arpu").textContent = "ARPU " + usd2.format(m.arpu) + " · variable cost " + usd2.format(m.variableCost) +
      " per customer (" + usd2.format(m.processing) + " of it payment processing)";
    $("out-gppc").textContent = usd2.format(m.grossProfitPerCustomer) + "/mo";
    $("out-ltv").textContent = usd0.format(m.ltv) + " (" + Math.round(m.lifetimeMonths) + " mo)";
    $("out-payback").textContent = isFinite(m.paybackMonths) ? (Math.round(m.paybackMonths * 10) / 10) + " months" : "never";
    $("out-ltvcac").textContent = isFinite(m.ltvCac) ? (Math.round(m.ltvCac * 10) / 10) + " : 1" : "—";
    $("out-breakeven").textContent = isFinite(m.breakEvenCustomers) ? m.breakEvenCustomers + " customers" : "not with this margin";
    $("out-floor").textContent = isFinite(m.priceFloor) ? usd2.format(m.priceFloor) + "/mo" : "—";
    $("out-net").textContent = usd0.format(m.netAfterFixed) + "/mo";
    $("saas-note").textContent =
      "You have " + Math.round(s.customers) + " customers paying " + usd2.format(m.arpu) + " on average; " +
      "gross profit " + usd0.format(m.monthlyGrossProfit) + "/mo before fixed costs.";

    var verdict = $("saas-verdict");
    if (m.grossProfitPerCustomer <= 0) {
      verdict.innerHTML = '<span class="badge badge--bad">Losing money per customer</span> Variable cost exceeds price. Raise the price or cut hosting and support cost before adding customers.';
    } else if (!isFinite(m.paybackMonths) || m.ltvCac < 1) {
      verdict.innerHTML = '<span class="badge badge--bad">CAC is not recovered</span> Each customer costs more to acquire than the gross profit it returns. At this churn, paid acquisition destroys cash.';
    } else if (m.ltvCac < 3) {
      verdict.innerHTML = '<span class="badge badge--warn">Thin LTV:CAC</span> Below the 3:1 rule of thumb. Reduce churn or CAC before scaling spend.';
    } else if (m.paybackMonths > 18) {
      verdict.innerHTML = '<span class="badge badge--warn">Slow payback</span> LTV:CAC is fine, but ' + Math.round(m.paybackMonths) + ' months to recover CAC strains cash. Annual billing or faster onboarding helps.';
    } else {
      verdict.innerHTML = '<span class="badge badge--good">Healthy</span> ' + (Math.round(m.ltvCac * 10) / 10) + ':1 LTV:CAC with ' + Math.round(m.paybackMonths) + '-month payback — worth spending more on acquisition.';
    }

    window.__lastSummary =
      "Freelance rate plan\n" +
      "Target take-home " + usd0.format(p.takeHome) + " after " + pct1(p.taxRate) + " tax\n" +
      "Billable hours " + Math.round(plan.billableHoursYear) + "/yr (" + pct1(p.billableShare) + " of " + p.weeks + " weeks × " + p.hoursWeek + "h)\n" +
      "Revenue target " + usd0.format(plan.revenueTarget) + "\n" +
      "Hourly " + usd0.format(plan.quoteRate) + " · day " + usd0.format(plan.dayRate) + " · month " + usd0.format(plan.monthRate) + "\n" +
      "SaaS: ARPU " + usd2.format(m.arpu) + ", gross margin " + pct1(m.grossMargin) + ", LTV " + usd0.format(m.ltv) +
      ", CAC payback " + (Math.round(m.paybackMonths * 10) / 10) + " mo, breakeven " + m.breakEvenCustomers + " customers";
  }

  var raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; try { update(); } catch (e) { console.error(e); } });
  }

  ["takehome", "tax", "expenses", "retirement", "weeks", "hours", "billable", "platform", "buffer",
    "proj-hours", "proj-buffer", "mrr", "customers", "cogs", "support", "processing", "fixed", "churn", "cac", "target-margin"
  ].forEach(function (id) {
    var el = $(id);
    if (el) el.addEventListener("input", schedule);
  });

  ["takehome", "expenses", "retirement", "mrr", "fixed", "cac"].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("blur", function () {
      el.value = F.num(el.value, 0).toLocaleString("en-US");
      update();
    });
  });

  var copyBtn = $("copy-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var text = window.__lastSummary || "";
      var done = function () { toast("Summary copied"); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text, done); });
      } else { legacyCopy(text, done); }
    });
  }
  function legacyCopy(text, cb) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    cb();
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
