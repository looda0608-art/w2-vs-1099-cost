#!/usr/bin/env python3
"""Headless Chromium verification of the W-2 vs 1099 page, reverse mode included.

    LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu:/workspace/.libs/gl \
        python3 tests/verify_browser.py
"""
import http.server
import json
import os
import socketserver
import sys
import threading

import quickjs
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "shots")
PORT = 8781
BASE = f"http://127.0.0.1:{PORT}"

os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, cond, detail=""):
    results.append({"name": name, "ok": bool(cond), "detail": str(detail)[:400]})
    print(("  ok   " if cond else "  FAIL ") + name + ((" — " + str(detail)[:240]) if (detail and not cond) else ""))


def engine():
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis; var console = { log: function(){} };")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as f:
        ctx.eval(f.read())
    return ctx


def money(n):
    import math
    return ("−$" if n < 0 else "$") + f"{int(math.floor(abs(n) + 0.5)):,}"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REPO, **kw)

    def log_message(self, *a):
        pass


DEFAULT = dict(year=2027, status="single", targetMode="salary", target=80000, stateRate=5,
               deferPct=5, match401k=4, healthPct=10, expensePct=5, billableHours=1800,
               qbiOn=True, sstb=True, rate=100)


def main():
    ctx = engine()
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox"])
            page = browser.new_context(viewport={"width": 1280, "height": 1000},
                                       accept_downloads=True).new_page()
            errors, console = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: console.append((m.type, m.text)) if m.type == "error" else None)
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(400)

            check("no page errors", not errors, errors[:3])
            check("no console errors", not console, console[:3])
            check("GA4 present", page.evaluate("!!document.querySelector('script[src*=\"googletagmanager\"]')"))
            title = page.title()
            check("title within 35-60 chars", 35 <= len(title) <= 60, (len(title), title))
            check("canonical intact", page.get_attribute("link[rel=canonical]", "href") == "https://loodatools.com/w2-vs-1099-cost/")
            check("og:image intact", "og.png" in (page.get_attribute("meta[property='og:image']", "content") or ""))
            check("E-E-A-T bar intact", page.locator("aside.eat").count() == 1)
            check("feedback banner intact", page.locator("aside.idb").count() == 1)

            # --- existing calculator still renders the default scenario
            r = json.loads(ctx.eval("JSON.stringify(LoodaW2.compute({year:2027,state:'CA',mode:'annual',salary:80000,"
                                    "contractorRate:55,contractorHours:2000,healthPct:10,match401k:4,ptoDays:20,"
                                    "workersComp:1,adminPct:2,contractorAdminPct:0}))"))
            check("W-2 true cost unchanged", page.inner_text("#kW2") == money(r["w2Total"]), (page.inner_text("#kW2"), r["w2Total"]))
            check("break-even unchanged", page.inner_text("#kBe") == f"${r['breakEvenRate']:,.2f}",
                  (page.inner_text("#kBe"), r["breakEvenRate"]))

            # --- reverse mode
            rev = json.loads(ctx.eval("JSON.stringify(LoodaW2.reverse(%s))" % json.dumps(DEFAULT)))
            check("reverse headline matches engine", page.inner_text("#revBig") == money(rev["c1099"]["revenue"]),
                  (page.inner_text("#revBig"), money(rev["c1099"]["revenue"])))
            check("reverse hourly matches engine", page.inner_text("#revHourly") == f"${rev['c1099']['hourly']:,.2f}",
                  (page.inner_text("#revHourly"), rev["c1099"]["hourly"]))
            check("reverse day rate matches engine", page.inner_text("#revDaily") == money(rev["c1099"]["daily"]))
            check("reverse gross-up shown", "%" in page.inner_text("#revUp"), page.inner_text("#revUp"))
            body = page.inner_text("#revBody")
            check("reverse table ends at the same take-home",
                  money(rev["w2"]["net"]) in body and money(rev["c1099"]["net"]) in body, body[-200:])
            check("reverse table shows SE tax", "self-employment tax" in body.lower(), body[:200])
            check("naive 7.65% comparison shown", "add-7.65%" in page.inner_text("#revNotes"),
                  page.inner_text("#revNotes")[:160])
            check("hours-at-rate note shown", "hours a year" in page.inner_text("#revNotes"))
            check("compare table has three columns", page.eval_on_selector_all("#compare table thead th", "e => e.length") == 3,
                  page.eval_on_selector_all("#compare table thead th", "e => e.length"))
            check("compare table names the shortcut", "7.65%" in page.inner_text("#compare"))
            check("official source links present",
                  page.eval_on_selector_all("#compare a[href^='https://'], #method a[href^='https://']", "e => e.length") >= 5,
                  page.eval_on_selector_all("#compare a[href^='https://']", "e => e.length"))

            before = page.inner_text("#revBig")
            page.click('label:has(input[name="revTarget"][value="takehome"])')
            page.wait_for_timeout(250)
            after = page.inner_text("#revBig")
            check("take-home mode changes the answer", before != after, (before, after))
            check("take-home hint updated", "after tax" in page.inner_text("#revTargetHint"), page.inner_text("#revTargetHint"))
            page.click('label:has(input[name="revTarget"][value="salary"])')
            page.wait_for_timeout(200)

            page.fill("#revHours", "2000")
            page.wait_for_timeout(250)
            rev2 = json.loads(ctx.eval("JSON.stringify(LoodaW2.reverse(%s))" % json.dumps(dict(DEFAULT, billableHours=2000))))
            check("hour change re-solves the hourly rate", page.inner_text("#revHourly") == f"${rev2['c1099']['hourly']:,.2f}",
                  (page.inner_text("#revHourly"), rev2["c1099"]["hourly"]))
            page.fill("#revHours", "1800")
            page.wait_for_timeout(200)

            rev_noqbi = json.loads(ctx.eval("JSON.stringify(LoodaW2.reverse(%s))" % json.dumps(dict(DEFAULT, qbiOn=False))))
            page.uncheck("#revQbi")
            page.wait_for_timeout(250)
            check("QBI off raises the revenue needed",
                  page.inner_text("#revBig") == money(rev_noqbi["c1099"]["revenue"]) and
                  rev_noqbi["c1099"]["revenue"] > rev["c1099"]["revenue"],
                  (page.inner_text("#revBig"), money(rev_noqbi["c1099"]["revenue"])))
            page.check("#revQbi")
            page.wait_for_timeout(200)

            page.click('label:has(input[name="year"][value="2026"])')
            page.wait_for_timeout(300)
            rev26 = json.loads(ctx.eval("JSON.stringify(LoodaW2.reverse(%s))" % json.dumps(dict(DEFAULT, year=2026))))
            check("tax year switch flows into reverse mode", page.inner_text("#revBig") == money(rev26["c1099"]["revenue"]),
                  (page.inner_text("#revBig"), money(rev26["c1099"]["revenue"])))
            page.click('label:has(input[name="year"][value="2027"])')
            page.wait_for_timeout(200)

            with page.expect_download(timeout=15000) as dl:
                page.click("#pngBtn")
            dl.value.save_as(os.path.join(SHOTS, "card.png"))
            from PIL import Image
            check("PNG card is 1080x1350", Image.open(os.path.join(SHOTS, "card.png")).size == (1080, 1350))

            page.screenshot(path=os.path.join(SHOTS, "desktop.png"), full_page=True)
            check("no overflow at 1280", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))

            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(SHOTS, "mobile.png"), full_page=True)
            over = page.evaluate("""() => {
                const vw = window.innerWidth, bad = [];
                document.querySelectorAll('body *').forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && (r.right > vw + 1.5 || r.left < -1.5)) {
                        const st = getComputedStyle(el);
                        if (st.position === 'absolute' || st.position === 'fixed') return;
                        let a = el.parentElement;
                        while (a && a !== document.body) {
                            const s2 = getComputedStyle(a);
                            if (s2.overflowX === 'auto' || s2.overflowX === 'scroll') return;
                            a = a.parentElement;
                        }
                        bad.push(el.tagName + (el.id ? '#' + el.id : '') + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
                    }
                });
                return bad.slice(0, 5);
            }""")
            check("no element overflows at 390", not over, over)
            check("no sideways scroll at 390", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            check("reverse panel visible at 390", page.is_visible("#revBig"))
            check("reverse big number fits", page.evaluate("(() => {const e=document.getElementById('revBig');return e.getBoundingClientRect().right<=window.innerWidth+1;})()"))

            page.click("#themeBtn")
            page.wait_for_timeout(250)
            page.screenshot(path=os.path.join(SHOTS, "mobile-dark.png"), full_page=True)
            check("dark mode keeps the reverse answer", "$" in page.inner_text("#revBig"), page.inner_text("#revBig"))
            browser.close()
    finally:
        httpd.shutdown()

    failed = [r for r in results if not r["ok"]]
    print(f"\n{len(results) - len(failed)}/{len(results)} browser checks passed")
    with open(os.path.join(HERE, "browser-report.json"), "w") as f:
        json.dump(results, f, indent=1)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
