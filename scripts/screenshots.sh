#!/usr/bin/env bash
# Regenerate docs/screenshots/ (English) and docs/screenshots/es/ (Spanish) from the demo data.
# Each language gets a fresh stack: empty database, seed_demo.py with titles in that language.
set -euo pipefail
cd "$(dirname "$0")/.."
C=(docker compose -p 4dom-shots -f docker-compose.yaml -f docker-compose.screenshots.yaml)
trap '"${C[@]}" --profile shots down >/dev/null 2>&1' EXIT

for lang in en es-ES; do
  echo "== $lang"
  "${C[@]}" down >/dev/null 2>&1
  "${C[@]}" up -d --wait app frontend
  until "${C[@]}" exec -T frontend curl -fsS -o /dev/null http://localhost:5173/; do sleep 2; done
  "${C[@]}" exec -T -e SEED_LANG="$lang" -w /app/backend app uv run python scripts/seed_demo.py
  "${C[@]}" run --rm -e SHOTS_LANG="$lang" -e HOST_UID="$(id -u)" shots
done
