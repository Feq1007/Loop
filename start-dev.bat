@echo off
chcp 65001 >nul
echo ======================================================
echo   WorkPlatform v3.5 - Starting Core + Worker + React Web
echo ======================================================

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [Init] Created .env from .env.example (LLM_MODE=mock)
)

if not defined WORKPLATFORM_INTERNAL_SECRET (
  for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "$m = Select-String -Path '.env' -Pattern '^\s*WORKPLATFORM_INTERNAL_SECRET\s*=\s*(\S+)' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) { 'HAS_ENV' }"`) do set "HAS_ENV_INTERNAL_SECRET=%%i"
)
if not defined WORKPLATFORM_INTERNAL_SECRET if not defined HAS_ENV_INTERNAL_SECRET (
  for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')"`) do set "WORKPLATFORM_INTERNAL_SECRET=%%i"
  echo [Init] Generated a per-launch WORKPLATFORM_INTERNAL_SECRET for both processes
)

set "WORKER_PYTHON=python"
if exist "apps\ai-worker\.venv\Scripts\python.exe" (
  set "WORKER_PYTHON=.venv\Scripts\python.exe"
)

start "WorkPlatform TS Core (3891)" cmd /k "cd apps\server && npm run dev"
timeout /t 2 >nul
start "WorkPlatform Python AI Worker (8001)" cmd /k "cd apps\ai-worker && %WORKER_PYTHON% -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload"
start "WorkPlatform React Web (Vite 5173)" cmd /k "npm run dev:web"

echo.
echo [Ready]
echo   React Web (dev)  : http://127.0.0.1:5173
echo   Core (same-origin): http://127.0.0.1:3891  (after npm run build:web)
echo   MCP Endpoint     : http://127.0.0.1:3891/mcp
echo   Python AI Worker : http://127.0.0.1:8001/health
echo.
pause
