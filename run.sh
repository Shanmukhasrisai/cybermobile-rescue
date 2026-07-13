#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ -f .env ]] && set -a && . ./.env && set +a
if [[ "${SKIP_PREFLIGHT:-0}" != "1" ]]; then
  bash ./scripts/preflight.sh
fi
HOST="${HOST:-0.0.0.0}"; PORT="${PORT:-8080}"
exec ./.venv/bin/uvicorn app.main:app --host "$HOST" --port "$PORT" "$@"
