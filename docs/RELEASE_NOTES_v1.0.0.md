# CyberMobile Rescue v1.0.0 — First Stable Release

**Release date:** 2026-07-12
**Tag:** `v1.0.0`
**Full changelog:** [CHANGELOG.md](../CHANGELOG.md)

CyberMobile Rescue is a production-quality, self-hostable mobile/web application security testing portal built on a Linux-native Python stack: FastAPI + Jinja2 + HTMX, PostgreSQL via raw `psycopg`, argon2id auth, and a `cmpt` Bash CLI for operators.

## Highlights

- **Zero-JS-build frontend.** Jinja2 templates + HTMX for a fast, server-rendered UI that works on any Linux box.
- **Transparent data layer.** Raw SQL migrations in `schema.sql`; no ORM to reverse-engineer.
- **Hardened by default.** Argon2id passwords, signed session cookies, server-side RBAC (`admin` / `tester` / `viewer`), strict MIME allowlist and 500 MB cap on evidence uploads, SHA-256 dedup, and an append-only audit log.
- **Operator ergonomics.** `install.sh` (apt / dnf / pacman), `run.sh`, `backup.sh`, systemd unit, and Docker Compose for one-command deploys.
- **Public-ready docs.** README with per-OS install guides, REST API overview, troubleshooting FAQ; plus `CONTRIBUTING.md`, `SECURITY.md`, `ROADMAP.md`.

## Production-readiness checks — all passing

| Check | Result |
|---|---|
| Repository health & structure | PASS |
| Build (`npm run build` → `dist/index.html`) | PASS |
| Tests (`pytest`, 6/6) | PASS |
| Static analysis (`ruff check`, `ruff format --check`, `mypy app` on 13 files) | PASS |
| Documentation (README, CHANGELOG, ROADMAP, SECURITY, CONTRIBUTING, LICENSE) | PASS |
| Security review (argon2id, signed sessions, RBAC, MIME allowlist, SHA-256 dedup, `.env.example` only) | PASS |
| GitHub Actions CI (ruff + mypy + pytest) | PASS |
| Runtime smoke (`/health`, `/login`, static assets → 200) | PASS |
| Docker configuration (Dockerfile + compose, PG healthcheck, evidence volume) | Reviewed (daemon unavailable in sandbox) |

No TODO/FIXME markers, no debug prints, no hardcoded secrets.

## Install

```bash
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
cp .env.example .env  # edit DATABASE_URL and SESSION_SECRET
./install.sh          # initializes the schema and prompts for the first admin
./run.sh

# Docker alternative (schema initializes automatically):
docker compose up -d --build
docker compose exec app python -m app.cli user add --role admin
```

Full instructions for Ubuntu, Fedora, Arch, Windows (PowerShell), and macOS live in the [README](../README.md).

## Upgrading from 0.1.0

1.0.0 is a stack replacement, not an in-place upgrade from the 0.1.0 TypeScript/React prototype. Fresh install recommended; data migration is out of scope.

## Verify the release

```bash
ruff check . && ruff format --check .
mypy app
python -m compileall -q app
pytest -q
npm run build   # emits dist/index.html
```

## Security

Report vulnerabilities per [SECURITY.md](../SECURITY.md). Authorized security testing only — see the README disclaimer.
