/* LoodaTools · w2-vs-1099-cost · calculation engine
 * Pure functions, no DOM.
 *
 * Primary sources:
 *   Social Security wage base $184,500 (2026) / $192,300 (2027), rates 6.2% / 1.45%
 *        : SSA cost-of-living notice, 91 FR 67380 (2026-10-26); IRS Pub. 15
 *   FUTA 6.0% on the first $7,000 with a credit limited to the state contributions
 *   actually paid, capped at 5.4% : IRC §3301, §3302; Form 940 Schedule A instructions
 *   State unemployment, 2026 taxable wage base and new-employer rate
 *        : state agency pages and the DOL July 2026 Significant Provisions table —
 *          CA 3.4% / $7,000 (+0.1% ETT), FL 2.7% / $7,000, TX 2.7% / $9,000,
 *          NY 4.1% / $17,600 (4.025% UI + 0.075% re-employment fund),
 *          WA 115% of the industry average rate / $78,200, MA 2.42% / $15,000,
 *          NJ 2.80% / $44,800 (UI 2.6825% + 0.1175% workforce funds)
 *   2027 bases where already announced: CA $7,000, FL $7,000, TX $9,000,
 *   NY $18,600, WA $82,000, MA $15,000, NJ $46,400
 *   Self-employment tax 15.3% of 92.35% of net earnings : IRC §1401, §1402(a)(12)
 */
