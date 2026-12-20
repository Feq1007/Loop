#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[Init] Created .env from .env.example (LLM_MODE=mock)"
fi

if [ -z "${WORKPLATFORM_INTERNAL_SECRET:-}" ]; then
  if ! grep -Eq '^[[:space:]]*WORKPLATFORM_INTERNAL_SECRET[[:space:]]*=[[:space:]]*[^[:space:]]+' .env; then
    export WORKPLATFORM_INTERNAL_SECRET="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
    echo "[Init] Generated a per-launch WORKPLATFORM_INTERNAL_SECRET for both processes"
  fi
fi

echo "Starting TS Core (3891), Python AI Worker (8001) and React Web (Vite 5173)..."
(cd apps/server && npm run dev) &
SERVER_PID=$!

WORKER_PYTHON="python3"
if [ -x "apps/ai-worker/.venv/bin/python" ]; then
  WORKER_PYTHON=".venv/bin/python"
fi

(cd apps/ai-worker && "$WORKER_PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload) &
WORKER_PID=$!

npm run dev:web &
WEB_PID=$!

trap "kill $SERVER_PID $WORKER_PID $WEB_PID 2>/dev/null || true" EXIT INT TERM

echo "React Web   : http://127.0.0.1:5173"
echo "Core        : http://127.0.0.1:3891 (same-origin after npm run build:web)"
echo "MCP Server  : http://127.0.0.1:3891/mcp"
echo "AI Worker   : http://127.0.0.1:8001/health"
wait
