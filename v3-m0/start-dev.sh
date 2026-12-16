#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[Init] Created .env from .env.example (LLM_MODE=mock)"
fi

echo "Starting TS Core (3890) and Python AI Worker (8001)..."
(cd apps/server && npm run dev) &
SERVER_PID=$!

(cd apps/ai-worker && python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload) &
WORKER_PID=$!

trap "kill $SERVER_PID $WORKER_PID 2>/dev/null || true" EXIT INT TERM

echo "Web Console : http://127.0.0.1:3890"
echo "MCP Server  : http://127.0.0.1:3890/mcp"
echo "AI Worker   : http://127.0.0.1:8001/health"
wait
