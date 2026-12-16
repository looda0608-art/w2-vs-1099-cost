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
  ok("FUTA net of the limited credit", r.parts.futa, 420 - 238);
  ok("health insurance", r.parts.health, 8000);
  ok("401k match", r.parts.match, 3200);
  ok("workers comp", r.parts.comp, 800);
  ok("admin overhead", r.parts.admin, 1600);
  ok("W-2 true cost", r.w2Total, 100147);
  ok("contractor spend", r.contractor.total, 110000);
  ok("break-even rate", r.breakEvenRate, 50.0735, 0.001);
  ok("employee hourly rate", r.empHourly, 38.4615, 0.001);
  ok("break-even multiplier", r.multiplier, 1.3019, 0.001);
  ok("W-2 is the cheaper option here", r.cheaper, "w2");
  ok("difference", r.diff, -9853);
  ok("employer load percent", r.loadPct, 25.18375, 0.001);
  ok("productive hours after PTO", r.productiveHours, 1920);
  ok("cost per productive hour", r.effPerProductiveHour, 100147 / 1920, 0.01);
  ok("PTO value", r.ptoValue, 6153.846, 0.01);
  ok("employer payroll taxes", r.totalEmployerTaxes, 6120 + 182 + 238 + 7, 0.01);

  /* ------------------------------------------------------------ FUTA mechanics */
  var tx = E.compute({ year: 2027, state: "TX", salary: 80000, contractorRate: 55, contractorHours: 2000,
    healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("TX SUTA on $9,000", tx.parts.suta, 9000 * 0.027);
  ok("TX FUTA credit limited to what was paid on the first $7,000", tx.parts.futa, 420 - 7000 * 0.027, 0.01);
  var ny = E.compute({ year: 2027, state: "NY", salary: 80000, healthPct: 0, match401k: 0, ptoDays: 0, workersComp: 0, adminPct: 0 });
  ok("NY SUTA base 18,600", ny.parts.suta, 18600 * 0.041);
  ok("NY FUTA net", ny.parts.futa, 420 - 7000 * 0.041);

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
  ok("a 5.4% rate restores the full FUTA credit", cu.parts.futa, 420 - 378, 0.01);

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
