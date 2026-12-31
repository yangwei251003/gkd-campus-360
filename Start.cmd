@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if not errorlevel 1 (
  node tools/serve.mjs
) else (
  python -m http.server 8080 --bind 127.0.0.1
)
pause
