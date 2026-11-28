#!/bin/bash
set -e

# the backend package lives in /app/backend; `uv run` finds it through UV_PROJECT
export PATH="/opt/venv/bin:$PATH"

exec "$@"
