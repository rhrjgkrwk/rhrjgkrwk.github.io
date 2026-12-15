/* ToolDeck — AI & developer SaaS directory · UI layer */
(function () {
  "use strict";

  var DATA = window.STACK_DATA || [];
  var CATS = window.STACK_CATEGORIES || ["All"];
  var $ = function (id) { return document.getElementById(id); };

  var state = { q: "", cat: "All", sort: "price", onlyFree: false, stack: {} };

  function money(n) {
    if (n === null || n === undefined) return "See vendor";
    var s = n % 1 === 0 ? String(n) : n.toFixed(2);
    return "$" + s;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }
  function verifiedLabel(v) {
    if (!v) return '<span class="badge badge--muted">price not verified</span>';
    var parts = v.split("-");
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return '<span class="badge badge--good">✓ checked ' + Number(parts[2]) + " " + months[Number(parts[1]) - 1] + " " + parts[0] + "</span>";
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = DATA.filter(function (t) {
      if (state.cat !== "All" && t.category !== state.cat) return false;
      if (state.onlyFree && !t.freeTier) return false;
      if (!q) return true;
      var hay = [t.name, t.tagline, t.bestFor, t.category, t.note, t.freeTier].join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    list.sort(function (a, b) {
      if (state.sort === "name") return a.name.localeCompare(b.name);
      if (state.sort === "category") return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      var pa = a.fromPrice === null ? Infinity : a.fromPrice;
      var pb = b.fromPrice === null ? Infinity : b.fromPrice;
      if (pa === pb) return a.name.localeCompare(b.name);
      return pa - pb;
    });
    return list;
  }

  function renderChips() {
    $("chips").innerHTML = CATS.map(function (c) {
      return '<button type="button" class="chip" data-cat="' + esc(c) + '" aria-pressed="' + (state.cat === c ? "true" : "false") + '">' + esc(c) + "</button>";
    }).join("");
  }

  function renderCards() {
    var list = filtered();
    $("list-heading").textContent = state.cat === "All" ? "All tools" : state.cat + " tools";
    $("list-sub").textContent = list.length + " of " + DATA.length + " tools" + (state.q ? " matching “" + state.q + "”" : "") + (state.onlyFree ? " · free tier only" : "");

    if (!list.length) {
      $("cards").innerHTML = '<div class="card" style="grid-column:1/-1"><p style="margin:0">No tool matches that search. Clear the filters to see all ' + DATA.length + ".</p></div>";
      return;
    }

    $("cards").innerHTML = list.map(function (t) {
      var inStack = !!state.stack[t.id];
      var plans = t.plans.map(function (p) {
        return "<li><span>" + esc(p[0]) + "</span><span>" + esc(p[1]) + "</span></li>";
      }).join("");
      var priceBlock = t.fromPrice === null
        ? '<span class="stack-price">See vendor</span>'
        : '<span class="stack-price">' + money(t.fromPrice) + '<small>/mo</small></span>';
      return '<article class="card stack-card">' +
        '<div class="stack-head"><h3>' + esc(t.name) + "</h3>" + priceBlock + "</div>" +
        '<p class="stack-tag">' + esc(t.tagline) + "</p>" +
        '<div class="stack-badges"><span class="badge badge--accent">' + esc(t.category) + "</span>" + verifiedLabel(t.verified) + "</div>" +
        '<p class="stack-best"><b>Best for:</b> ' + esc(t.bestFor) + "</p>" +
        '<p class="stack-free"><b>Free tier:</b> ' + esc(t.freeTier || "No free tier") + "</p>" +
        '<ul class="kv-list stack-plans">' + plans + "</ul>" +
        '<p class="chart-note" style="margin:6px 0 0">' + esc(t.note) + "</p>" +
        '<div class="btn-row" style="margin-top:12px">' +
        '<button type="button" class="btn btn--sm ' + (inStack ? "" : "btn--ghost") + '" data-stack="' + t.id + '">' + (inStack ? "✓ In stack" : "Add to stack") + "</button>" +
        '<a class="btn btn--sm btn--ghost" href="' + t.url + '" target="_blank" rel="noopener nofollow">Vendor page</a>' +
        "</div></article>";
    }).join("");
  }

  function renderTable() {
    var list = filtered();
    $("table-body").innerHTML = list.map(function (t) {
      return "<tr><td><b>" + esc(t.name) + "</b></td><td>" + esc(t.category) + "</td><td class=\"l\" style=\"text-align:left;white-space:normal\">" +
        esc(t.freeTier || "—") + "</td><td>" + (t.fromPrice === null ? '<span class="badge badge--muted">see vendor</span>' : money(t.fromPrice) + "/mo") +
        "</td><td class=\"l\" style=\"text-align:left\">" + esc(t.stackPlan || "—") + "</td><td>" +
        (t.verified ? '<span class="badge badge--good">✓</span> ' + t.verified : '<span class="badge badge--muted">—</span>') + "</td></tr>";
    }).join("");
  }

  function updateStack() {
    var chosen = DATA.filter(function (t) { return state.stack[t.id]; });
    var priced = chosen.filter(function (t) { return t.fromPrice !== null; });
    var total = priced.reduce(function (s, t) { return s + t.fromPrice; }, 0);
    $("stack-month").textContent = money(total);
    $("stack-year").textContent = money(Math.round(total * 12));
    $("stack-priced").textContent = priced.length;
    $("stack-count").textContent = chosen.length
      ? chosen.length + " selected · " + chosen.map(function (t) { return t.name; }).join(", ")
      : "nothing selected";
    $("stack-note").textContent = chosen.length
      ? (chosen.length - priced.length) > 0
        ? priced.length + " of " + chosen.length + " have a published monthly price; the rest quote on their vendor page."
        : "Total of the cheapest paid plans at monthly billing. Annual billing is usually 15–35% cheaper but locks the money up for a year."
      : "Tick “Add to stack” on a card to total what the paid plans would cost.";
  }

  function renderAll() {
    renderChips();
    renderCards();
    renderTable();
    updateStack();
  }

  $("q").addEventListener("input", function () { state.q = this.value; renderCards(); renderTable(); });
  $("sort").addEventListener("change", function () { state.sort = this.value; renderCards(); renderTable(); });
  $("only-free").addEventListener("change", function () { state.onlyFree = this.checked; renderCards(); renderTable(); });
  $("chips").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-cat]");
    if (!btn) return;
    state.cat = btn.getAttribute("data-cat");
    renderAll();
  });
  $("cards").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-stack]");
    if (!btn) return;
    var id = btn.getAttribute("data-stack");
    if (state.stack[id]) delete state.stack[id];
    else state.stack[id] = true;
    renderCards();
    updateStack();
  });
  $("clear-stack").addEventListener("click", function () {
    state.stack = {};
    renderCards();
    updateStack();
  });

  renderAll();
})();
