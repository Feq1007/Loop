@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Loop requires Node.js 22. Install Node.js and restart this launcher.
  pause
  exit /b 1
)
node.exe loop-preview\local.cjs --open
if errorlevel 1 pause
