#!/usr/bin/env bash
# Dump the database and evidence directory into ./backups/
set -euo pipefail
cd "$(dirname "$0")"
if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
: "${DATABASE_URL:?DATABASE_URL required}"
EVIDENCE_DIR="${EVIDENCE_DIR:-./data/evidence}"
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
out="backups/cmpt-$stamp"
pg_dump "$DATABASE_URL" > "$out.sql"
if [[ -d "$EVIDENCE_DIR" ]]; then
  tar czf "$out-evidence.tgz" \
    -C "$(dirname "$EVIDENCE_DIR")" "$(basename "$EVIDENCE_DIR")"
  echo "Wrote $out.sql and $out-evidence.tgz"
else
  echo "Wrote $out.sql (evidence directory $EVIDENCE_DIR does not exist)"
fi
