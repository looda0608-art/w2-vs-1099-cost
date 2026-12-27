/* LoodaTools · w2-vs-1099-cost · engine tests
 * Run with:  python3 run_tests_quickjs.py
 */
(function () {
  "use strict";
  var E = (typeof LoodaW2 !== "undefined") ? LoodaW2 : require("../engine.js");
  var tests = [];
  function ok(name, actual, expected, tol) {
    tol = tol === undefined ? 0.005 : tol;
    var pass = (typeof expected === "string") ? String(actual) === expected : Math.abs(actual - expected) <= tol;
    tests.push({ name: name, pass: !!pass, actual: actual, expected: expected });
  }

  /* ------------------------------------------------------------- default run */
  var r = E.compute({ year: 2027, state: "CA", mode: "annual", salary: 80000,
    contractorRate: 55, contractorHours: 2000, healthPct: 10, match401k: 4, ptoDays: 20,
    workersComp: 1, adminPct: 2, contractorAdminPct: 0 });
  ok("employer social security", r.parts.ss, 4960);
  ok("employer medicare", r.parts.med, 1160);
  ok("FICA total", r.parts.fica, 6120);
  ok("CA SUTA on $7,000", r.parts.suta, 238);
  ok("CA training tax", r.parts.ett, 7);
  ok("FUTA at 6.0% less the full 5.4% credit (CA 2027, no reduction)", r.parts.futa, 420 - 378);
  ok("health insurance", r.parts.health, 8000);
  ok("401k match", r.parts.match, 3200);
  ok("workers comp", r.parts.comp, 800);
  ok("admin overhead", r.parts.admin, 1600);
  ok("W-2 true cost", r.w2Total, 100007);
  ok("contractor spend", r.contractor.total, 110000);
  ok("break-even rate", r.breakEvenRate, 50.0035, 0.001);
  ok("employee hourly rate", r.empHourly, 38.4615, 0.001);
  ok("break-even multiplier", r.multiplier, 1.3001, 0.001);
  ok("W-2 is the cheaper option here", r.cheaper, "w2");
  ok("difference", r.diff, -9993);
  ok("employer load percent", r.loadPct, 25.00875, 0.001);
  ok("productive hours after PTO", r.productiveHours, 1920);
  ok("cost per productive hour", r.effPerProductiveHour, 100007 / 1920, 0.01);
  ok("PTO value", r.ptoValue, 6153.846, 0.01);
  ok("employer payroll taxes", r.totalEmployerTaxes, 6120 + 42 + 238 + 7, 0.01);

  /* ------------------------------------------------------------ FUTA mechanics */
  var tx = E.compute({ year: 2027, state: "TX", salary: 80000, contractorRate: 55, contractorHours: 2000,
    healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("TX SUTA on $9,000", tx.parts.suta, 9000 * 0.027);
  ok("TX FUTA keeps the full 5.4% credit", tx.parts.futa, 420 - 378, 0.01);
  var ny = E.compute({ year: 2027, state: "NY", salary: 80000, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("NY SUTA base 18,600", ny.parts.suta, 18600 * 0.041);
  ok("NY FUTA keeps the full 5.4% credit", ny.parts.futa, 420 - 378, 0.01);

  /* --------------------------------------------------------- Social Security cap */
  var high = E.compute({ year: 2027, state: "TX", salary: 250000, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("SS stops at the 2027 wage base", high.parts.ss, 192300 * 0.062);
  var high26 = E.compute({ year: 2026, state: "TX", salary: 250000, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("SS stops at the 2026 wage base", high26.parts.ss, 184500 * 0.062);

  /* ------------------------------------------------------------- hourly mode */
  var h = E.compute({ year: 2027, state: "CA", mode: "hourly", empHourly: 40, empHours: 2080,
    contractorRate: 60, contractorHours: 2000, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("hourly mode builds the salary", h.salary, 83200);
  ok("hourly mode keeps the hourly rate", h.empHourly, 40);
  ok("hourly break-even multiplier above 1", h.multiplier > 1, true);

  /* -------------------------------------------------------------- custom SUTA */
  var cu = E.compute({ year: 2027, state: "CUSTOM", customSutaRate: 5.4, customSutaBase: 12000, salary: 80000,
    healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("custom SUTA rate applies", cu.parts.suta, 12000 * 0.054);
  ok("a 5.4% rate gives the same full FUTA credit", cu.parts.futa, 420 - 378, 0.01);
  var ca26 = E.compute({ year: 2026, state: "CA", salary: 80000,
    healthPct: 10, match401k: 4, ptoDays: 20, workersComp: 1, adminPct: 2, contractorAdminPct: 0 });
  ok("CA 2026 FUTA credit reduction adds 1.5 points (Schedule A)", ca26.parts.futa, 420 - 378 + 7000 * 0.015, 0.01);
  ok("CA 2026 credit reduction amount", ca26.parts.creditReduction, 105, 0.01);
  ok("CA 2026 W-2 true cost", ca26.w2Total, 100112, 0.01);
  var ca27 = E.compute({ year: 2027, state: "CA", salary: 80000 });
  ok("CA 2027 has no published credit reduction yet", ca27.parts.futa, 42, 0.01);

  /* ------------------------------------------------------------ contractor fee */
  var fee = E.compute({ year: 2027, state: "TX", salary: 80000, contractorRate: 60, contractorHours: 2000,
    contractorAdminPct: 15, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("agency fee adds to the contractor spend", fee.contractor.total, 120000 * 1.15);

  /* ------------------------------------------------------- self-employment tax */
  var se = E.compute({ year: 2027, state: "TX", salary: 80000, contractorRate: 50, contractorHours: 2000,
    healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  var seBase = se.w2Total * 0.9235;
  ok("SE tax on the break-even contractor year", se.seTaxOnBreakEven, seBase * 0.124 + seBase * 0.029, 0.01);
  ok("take-home equivalent rate", se.takeHomeEquivalentRate, 38.4615 / (1 - 0.1413), 0.01);

  /* -------------------------------------------------------------- reverse mode */
  var rv = E.reverse({ year: 2027, status: "single", targetMode: "salary", target: 80000, stateRate: 5,
    deferPct: 5, match401k: 4, healthPct: 10, expensePct: 5, billableHours: 1800, qbiOn: true, sstb: true });
  ok("reverse W-2 net take-home", rv.w2.net, 58470.50, 0.02);
  ok("reverse W-2 employee FICA", rv.w2.fica, 6120, 0.01);
  ok("reverse retirement funded both sides", rv.c1099.retire, 7200, 0.01);
  ok("reverse 1099 revenue needed", rv.c1099.revenue, 101331.97, 0.05);
  ok("reverse hourly rate", rv.c1099.hourly, 56.2955, 0.001);
  ok("reverse daily rate", rv.c1099.daily, 450.3643, 0.01);
  ok("reverse SE tax", rv.c1099.seTax, 13601.86, 0.02);
  ok("reverse half-SE deduction", rv.c1099.halfSE, 6800.93, 0.02);
  ok("reverse QBI limited by taxable income", rv.c1099.qbiDeduction, 11532.89, 0.02);
  ok("reverse federal income tax", rv.c1099.fed, 5279.79, 0.02);
  ok("reverse state tax", rv.c1099.state, 3713.22, 0.02);
  ok("reverse gross-up percent", rv.grossUp, 0.2666496, 0.0001);
  ok("reverse naive add-7.65% answer", rv.naiveRevenue, 86120, 0.01);
  ok("reverse real need is above the naive answer", rv.c1099.revenue > rv.naiveRevenue, true);

  var rvT = E.reverse({ year: 2027, status: "single", targetMode: "takehome", target: 60000, stateRate: 5,
    deferPct: 5, match401k: 4, healthPct: 10, expensePct: 5, billableHours: 1800, qbiOn: true, sstb: true });
  ok("take-home target solves the W-2 salary", rvT.w2.gross, 82478.93, 0.05);
  ok("take-home target solved from net", rvT.w2.net, 60000, 0.01);
  ok("take-home target revenue", rvT.c1099.revenue, 104144.35, 0.05);

  var rvM = E.reverse({ year: 2026, status: "mfj", targetMode: "salary", target: 150000, stateRate: 5,
    deferPct: 5, match401k: 4, healthPct: 10, expensePct: 5, billableHours: 1600, qbiOn: true, sstb: true });
  ok("2026 joint revenue", rvM.c1099.revenue, 190665.13, 0.05);
  ok("2026 joint QBI", rvM.c1099.qbiDeduction, 21527.06, 0.02);

  var rvS = E.reverse({ year: 2027, status: "single", targetMode: "salary", target: 300000, stateRate: 5,
    deferPct: 5, match401k: 4, healthPct: 10, expensePct: 5, billableHours: 1800, qbiOn: true, sstb: true });
  ok("SSTB above the phase-out range gets no QBI", rvS.c1099.qbiDeduction, 0, 0.001);
  ok("SSTB revenue", rvS.c1099.revenue, 378524.69, 0.5);

  var rvB = E.reverse({ year: 2027, status: "single", targetMode: "salary", target: 80000, stateRate: 0,
    deferPct: 0, match401k: 0, healthPct: 0, expensePct: 0, billableHours: 2000, qbiOn: true, sstb: true });
  ok("no benefits, no expenses: revenue close to salary", rvB.c1099.revenue, 82575.70, 0.05);
  ok("net cash matches on both sides", Math.abs(rvB.c1099.net - rvB.w2.net) < 0.01, true);

  /* ------------------------------------------------------------------ edges */
  ok("zero salary yields no payroll tax", E.compute({ year: 2027, state: "CA", salary: 0 }).parts.fica, 0);
  ok("zero salary load is zero", E.compute({ year: 2027, state: "CA", salary: 0 }).loadPct, 0);
  ok("negative inputs are ignored", E.compute({ year: 2027, state: "CA", salary: -1000 }).salary, 0);

  var pass = 0, fails = [];
  tests.forEach(function (t) { if (t.pass) pass++; else fails.push(t); });
  (typeof window !== "undefined" ? window : globalThis).__loodaW2Tests = {
    total: tests.length, pass: pass, fail: fails.length,
    failures: fails.map(function (t) { return t.name + " → got " + t.actual + ", expected " + t.expected; })
  };
  if (typeof console !== "undefined" && console.log) {
    console.log("W-2 vs 1099 engine tests: " + pass + " passed, " + fails.length + " failed of " + tests.length);
    fails.forEach(function (t) { console.log("  x " + t.name + " → got " + t.actual + ", expected " + t.expected); });
  }
})();
