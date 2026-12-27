/* LoodaTools · w2-vs-1099-cost · view layer */
(function () {
  "use strict";
  var E = window.LoodaW2;
  var $ = function (id) { return document.getElementById(id); };
  var money = E.money, money2 = E.money2, pct = E.pct;
  var last = null;
  var mode = "annual";

  function radioValue(name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }
  function setRadio(name, v) {
    var el = document.querySelector('input[name="' + name + '"][value="' + v + '"]');
    if (el) el.checked = true;
  }
  function n(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : 0; }

  function readInputs() {
    return {
      year: +radioValue("year") || 2027, mode: mode, state: $("state").value,
      salary: n("salary"), empHourly: n("empHourly"), empHours: n("empHours"),
      contractorRate: n("contractorRate"), contractorHours: n("contractorHours"),
      healthPct: n("healthPct"), match401k: n("match401k"), ptoDays: n("ptoDays"),
      workersComp: n("workersComp"), adminPct: n("adminPct"), otherPct: n("otherPct"),
      contractorAdminPct: n("contractorAdminPct"),
      customSutaRate: n("customSutaRate"), customSutaBase: n("customSutaBase")
    };
  }

  function toast(msg) {
    var t = $("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  function render() {
    var inp = readInputs();
    var r = last = E.compute(inp);

    $("customSutaRow").hidden = inp.state !== "CUSTOM";
    $("sutaHint").textContent = inp.state === "CUSTOM"
      ? "Enter the rate and wage base from your state's rate notice."
      : r.state.name + ": " + r.state.rate + "% on the first " + money(r.state.base) + " of each employee's wages. " + r.state.note;

    $("verdictBig").textContent = r.cheaper === "wash"
      ? "It's a wash — both cost about the same."
      : (r.cheaper === "contractor" ? "The 1099 contractor is cheaper" : "The W-2 employee is cheaper") +
        " by " + money(Math.abs(r.diff)) + " a year.";
    $("verdictBig").className = "big " + (r.cheaper === "contractor" ? "pos" : "neg");
    $("verdictSub").textContent =
      "W-2 true cost " + money(r.w2Total) + " (" + r.loadPct.toFixed(1) + "% on top of " + money(r.salary) +
      ") vs 1099 spend " + money(r.contractor.total) + " at " + money2(r.contractor.rate) + "/hr × " +
      r.contractor.hours.toLocaleString() + " hrs. A contractor stays cost-neutral up to " +
      money2(r.breakEvenRate) + "/hr, a " + r.multiplier.toFixed(2) + "x multiplier on " +
      money2(r.empHourly) + "/hr.";

    $("kW2").textContent = money(r.w2Total);
    $("kW2Sub").textContent = pct(r.loadPct / 100, 1) + " load on salary";
    $("k1099").textContent = money(r.contractor.total);
    $("k1099Sub").textContent = r.contractor.admin ? money2(r.contractor.rate) + "/hr + agency fee" : money2(r.contractor.rate) + "/hr";
    $("kBe").textContent = money2(r.breakEvenRate);
    $("kMult").textContent = r.multiplier.toFixed(2) + "x";

    var box = $("alerts");
    box.innerHTML = "";
    var notes = [];
    if (r.cheaper === "contractor") {
      notes.push({ kind: "info", text: "The contractor is cheaper here, but by " + money(Math.abs(r.diff)) +
        " — less than the " + money(r.parts.health) + " of health insurance alone. Re-run it if the contract runs past a renewal." });
    } else if (r.cheaper === "w2") {
      notes.push({ kind: "info", text: "The W-2 employee is cheaper once benefits are counted. The gap is " +
        money(Math.abs(r.diff)) + ", about " + pct(Math.abs(r.diff) / Math.max(1, r.contractor.total), 1) + " of the contractor spend." });
    }
    if (r.parts.futa > 42.5) {
      notes.push({ kind: "warn", text: "Federal unemployment tax is " + money(r.parts.futa) +
        " rather than the " + money(42) + " the 0.6% rule of thumb suggests: this state is on the federal " +
        "credit-reduction list for " + r.input.year + ", so part of the 5.4% credit is lost (Form 940 Schedule A)." });
    }
    notes.push({ kind: "info", text: "Cost per productive hour: " + money2(r.effPerProductiveHour) +
      " against the nominal " + money2(r.empHourly) + ", because " + r.input.ptoDays + " PTO days leave " +
      r.productiveHours.toLocaleString() + " of the " + r.salary + " paid hours with the PTO value of " +
      money(r.ptoValue) + " still inside the salary." });
    notes.forEach(function (w) {
      var d = document.createElement("div");
      d.className = "alert " + w.kind;
      d.innerHTML = '<span class="ico" aria-hidden="true">' + (w.kind === "warn" ? "!" : "i") + "</span><span>" + w.text + "</span>";
      box.appendChild(d);
    });

    var rows = [
      ["Base pay / contractor fees", r.salary, r.contractor.base],
      ["Employer Social Security (6.2%)", r.parts.ss, 0],
      ["Employer Medicare (1.45%)", r.parts.med, 0],
      ["FUTA (6.0% less 5.4% credit + credit reduction)", r.parts.futa, 0],
      ["SUTA — " + r.state.name + " (" + r.state.rate + "% of " + money(r.state.base) + ")", r.parts.suta, 0],
      ["Employment training tax", r.parts.ett, 0],
      ["Health insurance", r.parts.health, 0],
      ["401(k) match", r.parts.match, 0],
      ["Workers' compensation", r.parts.comp, 0],
      ["Payroll and admin overhead", r.parts.admin, r.contractor.admin],
      ["Other employer taxes", r.parts.other, 0]
    ];
    $("tbody").innerHTML = rows.map(function (row) {
      return "<tr><td>" + row[0] + '</td><td class="num">' + (row[1] ? money(row[1]) : "—") +
        '</td><td class="num">' + (row[2] ? money(row[2]) : "—") + "</td></tr>";
    }).join("") +
      '<tr class="total"><td>Total annual cost</td><td class="num">' + money(r.w2Total) +
      '</td><td class="num">' + money(r.contractor.total) + "</td></tr>" +
      "<tr><td>Cost per productive hour</td><td class=\"num\">" + money2(r.effPerProductiveHour) +
      '</td><td class="num">' + money2(r.contractor.total / r.contractor.hours) + "</td></tr>";

    $("ptoNote").textContent = "PTO: " + r.input.ptoDays + " days is about " + money(r.ptoValue) +
      " of paid time off already inside the salary, and it leaves " + r.productiveHours.toLocaleString() +
      " of the " + r.salary + " paid hours productive.";

    $("contractorBody").innerHTML =
      "<tr><td>Contractor fees at the break-even rate</td><td class=\"num\">" + money(r.breakEvenRate * r.contractor.hours) + "</td></tr>" +
      "<tr><td>Self-employment tax the contractor owes on that</td><td class=\"num\">" + money(r.seTaxOnBreakEven) + "</td></tr>" +
      "<tr><td>Employer payroll taxes you avoid</td><td class=\"num\">" + money(r.totalEmployerTaxes) + "</td></tr>" +
      "<tr><td>Rate needed to match the employee's hourly take-home</td><td class=\"num\">" + money2(r.takeHomeEquivalentRate) + "/hr</td></tr>";
    $("contractorNote").textContent = "Self-employment tax is 15.3% of 92.35% of net earnings — about 14.13% of the fee, " +
      "with the Social Security half capped at the wage base. The contractor also funds their own health coverage, retirement and time off.";

    $("stateTitle").textContent = "Unemployment insurance — " + r.state.name;
    $("stateNote").textContent = r.state.note || "Custom rate and wage base from your own rate notice.";

    drawChart(r);
  }

  function drawChart(r) {
    var W = Math.max(316, Math.round($("chartBox").clientWidth || 700));
    var narrow = W < 520;
    var max = Math.max(r.w2Total, r.contractor.total, 1);
    var rowH = narrow ? 54 : 58, H = rowH * 2 + 26;
    var labelW = narrow ? 96 : 130, valW = narrow ? 78 : 110;
    var barMax = W - labelW - valW - 6;
    var label = "W-2 true cost " + money(r.w2Total) + " against 1099 spend " + money(r.contractor.total);
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + label + '">';

    [[0, "W-2 cost", r.w2Total, "#2563eb"], [1, "1099 spend", r.contractor.total, "#0d9488"]].forEach(function (row) {
      var y = row[0] * rowH + 6;
      var w = Math.max(3, row[2] / max * barMax);
      var txt = money(row[2]);
      var fs = narrow ? 12 : 13.5;
      s += '<text x="0" y="' + (y + 16) + '" font-size="' + (narrow ? 11.5 : 12.5) + '" fill="currentColor" opacity=".7">' + row[1] + "</text>";
      s += '<rect x="' + labelW + '" y="' + (y + 4) + '" width="' + w + '" height="' + (narrow ? 24 : 28) + '" rx="6" fill="' + row[3] + '"/>';
      s += '<text x="' + (labelW + w + 6) + '" y="' + (y + 24) + '" font-size="' + fs + '" font-weight="800" fill="currentColor">' + txt + "</text>";
      s += '<text x="' + labelW + '" y="' + (y + (narrow ? 48 : 52)) + '" font-size="' + (narrow ? 10.5 : 11.5) +
        '" fill="currentColor" opacity=".55">' + (row[0] === 0
          ? r.loadPct.toFixed(1) + "% over the " + money(r.salary) + " salary"
          : money2(r.contractor.rate) + "/hr × " + r.contractor.hours.toLocaleString() + " hrs") + "</text>";
    });
    s += "</svg>";
    $("chartBox").innerHTML = s;
  }

  /* ---------------------------------------------------------------- PNG card */
  function roundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fitFont(ctx, text, maxW, size, weight, fam) {
    var s = size;
    do { ctx.font = weight + " " + s + "px " + fam; if (ctx.measureText(text).width <= maxW) return s; s -= 2; } while (s > 14);
    return s;
  }

  function drawCard(r) {
    var c = $("exportCanvas"), g = c.getContext("2d");
    var W = 1080, H = 1350, fam = '-apple-system, "Segoe UI", "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0b1e3f"); grad.addColorStop(1, "#08343a");
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.06)";
    roundRect(g, 56, 56, W - 112, H - 112, 34); g.fill();

    g.fillStyle = "#8fb6ff"; g.font = "700 24px " + fam;
    g.fillText("LOODATOOLS", 92, 128);
    g.fillStyle = "#ffffff"; g.font = "800 52px " + fam;
    g.fillText("W-2 vs 1099", 92, 200);
    g.fillText("true cost", 92, 262);
    g.fillStyle = "#9fc3d8"; g.font = "400 25px " + fam;
    g.fillText("Tax year " + r.input.year + " · " + r.state.name + " · " + money(r.salary) + " salary", 92, 306);

    g.fillStyle = "rgba(255,255,255,.10)";
    roundRect(g, 92, 344, W - 184, 176, 22); g.fill();
    g.fillStyle = "#b8c9ee"; g.font = "600 24px " + fam;
    g.fillText(r.cheaper === "wash" ? "Both options cost about the same"
      : r.cheaper === "contractor" ? "The 1099 contractor is cheaper by" : "The W-2 employee is cheaper by", 120, 388);
    g.fillStyle = "#ffffff"; g.font = "800 78px " + fam;
    g.fillText(money(Math.abs(r.diff)), 120, 476);

    var rows = [
      ["W-2 true cost", money(r.w2Total)],
      ["1099 spend", money(r.contractor.total)],
      ["Employer load on salary", pct(r.loadPct / 100, 1)],
      ["Break-even contractor rate", money2(r.breakEvenRate) + "/hr"],
      ["Break-even multiplier", r.multiplier.toFixed(2) + "x"],
      ["Cost per productive hour", money2(r.effPerProductiveHour)],
      ["Rate to match take-home", money2(r.takeHomeEquivalentRate) + "/hr"]
    ];
    var y = 570;
    rows.forEach(function (row) {
      g.fillStyle = "rgba(255,255,255,.07)";
      roundRect(g, 92, y, W - 184, 74, 16); g.fill();
      g.fillStyle = "#a9bfe0"; g.font = "600 25px " + fam;
      g.fillText(row[0], 120, y + 48);
      var size = fitFont(g, row[1], W - 340, 32, "800", fam);
      g.fillStyle = "#ffffff"; g.font = "800 " + size + "px " + fam;
      g.fillText(row[1], W - 120 - g.measureText(row[1]).width, y + 49);
      y += 86;
    });
    g.fillStyle = "#7f9dc4"; g.font = "400 22px " + fam;
    g.fillText("FICA + FUTA + SUTA on the 2026-2027 wage bases · benefits and PTO as entered", 92, y + 24);
    g.fillStyle = "#cfe0ff"; g.font = "700 23px " + fam;
    g.fillText("loodatools.com/w2-vs-1099-cost", 92, y + 64);
    g.fillStyle = "#7f9dc4"; g.font = "400 20px " + fam;
    g.fillText("Educational estimate — not tax or legal advice.", 92, y + 98);
    return c;
  }

  function savePng() {
    var r = last || E.compute(readInputs());
    var c = drawCard(r);
    var a = document.createElement("a");
    a.download = "w2-vs-1099-" + r.input.year + ".png";
    a.href = c.toDataURL("image/png");
    a.click();
    toast("Result card saved (1080×1350 PNG)");
  }

  /* ----------------------------------------------------------- reverse mode */
  function readRev() {
    return {
      year: +radioValue("year") || 2027,
      status: $("revStatus").value,
      targetMode: radioValue("revTarget") || "salary",
      target: n("revTarget"),
      stateRate: n("revStateRate"), deferPct: n("revDefer"), match401k: n("revMatch"),
      healthPct: n("revHealth"), expensePct: n("revExpense"), billableHours: n("revHours"),
      qbiOn: $("revQbi").checked, sstb: $("revSstb").checked, rate: n("revRate")
    };
  }

  function renderReverse() {
    if (!$("revBig")) return;
    var inp = readRev();
    var r = E.reverse(inp);
    var w = r.w2, c = r.c1099;

    $("revTargetHint").textContent = inp.targetMode === "takehome"
      ? "Cash in the bank after tax, retirement and health."
      : "Gross W-2 salary before tax.";

    $("revBig").textContent = money(c.revenue);
    $("revSub").textContent = "a year, which is " + money2(c.hourly) + " an hour across " +
      inp.billableHours.toLocaleString() + " billable hours — " + pct(r.grossUp, 1) +
      " more than the " + money(w.gross) + " W-2 salary, to end up with the same " + money(w.net) + " in hand.";

    $("revHourly").textContent = money2(c.hourly);
    $("revDaily").textContent = money(c.daily);
    $("revMonthly").textContent = money(c.monthly);
    $("revUp").textContent = pct(r.grossUp, 1);

    var notes = [];
    notes.push({ kind: "info", text: "The add-7.65% shortcut says " + money(r.naiveRevenue) + ". It leaves " +
      money(c.revenue - r.naiveRevenue) + " a year on the table, because it prices employer FICA and nothing else: no self-employment tax, no health coverage, no match, no unbilled hours." });
    if (r.extraPer100 > 0) {
      notes.push({ kind: "info", text: "Beyond this point every extra $100 of take-home needs about " +
        money(r.extraPer100) + " of extra revenue, because the fee is taxed by self-employment tax and again by income tax." });
    }
    if (r.aboveQbiThreshold) {
      notes.push({ kind: "warn", text: "AGI of " + money(c.agi) + " is above the " + money(r.qbiThreshold) +
        " QBI threshold. " + (inp.sstb
          ? "As a specified service business the deduction is phasing out over the next " + money(r.qbiRange) + ", so it falls to " + money(c.qbiDeduction) + " here."
          : "The W-2 wage limitation applies above the threshold and this estimate assumes it does not bind.") });
    }
    if (inp.rate > 0) {
      notes.push({ kind: "info", text: "At " + money2(inp.rate) + "/hr you would have to bill " +
        Math.round(r.hoursAtRate).toLocaleString() + " hours a year to reach that revenue — " +
        (r.hoursAtRate > inp.billableHours
          ? Math.round(r.hoursAtRate - inp.billableHours).toLocaleString() + " more than the billable hours you entered."
          : Math.round(inp.billableHours - r.hoursAtRate).toLocaleString() + " fewer than the billable hours you entered.") });
    }
    var box = $("revNotes");
    box.innerHTML = "";
    notes.forEach(function (x) {
      var d = document.createElement("div");
      d.className = "alert " + x.kind;
      d.innerHTML = '<span class="ico" aria-hidden="true">' + (x.kind === "warn" ? "!" : "i") + "</span><span>" + x.text + "</span>";
      box.appendChild(d);
    });

    var rows = [
      ["Gross salary / 1099 revenue", w.gross, c.revenue],
      ["Business expenses", 0, c.expenses],
      ["Employee FICA / self-employment tax", w.fica, c.seTax],
      ["Federal income tax", w.fed, c.fed],
      ["State income tax", w.state, c.state],
      ["Health coverage", 0, c.health],
      ["Retirement (deferral + match)", w.retire, c.retire]
    ];
    $("revBody").innerHTML = rows.map(function (row) {
      return "<tr><td>" + row[0] + '</td><td class="num">' + (row[1] ? money(row[1]) : "—") +
        '</td><td class="num">' + (row[2] ? money(row[2]) : "—") + "</td></tr>";
    }).join("") +
      '<tr class="total"><td>Take-home cash</td><td class="num">' + money(w.net) +
      '</td><td class="num">' + money(c.net) + "</td></tr>";

    $("revFoot").textContent = "Both columns end at the same take-home cash, with the same " + money(w.retire) +
      " of retirement money set aside and the same " + money(c.health) + " of health coverage paid for. The W-2 line for health is " +
      "zero to the employee because the employer pays it, which is exactly what the 1099 side has to replace.";
  }

  /* ------------------------------------------------------------- url + copy */
  var URL_FIELDS = ["salary", "empHourly", "empHours", "contractorRate", "contractorHours", "healthPct",
    "match401k", "ptoDays", "workersComp", "adminPct", "otherPct", "contractorAdminPct",
    "customSutaRate", "customSutaBase"];

  function buildUrl() {
    var q = new URLSearchParams();
    q.set("year", radioValue("year"));
    q.set("mode", mode);
    q.set("state", $("state").value);
    URL_FIELDS.forEach(function (f) { q.set(f, $(f).value); });
    return location.origin + location.pathname + "#" + q.toString();
  }
  function loadUrl() {
    var q = new URLSearchParams((location.hash || '').replace(/^#/, '') || location.search);
    if (![...q.keys()].length) return false;
    if (q.get("year")) setRadio("year", q.get("year"));
    if (q.get("state")) $("state").value = q.get("state");
    URL_FIELDS.forEach(function (f) { if (q.get(f) !== null && q.get(f) !== "") $(f).value = q.get(f); });
    setMode(q.get("mode") === "hourly" ? "hourly" : "annual", false);
    $("salaryRange").value = Math.min(Math.max(30000, +$("salary").value || 80000), 250000);
    return true;
  }

  function summary(r) {
    return [
      "W-2 vs 1099 — tax year " + r.input.year + ", " + r.state.name,
      "W-2 true cost " + money(r.w2Total) + " on a " + money(r.salary) + " salary (" + pct(r.loadPct / 100, 1) + " load)",
      "1099 spend " + money(r.contractor.total) + " at " + money2(r.contractor.rate) + "/hr x " + r.contractor.hours + " hrs",
      "Cheaper: " + (r.cheaper === "wash" ? "a wash" : r.cheaper === "contractor" ? "the 1099 contractor" : "the W-2 employee") +
        " by " + money(Math.abs(r.diff)),
      "Break-even " + money2(r.breakEvenRate) + "/hr (" + r.multiplier.toFixed(2) + "x of the employee wage)",
      "Employer taxes " + money(r.totalEmployerTaxes) + ", FUTA " + money(r.parts.futa) + " after the 5.4% credit and any credit reduction",
      "loodatools.com/w2-vs-1099-cost"
    ].join("\n");
  }

  function copy(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, function () { window.prompt("Copy this:", text); });
    } else window.prompt("Copy this:", text);
  }

  function setMode(m, rerender) {
    mode = m;
    setRadio("mode", m);
    $("salaryField").hidden = m !== "annual";
    $("hourlyFields").hidden = m !== "hourly";
    if (rerender !== false) render();
  }

  /* ------------------------------------------------------------------ wiring */
  URL_FIELDS.concat(["state"]).forEach(function (f) {
    var el = $(f);
    el.addEventListener("input", render);
    el.addEventListener("change", render);
  });
  document.querySelectorAll('input[name="year"],input[name="mode"]').forEach(function (el) {
    el.addEventListener("change", function () {
      if (this.name === "mode") setMode(this.value);
      else { render(); renderReverse(); }
    });
  });
  $("salary").addEventListener("input", function () { $("salaryRange").value = this.value; });
  $("salaryRange").addEventListener("input", function () { $("salary").value = this.value; render(); });
  $("resetBtn").addEventListener("click", function () {
    var d = E.DEFAULTS;
    $("state").value = d.state;
    ["salary", "empHourly", "empHours", "contractorRate", "contractorHours", "healthPct", "match401k",
      "ptoDays", "workersComp", "adminPct", "contractorAdminPct", "customSutaRate", "customSutaBase"].forEach(function (f) {
        if ($(f)) $(f).value = d[f];
      });
    $("otherPct").value = "0";
    $("salaryRange").value = d.salary;
    setMode("annual");
    toast("Defaults restored");
  });
  $("pngBtn").addEventListener("click", savePng);
  $("shareBtn").addEventListener("click", function () {
    var url = buildUrl();
    history.replaceState(null, "", url);
    copy(url, "Share link copied — it carries these numbers");
  });
  $("copyBtn").addEventListener("click", function () { copy(summary(last || E.compute(readInputs())), "Summary copied"); });
  $("themeBtn").addEventListener("click", function () {
    var cur = document.documentElement.getAttribute("data-theme");
    var dark = cur === "dark" || (cur !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "light" : "dark");
    setTimeout(render, 0);
  });

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (last) drawChart(last); }, 160);
  });

  $("revForm").addEventListener("input", renderReverse);
  $("revForm").addEventListener("change", renderReverse);

  loadUrl();
  render();
  $("revHealth").value = $("healthPct").value;
  $("revMatch").value = $("match401k").value;
  $("revTarget").value = $("salary").value;
  renderReverse();
})();
