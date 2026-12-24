"""Bundle Chemistry Lab for shipping (as Whiteboard's build.py does).

Run:  python build.py

Produces:
  dist/Chemistry Lab.html     One self-contained file. No server or internet needed; open it by
                            double-clicking (or with Chemistry Lab.bat for an app-style window).
  dist/web/                 The same app as a small website: upload this folder's contents to any
                            https host. Browsers then offer "Install", and it works offline after
                            the first visit.
"""
import base64
import re
import shutil
from pathlib import Path

root = Path(__file__).parent
dist = root / "dist"
html = (root / "index.html").read_text(encoding="utf-8")


def inline_css(m):
    return "<style>\n" + (root / m.group(1)).read_text(encoding="utf-8") + "\n</style>"


# The scripts are deferred in index.html (they run after the page is read): inlined, they go to the
# end of the body, in the same order, so they still find the whole page there.
scripts = []


def take_js(m):
    code = (root / m.group(1)).read_text(encoding="utf-8")
    scripts.append("<script>\n" + code.replace("</script", "<\\/script") + "\n</script>")
    return ""


html, n_css = re.subn(r'<link rel="stylesheet" href="([^"]+)">', inline_css, html)
html, n_js = re.subn(r'<script defer src="([^"]+)"></script>\n?', take_js, html)
html = html.replace("</body>", "\n".join(scripts) + "\n</body>")

# --- Website (installable, offline-capable) ---
web = dist / "web"
if web.exists():
    shutil.rmtree(web)
(web / "icons").mkdir(parents=True)
(web / "index.html").write_text(html, encoding="utf-8", newline="\n")
for name in ("manifest.webmanifest", "sw.js", ".nojekyll"):
    shutil.copy(root / name, web / name)
for icon in (root / "icons").iterdir():
    shutil.copy(icon, web / "icons" / icon.name)
# The notices for third-party code travel with the built app.
shutil.copy(root / "THIRD-PARTY-NOTICES.md", web / "THIRD-PARTY-NOTICES.md")
shutil.copy(root / "THIRD-PARTY-NOTICES.md", dist / "THIRD-PARTY-NOTICES.md")
# pdf.js is loaded only when a PDF is opened, from js/vendor/ next to the page (too big to inline).
shutil.copytree(root / "js" / "vendor", web / "js" / "vendor")

# --- Single file (opened from disk: no manifest or separate icon files there) ---
icon_uri = "data:image/svg+xml;base64," + base64.b64encode((root / "icons" / "icon.svg").read_bytes()).decode()
single = re.sub(r'<link rel="manifest"[^>]*>\n?', "", html)
single = re.sub(r'<link rel="apple-touch-icon"[^>]*>\n?', "", single)
single = single.replace('href="icons/icon.svg"', f'href="{icon_uri}"')
out = dist / "Chemistry Lab.html"
out.write_text(single, encoding="utf-8", newline="\n")
(dist / "Chemistry Lab.bat").write_text(
    "@echo off\r\n"
    "rem Opens Chemistry Lab.html (in this same folder) in its own app window, without browser tabs or address bar.\r\n"
    "rem Uses Edge, which every Windows PC has; falls back to Chrome.\r\n"
    'set "PAGE=%~dp0Chemistry Lab.html"\r\n'
    'set "URL=file:///%PAGE:\\=/%"\r\n'
    'start "" msedge --app="%URL%" || start "" chrome --app="%URL%"\r\n',
    encoding="utf-8", newline="")

print(f"{n_css} stylesheets and {n_js} scripts inlined")
print(f"Single file: {out} ({out.stat().st_size // 1024} KB)")
print(f"Website:     {web}  ({', '.join(sorted(p.name for p in web.iterdir()))})")
