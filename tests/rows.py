"""Does the measurements of the examples and writes them down in js/rows.js:  python tests/rows.py   (needs playwright and Chrome or Edge)

Run it after a change to the chemistry, or to an example with a table. With --check it only compares: is what is written down still what is measured?
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
FILES = ("util", "data", "react", "chem", "parts", "danger", "world", "graph", "examples", "bench")
script = r"""
const all = {}, list = EXAMPLES.filter((e) => e.table);
for (const [n, ex] of list.entries()) {
  if (n % OF !== WHICH) continue;
  const d = ex.build(), T = validTable(d.settings.table), S = { components: d.components.map((c) => ({ ...c, props: { ...defaultProps(c.type), ...c.props } })), settings: d.settings }, rows = [], t0 = performance.now();
  const read = (col, w) => { if (col.id === '_world') return +w.t.toPrecision(6); const el = w.els.get(col.id), v = col.m ? TYPES[el.c.type].measures.find((q) => q.key === col.k).get(el, w) : Bench.set(el.c, col.k); return Number.isFinite(v) ? +v.toPrecision(5) + 0 : null; };
  if (T.sweep) await Bench.run(S, T, null, read, (r) => { rows.push(r); });
  else {
    const w = new ChemWorld(S), h = Math.min(0.5, Math.max(0.025, (d.settings.rate || 1) / 60)); w.rate = d.settings.rate; let last = null;
    const look = () => { const v = read(T.cols[T.auto.i], w); if (last === null || Math.abs(v - last) >= T.auto.step * 0.999) { last = v; rows.push(T.cols.map((c) => read(c, w))); } };
    look(); while (w.t < ex.until) { w.step(h); look(); }
  }
  let res = ''; try { res = ex.res ? ex.res(rows) : ''; } catch (e) { res = 'FAILED ' + e.message; }
  all[ex.name] = { rows, res, ms: Math.round(performance.now() - t0) };
}
return all;
"""


def work(job):
    which, of = job
    code = "const FONT = 'sans-serif', ROWS = {};\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in FILES).replace("'use strict';", "")
    with sync_playwright() as p:
        for channel in ("chrome", "msedge"):
            try:
                browser = p.chromium.launch(channel=channel)
                break
            except Exception:
                continue
        page = browser.new_page()
        page.goto("about:blank")
        got = page.evaluate(f"(async () => {{const WHICH = {which}, OF = {of};" + code + "\n" + script + "\n})()")
        browser.close()
        return got


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        got = {k: v for part in pool.map(work, [(i, 3) for i in range(3)]) for k, v in part.items()}
    ms = {k: v.pop("ms") for k, v in got.items()}
    out = root / "js" / "rows.js"
    if "--check" in sys.argv:
        had = {json.loads(l.split(": {", 1)[0].strip()): json.loads("{" + l.split(": {", 1)[1].rstrip(",\n")) for l in out.read_text(encoding="utf-8").splitlines() if l.startswith("  \"")}
        far = lambda a, b: abs((a or 0) - (b or 0)) > 0.02 * max(1e-3, abs(a or 0), abs(b or 0))
        bad = [k for k in got if k not in had or len(had[k]["rows"]) != len(got[k]["rows"]) or any(far(a, b) for r, s in zip(had[k]["rows"], got[k]["rows"]) for a, b in zip(r, s))]
        print("BAD  measured differently now: " + ", ".join(bad) if bad else f"ok   {len(got)} examples' measurements are still what is measured")
        sys.exit(bool(bad))
    out.write_text("'use strict';\n// The measurements already done in the examples: written by tests/rows.py, not by hand.\nconst ROWS = {\n" + "".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False, separators=(',', ':'))},\n" for k, v in sorted(got.items())) + "};\n", encoding="utf-8", newline="\n")
    for k, v in got.items():
        print(len(v["rows"]), "rows", ms[k], "ms", k, "|", v["res"], "|", v["rows"][0], v["rows"][-1])
