@echo off
chcp 65001 >nul
echo ======================================================
echo   WorkPlatform AI v3.0 (M0) - Starting Dual Process
echo ======================================================

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [Init] Created .env from .env.example (LLM_MODE=mock)
)

start "WorkPlatform TS Core (3891)" cmd /k "cd apps\server && npm run dev"
timeout /t 2 >nul
start "WorkPlatform Python AI Worker (8001)" cmd /k "cd apps\ai-worker && python -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload"

echo.
echo [Ready]
echo   Web Test Console : http://127.0.0.1:3891
echo   MCP Endpoint     : http://127.0.0.1:3891/mcp
echo   Python AI Worker : http://127.0.0.1:8001/health
echo.
pause
