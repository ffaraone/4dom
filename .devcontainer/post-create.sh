#!/usr/bin/env bash
set -euo pipefail
cd /workspace/backend
uv sync --all-extras
cd /workspace/frontend
npm install
echo
echo "Ready. Start the servers with:"
echo "  make backend    # alembic upgrade + uvicorn on :8000"
echo "  make frontend   # vite on :5173"
