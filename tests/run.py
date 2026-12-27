"""Runs the checks in tests/ in Chrome or Edge:  python tests/run.py [chem bench examples]   (needs playwright)"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
FILES = {"chem": ["data", "react", "chem"], "bench": ["data", "react", "chem", "parts", "danger", "world"], "examples": ["data", "react", "chem", "parts", "danger", "world", "rows", "examples"]}
PARTS = {"examples": 4}   # (the slow ones are done in so many parts, side by side)


def check(job):
    name, which, of = job
    lines, wrong = [], 0
    code = "const FONT = 'sans-serif';\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in ["util"] + FILES[name]).replace("'use strict';", "") + f"\nconst WHICH = {which}, OF = {of};\n" + (root / "tests" / f"{name}.js").read_text(encoding="utf-8")
    with sync_playwright() as p:
        for channel in ("chrome", "msedge"):
            try:
                browser = p.chromium.launch(channel=channel)
                break
            except Exception:
                continue
        page = browser.new_page()
        page.on("console", lambda m: lines.append("   " + m.text))
        page.goto("about:blank")
        for r in page.evaluate("(async () => {" + code + "\nreturn runTests();})()"):
            wrong += not r["ok"]
            lines.append(("ok   " if r["ok"] else "BAD  ") + f"{r['name']}: {r['got']}" + ("" if r["ok"] else f"  (wanted {r['want']})"))
        browser.close()
    return lines, wrong


if __name__ == "__main__":
    jobs = [(name, i, PARTS.get(name, 1)) for name in [a for a in sys.argv[1:] if a in FILES] or list(FILES) for i in range(PARTS.get(name, 1))]
    wrong = 0
    with ProcessPoolExecutor(3) as pool:
        for lines, bad in pool.map(check, jobs):
            print("\n".join(lines))
            wrong += bad
    print("Everything is as it should be." if not wrong else f"{wrong} wrong")
    sys.exit(bool(wrong))
