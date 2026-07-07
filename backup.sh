#!/usr/bin/env bash
# Dump the database and evidence directory into ./backups/
set -euo pipefail
cd "$(dirname "$0")"
[[ -f .env ]] && set -a && . ./.env && set +a
: "${DATABASE_URL:?DATABASE_URL required}"
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
out="backups/cmpt-$stamp"
pg_dump "$DATABASE_URL" > "$out.sql"
tar czf "$out-evidence.tgz" -C data evidence 2>/dev/null || true
echo "Wrote $out.sql and $out-evidence.tgz"
