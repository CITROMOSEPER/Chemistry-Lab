@echo off
rem Opens Chemistry Lab.html (in this same folder) in its own app window, without browser tabs or address bar.
rem Uses Edge, which every Windows PC has; falls back to Chrome.
set "PAGE=%~dp0Chemistry Lab.html"
set "URL=file:///%PAGE:\=/%"
start "" msedge --app="%URL%" || start "" chrome --app="%URL%"
