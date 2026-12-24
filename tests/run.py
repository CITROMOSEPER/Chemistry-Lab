"""Runs the checks in tests/ in Chrome or Edge:  python tests/run.py [chem bench examples]   (needs playwright)"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
FILES = {"chem": ["data", "chem"], "bench": ["data", "chem", "parts", "world"], "examples": ["data", "chem", "parts", "world", "rows", "examples"]}
wrong = 0
with sync_playwright() as p:
    for channel in ("chrome", "msedge"):
        try:
            browser = p.chromium.launch(channel=channel)
            break
        except Exception:
            continue
    for name in [a for a in sys.argv[1:] if a in FILES] or list(FILES):
        code = "const FONT = 'sans-serif';\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in ["util"] + FILES[name]).replace("'use strict';", "") + "\n" + (root / "tests" / f"{name}.js").read_text(encoding="utf-8")
        page = browser.new_page()
        page.on("console", lambda m: print("  ", m.text))
        page.goto("about:blank")
        for r in page.evaluate("(async () => {" + code + "\nreturn runTests();})()"):
            wrong += not r["ok"]
            print(("ok   " if r["ok"] else "BAD  ") + f"{r['name']}: {r['got']}" + ("" if r["ok"] else f"  (wanted {r['want']})"))
        page.close()
    browser.close()
print("Everything is as it should be." if not wrong else f"{wrong} wrong")
sys.exit(bool(wrong))
