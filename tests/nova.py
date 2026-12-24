"""Nova without an AI: python tests/nova.py   (needs playwright and Chrome or Edge)

Opens the app, and lets Nova's builder (js/nova.js, js/novascene.js) make every set-up it is told about; then holds a conversation with a
stand-in for the provider: a first answer that would not work, which must go back with what is wrong, and a second one that does. Nothing is sent anywhere.
"""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
bad = []


def ok(name, good, info=""):
    print(("ok   " if good else "BAD  ") + name, "" if good else info)
    if not good: bad.append(name)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


BUILD, WRONG, ASK = ['H1 plate on=false stir=true', 'V1 flask on=H1 V=25 mix="hcl 0.1 M, pp 3 drops"', 'V2 burette over=V1 V=50 mix="naoh 0.1 M" open=true', 'P1 phmeter in=V1'], ['V1 flask V=25 mix="unobtainium 3"', 'P1 phmeter in=V9'], 'Build me a titration'
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
answers, asked = [], []


def provider(route):
    asked.append(json.loads(route.request.post_data))
    route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
                  body=json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(answers.pop(0))}]}}]}))


with sync_playwright() as p:
    for channel in ("chrome", "msedge"):
        try:
            browser = p.chromium.launch(channel=channel); break
        except Exception: continue
    page = browser.new_page(); page.on("pageerror", lambda e: ok("no errors on the page", False, str(e)))
    page.context.route("**/generativelanguage.googleapis.com/**", provider)
    page.goto(f"http://127.0.0.1:{server.server_port}/"); page.wait_for_function("window.app && app.novaReady")
    for name, wrong in page.evaluate("""() => {
      const K = NovaScene.KNOWN, sets = Array.isArray(K) ? EXAMPLES.filter((e) => K.includes(e.name)).map((e) => [e.name, NovaScene.linesOf(e.build().components)]) : Object.entries(K);
      return sets.map(([name, parts]) => { app.setScene({ components: [], settings: {} }); const reply = { actions: [{ do: 'build', parts }] }, wrong = app.novaCheck(reply); const note = app.novaAct(reply.actions); return [name, [...wrong, note, ...app.net.errors.map((e) => e.msg)].filter(Boolean)]; });
    }"""): ok(name, not wrong, wrong)
    page.evaluate("() => { app.setScene({ components: [], settings: {} }); WB.ai.set({ provider: 'gemini' }); WB.ai.setKey('gemini', 'not-a-key'); app.openNova(); }")
    answers[:] = [{"reply": "Here it is.", "actions": [{"do": "build", "parts": WRONG}]}, {"reply": "Here it is.", "actions": [{"do": "build", "parts": BUILD}, {"do": "run"}]}]
    page.fill("#nv-input", ASK); page.press("#nv-input", "Enter"); page.wait_for_function("() => !app.novaBusy")
    ok("what would not work goes back to it", len(asked) == 2 and "tried that out" in asked[1]["contents"][-1]["parts"][-1]["text"])
    ok("the second answer is built, and runs", page.evaluate("app.scene.components.length") >= len(BUILD) and page.evaluate("app.running"))
    ok("all of it is one undo step", page.evaluate("app.hIndex") == 0)
    ok("the chat is in the file, the key is not", page.evaluate("(() => { const s = JSON.stringify(app.serialize()); return s.includes('Here it is.') && !s.includes('not-a-key'); })()"))
    browser.close()
print(f"\n{len(bad)} wrong" if bad else "\nEverything is as it should be.")
sys.exit(bool(bad))
