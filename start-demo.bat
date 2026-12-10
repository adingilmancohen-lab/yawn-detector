@echo off
REM Yawn Detector demo launcher (Windows). Double-click to start everything.
REM 1. Starts the local server (in a small minimized window - leave it open).
REM 2. Opens the detector and the projector overlay in Chrome.
cd /d "%~dp0"

REM Only start the server if it isn't already running.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/ -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "Yawn Detector server - keep this open" /min python -m http.server 8000 --bind 127.0.0.1
  timeout /t 2 /nobreak >nul
)

start chrome --new-window http://localhost:8000/
start chrome --new-window http://localhost:8000/overlay/
