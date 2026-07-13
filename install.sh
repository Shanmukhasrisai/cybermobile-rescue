#!/usr/bin/env bash
# CyberMobilePenTest — Linux installer
set -euo pipefail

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

setup_env() {
  if [[ ! -f .env ]]; then
    log "Writing .env from template"
    cp .env.example .env
    local secret; secret=$(python3 -c "import secrets;print(secrets.token_urlsafe(48))")
    sed -i "s|change-me-to-a-long-random-string|$secret|" .env
    warn "Edit .env and set DATABASE_URL before continuing."
  fi
}

init_db() {
  log "Initialising schema"
  ./.venv/bin/python -m app.cli init
}

seed_admin() {
  local existing
  existing=$(./.venv/bin/python -c "from app import db; print(db.one('SELECT count(*) c FROM users')['c'])")
  if [[ "$existing" != "0" ]]; then
    log "Users already exist — skipping admin seed"
    return
  fi
  read -rp "Admin email: " email
  ./.venv/bin/python -m app.cli user add --email "$email" --role admin
}

preflight() {
  log "Running .env preflight validation"
  bash ./scripts/preflight.sh || die "Preflight failed — edit .env and re-run install.sh"
}

main() {
  [[ "${SKIP_SYSTEM:-0}" = "1" ]] || { need_root; install_deps; }
  setup_venv
  setup_env
  preflight
  init_db
  seed_admin
  log "Done. Start the portal with: ./run.sh"
}

main "$@"
