@echo off
cd /d "%~dp0"
start "" /b node loop-preview\local.cjs
timeout /t 1 /nobreak >nul
start "" http://127.0.0.1:47832/
pause
