#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
if [[ "${SKIP_PREFLIGHT:-0}" != "1" ]]; then
  bash ./scripts/preflight.sh
fi
export EVIDENCE_DIR="${EVIDENCE_DIR:-./data/evidence}"
mkdir -p "$EVIDENCE_DIR"
HOST="${HOST:-0.0.0.0}"
PORT="${PORT:-8080}"
exec ./.venv/bin/python -m uvicorn app.main:app --host "$HOST" --port "$PORT" "$@"