(function (root) {
  "use strict";

  var YEARS = [2026, 2027];
  var SS_BASE = { 2026: 184500, 2027: 192300 };
  var SS_RATE = 0.062, MEDICARE_RATE = 0.0145;
  var FUTA_GROSS = 0.06, FUTA_BASE = 7000, FUTA_MAX_CREDIT = 0.054;

  var STATES = {
    CA: {
      name: "California", code: "CA", ett: 0.001,
      suta: { 2026: { rate: 3.4, base: 7000 }, 2027: { rate: 3.4, base: 7000 } },
      note: "New-employer rate for two to three years; experience-rated employers range 1.5% to 6.2%. The 0.1% Employment Training Tax rides on the same $7,000."
    },
    TX: {
      name: "Texas", code: "TX", ett: 0,
      suta: { 2026: { rate: 2.70, base: 9000 }, 2027: { rate: 2.70, base: 9000 } },
      note: "Flat 2.70% for all new employers until four chargeable quarters; the experience range is 0.32% to 6.32%."
    },
    NY: {
      name: "New York", code: "NY", ett: 0,
      suta: { 2026: { rate: 4.10, base: 17600 }, 2027: { rate: 4.10, base: 18600 } },
      note: "4.025% unemployment insurance plus the 0.075% re-employment service fund. DBL and paid-family-leave costs are separate."
    },
    FL: {
      name: "Florida", code: "FL", ett: 0,
      suta: { 2026: { rate: 2.70, base: 7000 }, 2027: { rate: 2.70, base: 7000 } },
      note: "Called reemployment tax; 2.7% for the first ten quarters, experience range 0.1% to 5.4%."
    },
    WA: {
      name: "Washington", code: "WA", ett: 0,
      suta: { 2026: { rate: 1.65, base: 78200 }, 2027: { rate: 1.65, base: 82000 } },
      note: "No single new-employer rate: the rate is 115% of the average rate for your industry, floored near 1%. 1.65% is a 2026 planning figure for a typical office employer — replace it with your industry rate."
    },
    MA: {
      name: "Massachusetts", code: "MA", ett: 0,
      suta: { 2026: { rate: 2.42, base: 15000 }, 2027: { rate: 2.42, base: 15000 } },
      note: "2.42% for non-construction employers registered under three years; construction starts at 6.08%. The medical assistance contribution and PFML are separate."
    },
    NJ: {
      name: "New Jersey", code: "NJ", ett: 0,
      suta: { 2026: { rate: 2.80, base: 44800 }, 2027: { rate: 2.80, base: 46400 } },
      note: "UI 2.6825% plus 0.1175% workforce development funds. Employer temporary disability insurance (about 0.5%) is separate."
    }
  };

  var DEFAULTS = {
    state: "CA", mode: "annual", salary: 80000, empHourly: 38.46, empHours: 2080,
    contractorRate: 55, contractorHours: 2000, healthPct: 10, match401k: 4, ptoDays: 20,
    workersComp: 1, adminPct: 2, contractorAdminPct: 0, otherPct: 0,
    customSutaRate: 2.7, customSutaBase: 7000
  };

  function num(v, d) { var n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : (d || 0); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function sutaFor(year, stateKey, customRate, customBase) {
    if (stateKey === "CUSTOM") {
      return { rate: clamp(customRate, 0, 15), base: Math.max(0, customBase), name: "Custom", note: "" };
    }
    var st = STATES[stateKey] || STATES.CA;
    var y = st.suta[year] || st.suta[2027];
    return { rate: y.rate, base: y.base, name: st.name, note: st.note, ett: st.ett || 0 };
  }

  function compute(input) {
    var inp = input || {};
    var year = YEARS.indexOf(+inp.year) >= 0 ? +inp.year : 2027;
    var mode = inp.mode === "hourly" ? "hourly" : "annual";
    var stateKey = STATES[inp.state] || inp.state === "CUSTOM" ? inp.state : "CA";
    var st = STATES[stateKey] || null;

    var empHours = Math.max(1, num(inp.empHours, 2080));
    var salary = mode === "annual" ? Math.max(0, num(inp.salary, 0))
      : Math.max(0, num(inp.empHourly, 0)) * empHours;
    var paidHours = empHours;
    var empHourly = salary / paidHours;

    var ptoDays = clamp(num(inp.ptoDays, 0), 0, 260);
    var productiveHours = Math.max(paidHours - ptoDays * 8, 1);
    var ptoValue = empHourly * ptoDays * 8;

    var suta = sutaFor(year, stateKey, num(inp.customSutaRate, 2.7), num(inp.customSutaBase, 7000));
    var rate = suta.rate / 100;

    /* employer payroll taxes */
    var ss = Math.min(salary, SS_BASE[year]) * SS_RATE;
    var med = salary * MEDICARE_RATE;
    var fica = ss + med;
    var futaWages = Math.min(salary, FUTA_BASE);
    var sutaPaidOnFutaWages = futaWages * rate;   // every state base here is at least the $7,000 FUTA base
    var sutaTax = salary > 0 ? Math.min(salary, suta.base) * rate : 0;
    var futaCredit = Math.min(sutaPaidOnFutaWages, futaWages * FUTA_MAX_CREDIT);
    var futa = futaWages * FUTA_GROSS - futaCredit;
    var ett = (suta.ett || 0) * Math.min(salary, suta.base);

    var health = salary * clamp(num(inp.healthPct, 0), 0, 60) / 100;
    var match = salary * clamp(num(inp.match401k, 0), 0, 25) / 100;
    var comp = salary * clamp(num(inp.workersComp, 0), 0, 30) / 100;
    var admin = salary * clamp(num(inp.adminPct, 0), 0, 30) / 100;
    var other = salary * clamp(num(inp.otherPct, 0), 0, 30) / 100;

    var w2Total = salary + fica + futa + sutaTax + ett + health + match + comp + admin + other;

    /* the contractor side */
    var cRate = Math.max(0, num(inp.contractorRate, 0));
    var cHours = Math.max(1, num(inp.contractorHours, 2000));
    var cBase = cRate * cHours;
    var cAdmin = cBase * clamp(num(inp.contractorAdminPct, 0), 0, 60) / 100;
    var cTotal = cBase + cAdmin;

    var breakEvenRate = w2Total / cHours;
    var multiplier = empHourly ? breakEvenRate / empHourly : 0;
    var diff = w2Total - cTotal;

    /* self-employment tax: 15.3% of 92.35% of net earnings, SS part capped */
    var seTaxableRate = 0.9235;
    function seTax(net) {
      var base = net * seTaxableRate;
      return Math.min(base, SS_BASE[year]) * 0.124 + base * 0.029;
    }
    var seTaxOnBreakEven = seTax(breakEvenRate * cHours);
    var takeHomeGrossRate = empHourly / (1 - 0.1413);   // 15.3% x 92.35% = 14.13%

    var loadPct = salary ? (w2Total - salary) / salary * 100 : 0;
    var effPerProductiveHour = w2Total / productiveHours;

    return {
      input: {
        year: year, mode: mode, state: stateKey, salary: salary, paidHours: paidHours, ptoDays: ptoDays,
        cRate: cRate, cHours: cHours, contractorAdminPct: num(inp.contractorAdminPct, 0),
        healthPct: num(inp.healthPct, 0), match401k: num(inp.match401k, 0),
        workersComp: num(inp.workersComp, 0), adminPct: num(inp.adminPct, 0), otherPct: num(inp.otherPct, 0)
      },
      state: { key: stateKey, name: suta.name || (st ? st.name : "Custom"), note: suta.note, rate: suta.rate, base: suta.base },
      salary: salary,
      empHourly: empHourly,
      productiveHours: productiveHours,
      ptoValue: ptoValue,
      parts: {
        ss: ss, med: med, fica: fica, futa: futa, suta: sutaTax, ett: ett,
        health: health, match: match, comp: comp, admin: admin, other: other,
        futaCredit: futaCredit, sutaPaidOnFutaWages: sutaPaidOnFutaWages
      },
      w2Total: w2Total,
      contractor: { rate: cRate, hours: cHours, base: cBase, admin: cAdmin, total: cTotal },
      breakEvenRate: breakEvenRate,
      multiplier: multiplier,
      diff: diff,
      cheaper: Math.abs(diff) < 1 ? "wash" : (diff > 0 ? "contractor" : "w2"),
      loadPct: loadPct,
      effPerProductiveHour: effPerProductiveHour,
      seTaxOnBreakEven: seTaxOnBreakEven,
      takeHomeEquivalentRate: takeHomeGrossRate,
      totalEmployerTaxes: fica + futa + sutaTax + ett + other
    };
  }

  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
  }
  function money2(n) {
    if (!isFinite(n)) return "—";
    return (n < 0 ? "−$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(n, dp) { return isFinite(n) ? (n * 100).toFixed(dp === undefined ? 1 : dp) + "%" : "—"; }

  var api = {
    YEARS: YEARS, STATES: STATES, DEFAULTS: DEFAULTS, SS_BASE: SS_BASE,
    FUTA_BASE: FUTA_BASE, FUTA_GROSS: FUTA_GROSS, FUTA_MAX_CREDIT: FUTA_MAX_CREDIT,
    compute: compute, sutaFor: sutaFor, money: money, money2: money2, pct: pct, clamp: clamp
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.LoodaW2 = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
