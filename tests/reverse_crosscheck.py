#!/usr/bin/env python3
"""Independent Python recomputation of the reverse (target take-home) mode.

The engine bisects for the 1099 revenue that reproduces a W-2 take-home; this
script re-derives the same numbers from the statutes with a different code path
(scipy-free bisection here, analytic taxes there) and compares both.

    python3 tests/reverse_crosscheck.py [scenarios]
"""
import json
import os
import random
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

BRACKETS = {
    2026: {
        "single": [(0, .10), (12400, .12), (50400, .22), (105700, .24), (201775, .32), (256225, .35), (640600, .37)],
        "mfj": [(0, .10), (24800, .12), (100800, .22), (211400, .24), (403550, .32), (512450, .35), (768700, .37)],
    },
    2027: {
        "single": [(0, .10), (12800, .12), (52025, .22), (109125, .24), (208325, .32), (264550, .35), (661375, .37)],
        "mfj": [(0, .10), (25600, .12), (104050, .22), (218250, .24), (416650, .32), (529100, .35), (793650, .37)],
    },
}
STD = {2026: {"single": 16100, "mfj": 32200}, 2027: {"single": 16600, "mfj": 33200}}
SSBASE = {2026: 184500, 2027: 192300}
ADDL = {"single": 200000, "mfj": 250000}
QBI_THRESH = {2026: {"single": 201775, "mfj": 403550}, 2027: {"single": 208325, "mfj": 416650}}


def ordinary_tax(year, status, taxable):
    tax = 0.0
    rows = BRACKETS[year][status]
    for i, (lo, rate) in enumerate(rows):
        hi = rows[i + 1][0] if i + 1 < len(rows) else float("inf")
        if taxable > lo:
            tax += (min(taxable, hi) - lo) * rate
    return tax


def w2_side(year, status, W, state, defer_pct, match_pct):
    d = W * defer_pct
    retire = d + W * match_pct
    fica = 0.062 * min(W, SSBASE[year]) + 0.0145 * W + 0.009 * max(0.0, W - ADDL[status])
    fed = ordinary_tax(year, status, max(0.0, W - d - STD[year][status]))
    st = state * max(0.0, W - d)
    return {"gross": W, "retire": retire, "fica": fica, "fed": fed, "state": st,
            "net": W - d - fica - fed - st}


def c_side(year, status, R, state, expense_pct, health, retire, qbi_on, sstb=True):
    exp = R * expense_pct
    N = max(0.0, R - exp)
    base = N * 0.9235
    se = 0.124 * min(base, SSBASE[year]) + 0.029 * base + 0.009 * max(0.0, base - ADDL[status])
    half = se / 2
    agi = max(0.0, N - half - health - retire)
    qbi = max(0.0, N - half - health - retire)
    before = max(0.0, agi - STD[year][status])
    thr = QBI_THRESH[year][status]
    rng = 100000 if status == "mfj" else 50000
    if not sstb:
        applicable = 1.0
    elif agi >= thr + rng:
        applicable = 0.0
    elif agi > thr:
        applicable = (thr + rng - agi) / rng
    else:
        applicable = 1.0
    qbi_ded = 0.20 * min(qbi * applicable, before) if qbi_on else 0.0
    taxable = max(0.0, before - qbi_ded)
    fed = ordinary_tax(year, status, taxable)
    st = state * agi
    return {"revenue": R, "expenses": exp, "se": se, "agi": agi, "qbiDed": qbi_ded,
            "fed": fed, "state": st, "health": health, "retire": retire,
            "net": R - exp - se - fed - st - health - retire}


def solve(fn, target, lo, hi, tol=1e-6):
    while fn(hi) < target:
        hi *= 2
    for _ in range(200):
        mid = (lo + hi) / 2
        if fn(mid) < target:
            lo = mid
        else:
            hi = mid
    return hi


def scenario(s):
    year = int(s["year"])
    status = s["status"]
    state = s["stateRate"] / 100
    defer = s["deferPct"] / 100
    match = s["match401k"] / 100
    health_pct = s["healthPct"] / 100
    exp = s["expensePct"] / 100
    qbi_on = s["qbiOn"]

    if s["targetMode"] == "takehome":
        w = solve(lambda W: w2_side(year, status, W, state, defer, match)["net"], s["target"], 0.0, max(20000.0, s["target"] * 2))
        w2 = w2_side(year, status, w, state, defer, match)
    else:
        w2 = w2_side(year, status, s["target"], state, defer, match)

    health = w2["gross"] * health_pct
    retire = w2["retire"]
    sstb = s.get("sstb", True)
    rev = solve(lambda R: c_side(year, status, R, state, exp, health, retire, qbi_on, sstb)["net"],
                w2["net"], 0.0, max(40000.0, w2["gross"] * 2))
    c = c_side(year, status, rev, state, exp, health, retire, qbi_on, sstb)
    c["hourly"] = rev / s["billableHours"]
    return {"w2": w2, "c": c, "revenue": rev, "salary": w2["gross"]}


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis; var console = { log: function(){} };")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as f:
        ctx.eval(f.read())

    rnd = random.Random(20261217)
    fails = []
    checked = 0
    for _ in range(n):
        s = {
            "year": rnd.choice([2026, 2027]),
            "status": rnd.choice(["single", "mfj"]),
            "targetMode": rnd.choice(["salary", "salary", "takehome"]),
            "target": round(rnd.uniform(45000, 260000) / 500) * 500,
            "stateRate": rnd.choice([0, 3.5, 5, 6.5, 9.3]),
            "deferPct": rnd.choice([0, 3, 5, 8]),
            "match401k": rnd.choice([0, 3, 4, 6]),
            "healthPct": rnd.choice([0, 6, 10, 15]),
            "expensePct": rnd.choice([0, 3, 5, 10]),
            "billableHours": rnd.choice([1200, 1500, 1800, 2000]),
            "qbiOn": rnd.choice([True, True, False]),
            "sstb": rnd.choice([True, True, False]),
            "rate": rnd.choice([75, 100, 125]),
        }
        py = scenario(s)
        js = json.loads(ctx.eval("JSON.stringify(LoodaW2.reverse(%s))" % json.dumps(s)))
        pairs = [("salary", py["salary"], js["w2"]["gross"]),
                 ("revenue", py["revenue"], js["c1099"]["revenue"]),
                 ("hourly", py["c"]["hourly"], js["c1099"]["hourly"]),
                 ("w2 net", py["w2"]["net"], js["w2"]["net"]),
                 ("1099 net", py["c"]["net"], js["c1099"]["net"]),
                 ("se tax", py["c"]["se"], js["c1099"]["seTax"]),
                 ("qbi deduction", py["c"]["qbiDed"], js["c1099"]["qbiDeduction"]),
                 ("federal", py["c"]["fed"], js["c1099"]["fed"]),
                 ("state", py["c"]["state"], js["c1099"]["state"]),
                 ("expenses", py["c"]["expenses"], js["c1099"]["expenses"])]
        for name, a, b in pairs:
            checked += 1
            if abs(a - b) > max(0.05, abs(a) * 1e-6):
                fails.append({"scenario": s, "field": name, "python": a, "js": b})

    print(f"reverse cross-check: {checked} values, {len(fails)} mismatches")
    for f in fails[:8]:
        print("  x", f)
    if fails:
        sys.exit(1)


if __name__ == "__main__":
    main()
