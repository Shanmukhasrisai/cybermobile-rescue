#!/usr/bin/env bash
# CyberMobilePenTest — .env preflight validator
#
# Validates every required environment variable (and common optional ones)
# before install.sh finishes provisioning or run.sh starts the app.
#
# Usage:
#   ./scripts/preflight.sh            # validate ./.env (or current env)
#   ENV_FILE=/path/.env ./scripts/preflight.sh
#   ./scripts/preflight.sh --strict   # treat warnings as errors
#
# Exit codes:
#   0  all required variables valid
#   1  one or more required variables missing/invalid
#   2  .env file missing and no fallback env vars set

set -euo pipefail

STRICT=0
[[ "${1:-}" == "--strict" ]] && STRICT=1

RED='\033[1;31m'; YEL='\033[1;33m'; GRN='\033[1;32m'; CYA='\033[1;36m'; RST='\033[0m'
info() { printf "${CYA}[preflight]${RST} %s\n" "$*"; }
ok()   { printf "${GRN}[  ok  ]${RST} %s\n" "$*"; }
warn() { printf "${YEL}[ warn ]${RST} %s\n" "$*" >&2; WARNS=$((WARNS+1)); }
err()  { printf "${RED}[ fail ]${RST} %s\n" "$*" >&2; ERRORS=$((ERRORS+1)); }

ERRORS=0
WARNS=0

ENV_FILE="${ENV_FILE:-.env}"
if [[ -f "$ENV_FILE" ]]; then
  info "Loading $ENV_FILE"
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
else
  warn "$ENV_FILE not found — validating current environment only"
  if [[ -z "${DATABASE_URL:-}" && -z "${SESSION_SECRET:-}" ]]; then
    err "No .env file and no required variables in environment."
    echo "       Run:  cp .env.example .env  (then edit values)"
    exit 2
  fi
fi

# ---------- required ----------
info "Checking required variables"

# DATABASE_URL — must look like postgres[ql]://user:pass@host[:port]/dbname
if [[ -z "${DATABASE_URL:-}" ]]; then
  err "DATABASE_URL is not set."
else
  if [[ "$DATABASE_URL" =~ ^postgres(ql)?:\/\/[^:]+:[^@]+@[^:/]+(:[0-9]+)?\/[A-Za-z0-9_.-]+ ]]; then
    ok "DATABASE_URL format looks valid"
  else
    err "DATABASE_URL does not match postgresql://user:pass@host[:port]/dbname"
  fi
fi

# SESSION_SECRET — must be present, not the template default, and reasonably long
if [[ -z "${SESSION_SECRET:-}" ]]; then
  err "SESSION_SECRET is not set."
elif [[ "$SESSION_SECRET" == "change-me-to-a-long-random-string" ]]; then
  err "SESSION_SECRET is still the template placeholder. Generate one with:"
  echo "       python3 -c \"import secrets;print(secrets.token_urlsafe(48))\""
elif (( ${#SESSION_SECRET} < 32 )); then
  err "SESSION_SECRET is too short (${#SESSION_SECRET} chars, need >= 32)."
else
  ok "SESSION_SECRET is set (${#SESSION_SECRET} chars)"
fi

# ---------- optional ----------
info "Checking optional variables"

# EVIDENCE_DIR — if set, parent must exist and be writable (dir itself may not yet)
EVIDENCE_DIR="${EVIDENCE_DIR:-./data/evidence}"
parent_dir=$(dirname -- "$EVIDENCE_DIR")
if [[ -d "$EVIDENCE_DIR" ]]; then
  if [[ -w "$EVIDENCE_DIR" ]]; then ok "EVIDENCE_DIR exists and is writable ($EVIDENCE_DIR)"
  else err "EVIDENCE_DIR exists but is not writable: $EVIDENCE_DIR"; fi
elif [[ -d "$parent_dir" && -w "$parent_dir" ]]; then
  ok "EVIDENCE_DIR will be created under writable parent ($parent_dir)"
else
  warn "EVIDENCE_DIR parent '$parent_dir' does not exist or is not writable"
fi

# MAX_UPLOAD_MB — positive integer
MAX_UPLOAD_MB="${MAX_UPLOAD_MB:-500}"
if [[ "$MAX_UPLOAD_MB" =~ ^[1-9][0-9]*$ ]]; then
  ok "MAX_UPLOAD_MB=$MAX_UPLOAD_MB"
else
  err "MAX_UPLOAD_MB must be a positive integer (got '$MAX_UPLOAD_MB')"
fi

# HOST
HOST="${HOST:-0.0.0.0}"
ok "HOST=$HOST"

# PORT — 1..65535
PORT="${PORT:-8080}"
if [[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT >= 1 && PORT <= 65535 )); then
  ok "PORT=$PORT"
else
  err "PORT must be an integer in 1..65535 (got '$PORT')"
fi

# ---------- optional connectivity check ----------
if command -v pg_isready >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  if pg_isready -d "$DATABASE_URL" -t 3 >/dev/null 2>&1; then
    ok "PostgreSQL reachable via DATABASE_URL"
  else
    warn "PostgreSQL not reachable yet (install.sh will initialise the schema when it is)"
  fi
fi

# ---------- summary ----------
echo
if (( ERRORS > 0 )); then
  printf "${RED}Preflight failed:${RST} %d error(s), %d warning(s)\n" "$ERRORS" "$WARNS"
  echo "Fix the errors above (edit $ENV_FILE) and re-run: ./scripts/preflight.sh"
  exit 1
fi
if (( WARNS > 0 && STRICT == 1 )); then
  printf "${RED}Preflight strict mode:${RST} %d warning(s) treated as errors\n" "$WARNS"
  exit 1
fi
printf "${GRN}Preflight OK${RST} — %d warning(s)\n" "$WARNS"
exit 0
