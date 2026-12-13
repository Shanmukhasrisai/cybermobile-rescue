#!/usr/bin/env bash
# CyberMobilePenTest — Linux installer
set -euo pipefail
cd "$(dirname "$0")"

log()  { printf "\033[1;36m[cmpt]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[cmpt]\033[0m %s\n" "$*" >&2; }
die()  { printf "\033[1;31m[cmpt]\033[0m %s\n" "$*" >&2; exit 1; }

need_root() { [[ $EUID -eq 0 ]] || die "Run as root (sudo $0)"; }

detect_pm() {
  if command -v apt-get >/dev/null; then echo apt
  elif command -v dnf     >/dev/null; then echo dnf
  elif command -v pacman  >/dev/null; then echo pacman
  else die "Unsupported distro (need apt, dnf, or pacman)"; fi
}

install_deps() {
  local pm; pm=$(detect_pm)
  log "Installing system packages via $pm"
  case "$pm" in
    apt)    apt-get update -y
            apt-get install -y python3 python3-venv python3-pip postgresql-client libpq-dev build-essential ;;
    dnf)    dnf install -y python3 python3-pip postgresql libpq-devel gcc ;;
    pacman) pacman -Sy --noconfirm python python-pip postgresql-libs base-devel ;;
  esac
}

setup_venv() {
  log "Creating virtualenv .venv"
  python3 -m venv .venv
  ./.venv/bin/pip install --upgrade pip wheel
  ./.venv/bin/pip install -r requirements.txt
}

has_env_value() {
  local key="$1"
  grep -Eq "^[[:space:]]*(export[[:space:]]+)?${key}=.+" .env
}

setup_env() {
  if [[ ! -f .env ]] || ! has_env_value DATABASE_URL || ! has_env_value SESSION_SECRET; then
    if [[ -f .env ]]; then
      warn "Existing .env lacks DATABASE_URL or SESSION_SECRET — regenerating it from .env.example"
    else
      log "Writing .env from template"
    fi
    cp .env.example .env
  fi

  if grep -q '^SESSION_SECRET=change-me-to-a-long-random-string$' .env; then
    local secret
    secret=$(python3 -c "import secrets; print(secrets.token_urlsafe(48))")
    sed -i "s|^SESSION_SECRET=.*$|SESSION_SECRET=$secret|" .env
  fi
  chmod 600 .env
  warn "Review .env and set DATABASE_URL for your PostgreSQL server."
}

init_db() {
  log "Initialising schema"
  ./.venv/bin/python -m app.cli init
}

seed_admin() {
  local existing
  existing=$(./.venv/bin/python - <<'PY'
from app import db

try:
    print(db.one("SELECT count(*) c FROM users")["c"])
finally:
    db.close_pool()
PY
)
  if [[ "$existing" != "0" ]]; then
    log "Users already exist — skipping admin seed"
    return
  fi
  read -rp "Admin email: " email
  ./.venv/bin/python -m app.cli user add --email "$email" --role admin
}

fix_permissions() {
  mkdir -p "$EVIDENCE_DIR"
  if [[ $EUID -eq 0 && -n "${SUDO_USER:-}" ]]; then
    local group
    group=$(id -gn "$SUDO_USER")
    chown "$SUDO_USER:$group" .env
    chown -R "$SUDO_USER:$group" .venv "$EVIDENCE_DIR"
  fi
}

preflight() {
  log "Running .env preflight validation"
  bash ./scripts/preflight.sh || die "Preflight failed — edit .env and re-run install.sh"
}

main() {
  [[ "${SKIP_SYSTEM:-0}" = "1" ]] || { need_root; install_deps; }
  setup_venv
  setup_env
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
  preflight
  init_db
  seed_admin
  fix_permissions
  log "Done. Start the portal with: ./run.sh"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
