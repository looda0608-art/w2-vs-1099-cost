/* LoodaTools · w2-vs-1099-cost · calculation engine
 * Pure functions, no DOM.
 *
 * Primary sources:
 *   Social Security wage base $184,500 (2026) / $192,300 (2027), rates 6.2% / 1.45%
 *        : SSA cost-of-living notice, 91 FR 67380 (2026-10-26); IRS Pub. 15
 *   FUTA 6.0% on the first $7,000 less the full 5.4% credit (§3302(a)(1) + (b)) at any
 *   assigned state rate paid on time, plus the Schedule A credit reduction where a state
 *   is listed (CA 2026: 1.5%) : IRC §3301, §3302; Form 940 Schedule A; DOL credit-reduction list (Nov 2026)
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
  /* Form 940 Schedule A credit reductions (federal loan states). DOL credit-reduction list,
     November 2026: California 1.5% for 2026. 2027 has not been published yet. */
  var FUTA_CREDIT_REDUCTION = { CA: { 2026: 0.015 } };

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
    /* §3302(a)(1) + (b): the 5.4% credit is available at any assigned state rate when the
       contributions are paid on time; only a Schedule A credit reduction adds tax back. */
    var futaCredit = futaWages * FUTA_MAX_CREDIT;
    var creditReduction = futaWages * ((FUTA_CREDIT_REDUCTION[stateKey] || {})[year] || 0);
    var futa = futaWages * FUTA_GROSS - futaCredit + creditReduction;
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
        futaCredit: futaCredit, creditReduction: creditReduction, sutaPaidOnFutaWages: sutaPaidOnFutaWages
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

  /* ============================================================== reverse mode
   * "What 1099 revenue matches this W-2 salary, or this W-2 take-home?"
   * Both sides are priced to the same standard: spendable cash after income tax
   * and payroll / self-employment tax, with the same retirement contribution
   * made and the same health coverage paid for, so the comparison is like for like.
   *   W-2 : net = salary − 401(k) deferral − employee FICA − federal − state
   *   1099: net = revenue − business expenses − SE tax − federal − state
   *                − health premium − retirement contribution
   * 2026 / 2027 brackets and standard deduction: Rev. Proc. 2025-32, Rev. Proc. 2026-35.
   * QBI: 20% of the lesser of QBI and taxable income before the deduction, IRC §199A.
   */
  var TAX = {
    2026: {
      bracket: {
        single: [[0, .10], [12400, .12], [50400, .22], [105700, .24], [201775, .32], [256225, .35], [640600, .37]],
        mfj:    [[0, .10], [24800, .12], [100800, .22], [211400, .24], [403550, .32], [512450, .35], [768700, .37]]
      },
      std: { single: 16100, mfj: 32200 },
      ssBase: 184500,
      qbiThreshold: { single: 201775, mfj: 403550 }
    },
    2027: {
      bracket: {
        single: [[0, .10], [12800, .12], [52025, .22], [109125, .24], [208325, .32], [264550, .35], [661375, .37]],
        mfj:    [[0, .10], [25600, .12], [104050, .22], [218250, .24], [416650, .32], [529100, .35], [793650, .37]]
      },
      std: { single: 16600, mfj: 33200 },
      ssBase: 192300,
      qbiThreshold: { single: 208325, mfj: 416650 }
    }
  };
  var ADDL_MED = { single: 200000, mfj: 250000 };

  function ordinaryTax(year, status, taxable) {
    var b = TAX[year].bracket[status], tax = 0;
    for (var i = 0; i < b.length; i++) {
      var lo = b[i][0], hi = (i + 1 < b.length) ? b[i + 1][0] : Infinity;
      if (taxable > lo) tax += (Math.min(taxable, hi) - lo) * b[i][1];
    }
    return tax;
  }

  function reverse(input) {
    var inp = input || {};
    var year = YEARS.indexOf(+inp.year) >= 0 ? +inp.year : 2027;
    var status = inp.status === "mfj" ? "mfj" : "single";
    var Y = TAX[year];
    var targetMode = inp.targetMode === "takehome" ? "takehome" : "salary";
    var target = Math.max(0, num(inp.target, 80000));
    var stateRate = clamp(num(inp.stateRate, 5), 0, 20) / 100;
    var deferPct = clamp(num(inp.deferPct, 5), 0, 25) / 100;
    var matchPct = clamp(num(inp.match401k, 4), 0, 25) / 100;
    var healthPct = clamp(num(inp.healthPct, 10), 0, 60) / 100;
    var expensePct = clamp(num(inp.expensePct, 5), 0, 60) / 100;
    var billableHours = Math.max(1, num(inp.billableHours, 1800));
    var qbiOn = inp.qbiOn !== false && inp.qbiOn !== "false";
    var sstb = inp.sstb !== false && inp.sstb !== "false";
    var addlThresh = ADDL_MED[status];
    var qbiRange = status === "mfj" ? 100000 : 50000;

    function w2Side(W) {
      var defer = W * deferPct;
      var match = W * matchPct;
      var retire = defer + match;
      var fica = 0.062 * Math.min(W, Y.ssBase) + 0.0145 * W + 0.009 * Math.max(0, W - addlThresh);
      var fed = ordinaryTax(year, status, Math.max(0, W - defer - Y.std[status]));
      var state = stateRate * Math.max(0, W - defer);
      return {
        gross: W, defer: defer, match: match, retire: retire, fica: fica,
        fed: fed, state: state, net: W - defer - fica - fed - state
      };
    }

    /* Solve the W-2 salary when the user starts from a take-home figure. */
    var w2;
    if (targetMode === "takehome") {
      var hiW = Math.max(20000, target * 2);
      var guardW = 0;
      while (w2Side(hiW).net < target && guardW < 60) { hiW *= 2; guardW++; }
      var loW = 0;
      for (var i = 0; i < 90; i++) {
        var midW = (loW + hiW) / 2;
        if (w2Side(midW).net < target) loW = midW; else hiW = midW;
      }
      w2 = w2Side(hiW);
    } else {
      w2 = w2Side(target);
    }

    var health = w2.gross * healthPct;     /* the coverage the employer funds, priced on the 1099 side */
    var retire = w2.retire;               /* the same retirement money, paid by the contractor out of fees */

    function cSide(R) {
      var expenses = R * expensePct;
      var N = Math.max(0, R - expenses);
      var seBase = N * 0.9235;
      var se = 0.124 * Math.min(seBase, Y.ssBase) + 0.029 * seBase + 0.009 * Math.max(0, seBase - addlThresh);
      var halfSE = se / 2;
      var agi = Math.max(0, N - halfSE - health - retire);
      var qbi = Math.max(0, N - halfSE - health - retire);
      var taxableBefore = Math.max(0, agi - Y.std[status]);
      /* IRC §199A(d)(3): a specified service business loses the deduction over a
         $50,000 ($100,000 joint) range above the threshold amount. */
      var qbiThr = Y.qbiThreshold[status];
      var applicable = 1;
      if (sstb) {
        if (agi >= qbiThr + qbiRange) applicable = 0;
        else if (agi > qbiThr) applicable = (qbiThr + qbiRange - agi) / qbiRange;
      }
      var qbiDed = qbiOn ? 0.20 * Math.min(qbi * applicable, taxableBefore) : 0;
      var taxable = Math.max(0, taxableBefore - qbiDed);
      var fed = ordinaryTax(year, status, taxable);
      var state = stateRate * agi;
      return {
        revenue: R, expenses: expenses, netEarnings: N, seTax: se, halfSE: halfSE,
        agi: agi, qbiDeduction: qbiDed, taxable: taxable, fed: fed, state: state,
        health: health, retire: retire,
        net: R - expenses - se - fed - state - health - retire
      };
    }

    var hi = Math.max(40000, w2.gross * 2);
    var guard = 0;
    while (cSide(hi).net < w2.net && guard < 60) { hi *= 2; guard++; }
    var lo = 0;
    for (var j = 0; j < 100; j++) {
      var mid = (lo + hi) / 2;
      if (cSide(mid).net < w2.net) lo = mid; else hi = mid;
    }
    var c = cSide(hi);
    c.hourly = c.revenue / billableHours;
    c.daily = c.hourly * 8;
    c.monthly = c.revenue / 12;

    var hourlyW2 = w2.gross / 2080;                       /* the employee's paid-hour wage */
    var grossUp = w2.gross > 0 ? c.revenue / w2.gross - 1 : 0;
    var multiplier = w2.gross > 0 ? c.revenue / w2.gross : 0;
    var rate = Math.max(0, num(inp.rate, 0));
    var hoursAtRate = rate > 0 ? c.revenue / rate : 0;
    var naiveRevenue = w2.gross * 1.0765;                 /* the "just add employer FICA" answer */

    return {
      year: year, status: status, targetMode: targetMode, target: target,
      input: {
        stateRate: stateRate, deferPct: deferPct, match401k: matchPct, healthPct: healthPct,
        expensePct: expensePct, billableHours: billableHours, qbiOn: qbiOn, sstb: sstb, rate: rate
      },
      w2: w2,
      c1099: c,
      coverage: { health: health, retire: retire },
      hourlyW2: hourlyW2,
      grossUp: grossUp,
      multiplier: multiplier,
      naiveRevenue: naiveRevenue,
      hoursAtRate: hoursAtRate,
      qbiThreshold: Y.qbiThreshold[status],
      qbiRange: qbiRange,
      aboveQbiThreshold: c.agi > Y.qbiThreshold[status],
      totalTaxW2: w2.fica + w2.fed + w2.state,
      totalTaxC: c.seTax + c.fed + c.state,
      /* the extra revenue each extra $100 of take-home needs, at this point */
      extraPer100: reverseMarginal(cSide, w2.net, c.revenue, 100)
    };
  }

  function reverseMarginal(cSide, baseNet, baseRevenue, step) {
    var target = baseNet + step;
    var hi = baseRevenue * 2 + 10000, lo = baseRevenue, guard = 0;
    while (cSide(hi).net < target && guard < 40) { hi *= 2; guard++; }
    for (var i = 0; i < 70; i++) {
      var mid = (lo + hi) / 2;
      if (cSide(mid).net < target) lo = mid; else hi = mid;
    }
    return (hi - baseRevenue) / step * 100;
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
    FUTA_CREDIT_REDUCTION: FUTA_CREDIT_REDUCTION,
    TAX: TAX, ADDL_MED: ADDL_MED,
    compute: compute, sutaFor: sutaFor, money: money, money2: money2, pct: pct, clamp: clamp,
    reverse: reverse, ordinaryTax: ordinaryTax
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.LoodaW2 = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
