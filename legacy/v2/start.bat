@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting WorkPlatform server on http://127.0.0.1:3890 ...
start "" "http://127.0.0.1:3890"
node server.mjs
pause
