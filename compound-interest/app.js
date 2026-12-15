/* ToolDeck — Compound Interest, DRIP & FIRE calculator · UI layer */
(function () {
  "use strict";

  var C = window.CICalc;
  if (!C) return;

  var $ = function (id) { return document.getElementById(id); };
  var usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  var pct1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "") + "%"; };

  function compact(n) {
    var a = Math.abs(n);
    if (a >= 1e9) return "$" + (n / 1e9).toFixed(a >= 1e10 ? 0 : 2).replace(/\.?0+$/, "") + "B";
    if (a >= 1e6) return "$" + (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
    if (a >= 1e3) return "$" + Math.round(n / 1e3) + "K";
    return "$" + Math.round(n);
  }

  var state = { timing: "end" };

  function val(id, d) {
    var el = $(id);
    return el ? C.num(el.value, d) : d;
  }

  function read() {
    return {
      initial: Math.max(0, val("initial", 10000)),
      monthly: Math.max(0, val("monthly", 500)),
      years: Math.min(50, Math.max(1, Math.round(val("years", 20)))),
      annualReturn: val("ret", 5),
      dividend: Math.max(0, val("div", 2)),
      fee: val("fee", 0.05),
      inflation: val("infl", 2.5),
      reinvest: $("reinvest").checked,
      timing: state.timing,
      spend: Math.max(0, val("spend", 60000)),
      swr: val("swr", 4),
      age: val("age", 35),
      retireAge: val("retire-age", 65)
    };
  }

  /* ---------------------------------------------------------------- chart */
  function drawChart(rows, initial) {
    var svg = $("chart");
    if (!svg) return;
    var W = 760, H = 340, L = 64, R = 18, T = 16, B = 38;
    var n = rows.length;
    if (!n) {
      svg.innerHTML = '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" fill="#6b7f90" font-size="14">Set the horizon to at least 1 year</text>';
      return;
    }
    var pts = [{ year: 0, nominal: initial, real: initial, contrib: initial }];
    for (var i = 0; i < n; i++) {
      pts.push({ year: rows[i].year, nominal: rows[i].endBalance, real: rows[i].endReal, contrib: rows[i].investedCumulative });
    }
    var maxY = 0;
    pts.forEach(function (p) { if (p.nominal > maxY) maxY = p.nominal; });
    maxY = maxY <= 0 ? 1 : maxY * 1.04;
    var maxX = pts[pts.length - 1].year || 1;
    var x = function (yr) { return L + (yr / maxX) * (W - L - R); };
    var y = function (v) { return T + (1 - v / maxY) * (H - T - B); };

    var line = function (key) {
      return pts.map(function (p, idx) { return (idx ? "L" : "M") + x(p.year).toFixed(1) + "," + y(p[key]).toFixed(1); }).join(" ");
    };
    var area = line("nominal") + " L" + x(maxX).toFixed(1) + "," + y(0) + " L" + x(0) + "," + y(0) + " Z";

    var html = "";
    var ticks = 4;
    for (var g = 0; g <= ticks; g++) {
      var gv = (maxY / ticks) * g;
      var gy = y(gv);
      html += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="#e8eef4" stroke-width="1"/>';
      html += '<text x="' + (L - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#6b7f90">' + compact(gv) + "</text>";
    }

    var step = Math.max(1, Math.ceil(maxX / 8));
    for (var yr = 0; yr <= maxX; yr += step) {
      html += '<text x="' + x(yr).toFixed(1) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="11" fill="#6b7f90">' + (yr === 0 ? "now" : yr + "y") + "</text>";
    }

    html += '<path d="' + area + '" fill="var(--accent)" opacity="0.14"/>';
    html += '<path d="' + line("contrib") + '" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="5 4"/>';
    html += '<path d="' + line("real") + '" fill="none" stroke="#c2410c" stroke-width="2" stroke-dasharray="6 4"/>';
    html += '<path d="' + line("nominal") + '" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/>';

    var last = pts[pts.length - 1];
    html += '<circle cx="' + x(last.year).toFixed(1) + '" cy="' + y(last.nominal).toFixed(1) + '" r="4.5" fill="var(--accent)"/>';
    var anchor = x(last.year) > W - 120 ? "end" : "start";
    var tx = anchor === "end" ? x(last.year) - 8 : x(last.year) + 8;
    html += '<text x="' + tx.toFixed(1) + '" y="' + (y(last.nominal) - 10).toFixed(1) + '" text-anchor="' + anchor + '" font-size="12" font-weight="700" fill="var(--accent)">' + compact(last.nominal) + "</text>";

    svg.innerHTML = html;
  }

  /* ---------------------------------------------------------------- update */
  function update() {
    var p = read();
    $("years-val").textContent = p.years + " yr";

    var sim = C.simulate(p);
    var t = sim.totals;
    var totalAnnual = p.reinvest
      ? ((1 + sim.netAnnual / 100) * (1 + p.dividend / 100) - 1) * 100
      : sim.netAnnual;

    $("out-end").textContent = usd0.format(t.ending);
    $("horizon-note").textContent = "after " + p.years + (p.years === 1 ? " year" : " years");
    $("out-sub").textContent =
      usd0.format(p.initial) + " today + " + usd0.format(p.monthly) + "/mo for " + p.years +
      " yr at " + pct1(totalAnnual) + " total return" + (p.reinvest ? " (dividends reinvested)" : " (dividends paid out)");

    $("out-contrib").textContent = usd0.format(t.contributed);
    $("out-gain").textContent = usd0.format(t.gain);
    $("out-real").textContent = usd0.format(t.realEnding);
    $("out-income").innerHTML = usd0.format(t.incomeAnnual) + "<small>/yr</small>";

    var shareContrib = t.ending > 0 ? (t.contributed / t.ending) * 100 : 0;
    var shareGain = t.ending > 0 ? (t.gain / t.ending) * 100 : 0;
    $("bar-contrib").style.width = shareContrib.toFixed(1) + "%";
    $("bar-gain").style.width = shareGain.toFixed(1) + "%";
    $("bar-contrib-label").textContent = pct1(shareContrib) + " · " + usd0.format(t.contributed);
    $("bar-gain-label").textContent = pct1(shareGain) + " · " + usd0.format(t.gain);

    $("rate-note").textContent =
      "Monthly rate " + (sim.monthlyRate * 100).toFixed(4) + "% · growth after fees " + pct1(sim.netAnnual) +
      " · total return with dividends " + pct1(totalAnnual) + "/yr.";

    drawChart(sim.rows, p.initial);
    $("chart-note").textContent =
      "Nominal balance reaches " + usd0.format(t.ending) + " while the same money is worth " + usd0.format(t.realEnding) +
      " in today's dollars at " + pct1(p.inflation) + " inflation.";

    /* FIRE */
    var fire = C.fireNumber(p.spend, p.swr);
    $("out-fire").textContent = usd0.format(fire);
    $("fire-sub").textContent =
      (Math.round((100 / p.swr) * 10) / 10) + "× your " + usd0.format(p.spend) + " of annual spending at a " + pct1(p.swr) + " withdrawal rate";
    var prog = fire > 0 ? (t.ending / fire) * 100 : 0;
    $("fire-pct").textContent = pct1(prog) + " at year " + p.years;
    $("fire-bar").style.width = Math.min(100, prog).toFixed(1) + "%";

    var longRun = C.simulate({
      initial: p.initial, monthly: p.monthly, years: 80, annualReturn: p.annualReturn,
      dividend: p.dividend, fee: p.fee, inflation: p.inflation, reinvest: p.reinvest, timing: p.timing
    });
    var months = C.monthsToTarget(longRun, fire);
    if (months === null) {
      $("fire-years").textContent = "Not within 80 years";
      $("fire-date").textContent = "—";
    } else {
      var yrs = months / 12;
      $("fire-years").textContent = months === 0 ? "Already there" : (Math.round(yrs * 10) / 10) + " years (" + Math.floor(months / 12) + "y " + (months % 12) + "m)";
      var d = new Date();
      d.setMonth(d.getMonth() + months);
      $("fire-date").textContent = months === 0 ? "today" : d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }

    var yearsToRetire = Math.max(0, p.retireAge - p.age);
    var coast = C.coastNumber(fire, yearsToRetire, p.annualReturn, p.fee);
    if (isFinite(coast)) {
      var tag = p.initial >= coast ? "✓ already covered by your starting balance" : "you need " + usd0.format(Math.max(0, coast - p.initial)) + " more than your starting balance";
      $("coast-num").innerHTML = usd0.format(coast) + "<small>" + tag + "</small>";
    } else {
      $("coast-num").textContent = "—";
    }

    /* income ladder */
    var inc = sim.rows.filter(function (r, i) {
      return r.year % 5 === 0 || i === sim.rows.length - 1;
    });
    $("income-body").innerHTML = inc.map(function (r) {
      return "<tr><td>Year " + r.year + "</td><td>" + usd0.format(r.endBalance) + "</td><td>" + usd0.format(r.incomeForward) +
        "</td><td>" + usd0.format(r.incomeForward / 12) + "</td></tr>";
    }).join("") || '<tr><td colspan="4">—</td></tr>';

    $("div-total").textContent = usd0.format(t.dividends) + (p.reinvest ? "" : " (paid as cash)");
    $("rule72").textContent = totalAnnual > 0 ? (Math.round(C.ruleOf72(totalAnnual) * 10) / 10) + " years" : "—";
    $("eff-return").textContent = pct1(totalAnnual) + "/yr";

    /* year table */
    $("year-body").innerHTML = sim.rows.map(function (r) {
      return "<tr><td>" + r.year + "</td><td>" + usd0.format(r.contributions) + "</td><td>" + usd0.format(r.growth) +
        "</td><td>" + usd0.format(r.dividends) + "</td><td><b>" + usd0.format(r.endBalance) + "</b></td><td>" +
        usd0.format(r.endReal) + "</td><td>" + usd0.format(r.incomeForward) + "</td></tr>";
    }).join("");

    $("foot-contrib").textContent = usd0.format(t.contributed);
    $("foot-growth").textContent = usd0.format(t.growth);
    $("foot-div").textContent = usd0.format(t.dividends);
    $("foot-end").textContent = usd0.format(t.ending);
    $("foot-real").textContent = usd0.format(t.realEnding);
    $("table-cap").textContent = (p.reinvest ? "Dividends are reinvested and then compound." : "Dividends are taken as cash and are not compounded.") +
      " Growth and dividends are pre-tax; one contribution per month, monthly compounding.";

    /* sensitivity */
    var horizons = [5, 10, 20, 30, 40].filter(function (h) { return h <= 50; });
    var rates = [3, 4, 5, 6, 7, 8, 10];
    var matrix = C.sensitivity(p, rates, horizons);
    $("sens-body").innerHTML = matrix.map(function (row) {
      var cells = row.cells.map(function (v, j) {
        var isCur = Math.abs(rates[j] - p.annualReturn) < 0.05;
        return '<td' + (isCur ? ' style="background:var(--accent-soft);font-weight:800;color:var(--accent)"' : "") + ">" + compact(v) + "</td>";
      }).join("");
      return "<tr><td>" + row.years + " yr" + (row.years === p.years ? " (current)" : "") + "</td>" + cells + "</tr>";
    }).join("");

    window.__lastSummary =
      "Compound interest projection\n" +
      "Start " + usd0.format(p.initial) + " + " + usd0.format(p.monthly) + "/mo for " + p.years + " years\n" +
      "Growth " + pct1(sim.netAnnual) + "/yr, dividend " + pct1(p.dividend) + "/yr" + (p.reinvest ? " reinvested" : " as cash") + "\n" +
      "Balance " + usd0.format(t.ending) + " (" + usd0.format(t.realEnding) + " in today's dollars)\n" +
      "Contributed " + usd0.format(t.contributed) + ", growth " + usd0.format(t.gain) + ", dividend income " + usd0.format(t.incomeAnnual) + "/yr\n" +
      "FIRE number " + usd0.format(fire) + " at " + pct1(p.swr) + " withdrawal";
  }

  /* ---------------------------------------------------------------- wiring */
  function schedule() {
    if (state.raf) return;
    state.raf = requestAnimationFrame(function () { state.raf = 0; try { update(); } catch (e) { console.error(e); } });
  }

  ["initial", "monthly", "years", "ret", "div", "fee", "infl", "spend", "swr", "age", "retire-age"].forEach(function (id) {
    var el = $(id);
    if (el) el.addEventListener("input", schedule);
  });
  var rv = $("reinvest");
  if (rv) rv.addEventListener("change", update);

  $("timing-end").addEventListener("click", function () {
    state.timing = "end";
    $("timing-end").setAttribute("aria-pressed", "true");
    $("timing-start").setAttribute("aria-pressed", "false");
    update();
  });
  $("timing-start").addEventListener("click", function () {
    state.timing = "start";
    $("timing-start").setAttribute("aria-pressed", "true");
    $("timing-end").setAttribute("aria-pressed", "false");
    update();
  });

  /* money fields: tidy the display on blur */
  ["initial", "monthly", "spend"].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener("blur", function () {
      var v = C.num(el.value, 0);
      el.value = v.toLocaleString("en-US");
      update();
    });
  });

  var copyBtn = $("copy-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var text = window.__lastSummary || "";
      var done = function () { toast("Summary copied"); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else { fallbackCopy(text, done); }
    });
  }

  function fallbackCopy(text, cb) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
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
