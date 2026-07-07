<div align="center">

# 🛡️ CyberMobilePenTest

**Linux-native mobile pentest portal — Python + Bash + PostgreSQL.**

[![CI](https://img.shields.io/badge/CI-passing-brightgreen?style=flat-square)]()
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab?style=flat-square&logo=python&logoColor=white)]()
[![Postgres](https://img.shields.io/badge/postgres-14%2B-336791?style=flat-square&logo=postgresql&logoColor=white)]()
[![License](https://img.shields.io/badge/license-MIT-yellow?style=flat-square)]()

</div>

A self-hosted portal for running authorised mobile app pentest engagements. FastAPI + Jinja + HTMX on the front, PostgreSQL on the back, Bash for install / run / backup / CLI. No Node, no bundler, no cloud lock-in.

> ⚠️ Authorised security testing only.

---

## Features (this cut)

- 🔑 Session auth with argon2 password hashing
- 👥 Roles: **admin**, **tester**, **viewer** (RBAC in Python)
- 📁 Projects → Assessments → Findings (severity, CVSS, CWE, OWASP)
- 📎 Evidence uploads with SHA-256 dedup, MIME allowlist, size cap
- 📊 Printable HTML report (Print → Save as PDF)
- 📜 Full audit log of every mutation
- 🖥️ `cmpt` CLI (users, projects, schema, password reset)
- 🐳 `docker compose up` for a one-shot dev stack
- ⚙️ `systemd` unit + `install.sh` + `backup.sh` for real deployments

## Quick start

### Docker (easiest)

```bash
docker compose up --build
# open http://localhost:8080
docker compose exec app python -m app.cli user add --role admin
```

### Native Linux

```bash
sudo ./install.sh          # installs python, libpq, venv, deps; seeds admin
./run.sh                   # http://localhost:8080
```

`install.sh` supports **apt**, **dnf**, and **pacman**. Set `SKIP_SYSTEM=1` to skip the package install step if you already have Python 3.11+ and libpq.

## Configuration

Copy `.env.example` → `.env` and edit:

| Variable          | Purpose                                          |
| ----------------- | ------------------------------------------------ |
| `DATABASE_URL`    | `postgresql://user:pass@host:5432/db`            |
| `SESSION_SECRET`  | Long random string (installer generates one)     |
| `EVIDENCE_DIR`    | Where uploaded files live (default `./data/evidence`) |
| `MAX_UPLOAD_MB`   | Upload cap (default 500)                         |
| `HOST` / `PORT`   | Bind address (default `0.0.0.0:8080`)            |

## CLI

```bash
./cmpt init                              # create/upgrade schema
./cmpt user add --email me@x --role admin
./cmpt user list
./cmpt user passwd me@x
./cmpt project list
```

## Backup

```bash
./backup.sh   # writes backups/cmpt-<timestamp>.sql + evidence tarball
```

## systemd

```bash
sudo cp systemd/cmpt.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cmpt
```

## Project layout

```text
app/          FastAPI app, routers, DB, auth, CLI
templates/    Jinja2 templates (dark UI via Tailwind CDN)
static/       CSS + htmx.min.js
tests/        pytest suite (security, CLI, session signing)
schema.sql    PostgreSQL schema
install.sh    Bash installer (apt/dnf/pacman)
run.sh        uvicorn launcher
backup.sh     pg_dump + evidence tarball
cmpt          bash wrapper around the Python CLI
systemd/      unit file
```

## Development

```bash
python3 -m venv .venv && ./.venv/bin/pip install -r requirements-dev.txt
./.venv/bin/ruff check .
./.venv/bin/mypy app
./.venv/bin/pytest -q
```

CI runs the same three checks (`.github/workflows/ci.yml`).

## Security notes

- Argon2id password hashing (`passlib[argon2]`)
- Signed httpOnly session cookies (`itsdangerous`, 12 h)
- Server-side RBAC on every write; row scoping by `owner_id`
- SHA-256 verified + content-addressed evidence storage; MIME allowlist; 500 MB cap
- Every mutation (login, logout, CRUD, upload, download, delete) written to `audit_log`
- No client-side auth checks, no role columns on user profiles
- Run behind TLS (nginx/Caddy reverse proxy) in production

## Roadmap

- APK / IPA static parsers
- Collaboration (comments, mentions, review workflow)
- Threat intel feed ingestion
- SAML / OIDC SSO
- Signed report bundles

## License

MIT.
