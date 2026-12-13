<div align="center">

<img src="docs/images/dashboard.png" alt="CyberMobile Rescue" width="100%" />

# 🛡️ CyberMobile Rescue

**A Linux-native, self-hosted portal for authorized mobile application penetration tests.**

Python · FastAPI · PostgreSQL · Bash · Docker — no Node toolchain, no cloud lock-in.

[![CI](https://github.com/Shanmukhasrisai/cybermobile-rescue/actions/workflows/ci.yml/badge.svg)](https://github.com/Shanmukhasrisai/cybermobile-rescue/actions/workflows/ci.yml)
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14%2B-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0-blue)](CHANGELOG.md)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Screenshots](#screenshots)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Requirements](#requirements)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
  - [Linux](#linux)
  - [Windows (PowerShell)](#windows-powershell)
  - [macOS](#macos)
  - [Docker](#docker)
  - [Manual (no Docker)](#manual-no-docker)
- [Configuration](#configuration)
- [Environment Variables](#environment-variables)
- [Running in Development Mode](#running-in-development-mode)
- [Production Deployment](#production-deployment)
- [REST API Overview](#rest-api-overview)
- [Authentication](#authentication)
- [Security Features](#security-features)
- [CLI Commands](#cli-commands)
- [Backup and Restore](#backup-and-restore)
- [Logs](#logs)
- [Testing](#testing)
- [Developer Guide](#developer-guide)
- [Troubleshooting](#troubleshooting)
- [FAQ](#faq)
- [Contributing](#contributing)
- [Security Policy](#security-policy)
- [Roadmap](#roadmap)
- [Changelog](#changelog)
- [License](#license)
- [Credits](#credits)
- [Disclaimer](#disclaimer)

---

## Overview

**CyberMobile Rescue** is a self-hosted web portal for organizing authorized
mobile application penetration tests. It gives a small team a shared place to
track engagements, capture findings, and store evidence — without leaking client
data to a SaaS provider.

It runs on any modern Linux box (Ubuntu, Debian, Kali, Parrot, Fedora, Arch), in
Docker, or on macOS / Windows for development. The whole stack is Python +
Bash + PostgreSQL: no Node build step, no bundler, no proprietary services.

---

## Features

- 🔑 **Session auth** with argon2id password hashing and signed cookies
- 👥 **RBAC** — `admin`, `tester`, `viewer` enforced server-side
- 📁 **Projects → Assessments → Findings** with full CRUD, CVSS, CWE, OWASP MASVS/MASTG, and status workflows
- ✅ **Test cases** with repeatable procedures, execution results, and MASVS coverage
- 📎 **Evidence vault** — SHA-256 dedup, MIME allowlist, 500 MB cap, tags, custody metadata, previews, and activity
- 📦 **APK analysis** — manifest, package/SDK data, debug/backup flags, exported components, permissions, and MASVS checks
- 🍎 **IPA analysis** — Info.plist, bundle identity, ATS, URL schemes, mobileprovision entitlements, and Mach-O checks
- 📡 **Dynamic testing** — persistent Frida/SSL-pinning/root-bypass checklists plus hook and HTTP logs linked to findings
- 🛡️ **Threat intelligence** — on-demand NVD/CISA KEV refresh and private offline advisories linked to SDKs and findings
- 📊 **Dashboard & printable reports** — scoped KPIs, severity charts, executive summaries, coverage, HTML export, and Print → Save as PDF
- 📜 **Append-only audit log** enforced by PostgreSQL
- 🖥️ **`cmpt` CLI** for user & schema management
- 🐳 **Docker Compose** for a one-shot dev stack
- ⚙️ **systemd unit**, `install.sh`, `backup.sh` for real deployments
- ✅ **CI** on every push: `ruff` + `mypy` + `pytest`

> Additional planned integrations and reviewer workflows are tracked on the [Roadmap](ROADMAP.md).

---

## Architecture

```text
                    ┌────────────────────────────┐
   Browser ──HTTP──▶│  FastAPI + Jinja2 + HTMX   │
                    │  (uvicorn, port 8080)      │
                    └──────────────┬─────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
      ┌──────────────┐   ┌──────────────────┐   ┌─────────────────┐
      │  PostgreSQL  │   │  Evidence store  │   │   Audit log     │
      │  (psycopg3)  │   │  (content-addr.  │   │   (Postgres)    │
      │              │   │   SHA-256 files) │   │                 │
      └──────────────┘   └──────────────────┘   └─────────────────┘
```

Auth uses server-side sessions (argon2 + `itsdangerous` signed cookies). RBAC is
enforced by server-side authorization helpers and role checks on write routes. Evidence files are stored
on disk under `$EVIDENCE_DIR`, keyed by SHA-256, with metadata in Postgres.

---

## Screenshots

> Interface design references are shipped under `docs/images/`.

| Dashboard | Reporting | Evidence Vault |
|---|---|---|
| ![Dashboard](docs/images/dashboard.png) | ![Reporting](docs/images/reporting.png) | ![Evidence Vault](docs/images/evidence-vault.png) |

| APK Analysis | IPA Analysis | Dynamic Testing | Threat Intel |
|---|---|---|---|
| ![APK](docs/images/apk-analysis.png) | ![IPA](docs/images/ipa-analysis.png) | ![Dynamic](docs/images/dynamic-testing.png) | ![Threat Intel](docs/images/threat-intel.png) |

---

## Technology Stack

| Layer            | Choice                                                |
| ---------------- | ----------------------------------------------------- |
| Web framework    | [FastAPI](https://fastapi.tiangolo.com/) 0.115        |
| ASGI server      | [uvicorn](https://www.uvicorn.org/) 0.32              |
| Templating       | Jinja2 + [HTMX](https://htmx.org/) (no JS build)      |
| Styling          | Custom dark-theme CSS design tokens                   |
| Binary analysis  | androguard 4.1 + Python plist/Mach-O parsers          |
| Database         | PostgreSQL 14+ via `psycopg[binary]` 3.2              |
| Password hashing | `passlib[argon2]` (argon2id)                          |
| Sessions         | `itsdangerous` signed cookies                         |
| Uploads          | `python-multipart`, SHA-256 content addressing        |
| CLI              | `argparse` + Bash wrapper (`./cmpt`)                  |
| Tests            | `pytest` + `httpx`                                    |
| Lint / types     | `ruff` + `mypy`                                       |
| CI               | GitHub Actions                                        |
| Container        | Docker + Docker Compose                               |

---

## Project Structure

```text
.
├── app/                    FastAPI app
│   ├── main.py             App factory + router mounting
│   ├── auth.py             Login, sessions, RBAC decorator
│   ├── db.py               psycopg pool + query helpers
│   ├── security.py         Hashing, SHA-256, MIME, safe filenames
│   ├── config.py           Settings loader (dotenv)
│   ├── cli.py              `cmpt` CLI entry point
│   └── routers/            projects, assessments, findings, evidence, reports
├── templates/              Jinja2 templates (base, dashboard, forms, report)
├── static/                 CSS, htmx.min.js, landing page
├── tests/                  pytest suite (security, CLI, session signing)
├── schema.sql              PostgreSQL schema
├── systemd/cmpt.service    systemd unit
├── docs/images/            README screenshots
├── install.sh              apt/dnf/pacman installer
├── run.sh                  uvicorn launcher
├── backup.sh               pg_dump + evidence tarball
├── cmpt                    Bash wrapper for `python -m app.cli`
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── requirements-dev.txt
└── .github/workflows/ci.yml
```

---

## Requirements

- **Python** 3.11 or newer
- **PostgreSQL** 14 or newer (or use the bundled Docker Compose stack)
- **libpq** headers (for `psycopg` on native installs)
- **Bash** 4+ (for the installer, CLI wrapper, and backup script)
- **Docker** 24+ and Docker Compose v2 (optional, for containerized runs)

---

## Prerequisites

Before running `install.sh`, make sure these system packages and minimum versions are present. `install.sh` installs them automatically on apt/dnf/pacman systems, but you may need to install them yourself on restricted environments or when using `SKIP_SYSTEM=1`.

### Required runtime

| Dependency | Minimum version | Why it is needed |
| ---------- | --------------- | ---------------- |
| Python     | 3.11            | FastAPI app runtime and `python3 -m venv` |
| PostgreSQL | 14              | Relational database for app data and audit log |
| Bash       | 4.0             | `install.sh`, `run.sh`, `backup.sh`, and `./cmpt` wrapper |
| Git        | 2.0             | Cloning the repository |

### System packages by distro

#### Ubuntu / Debian / Kali / Parrot OS

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip \
                    postgresql-client libpq-dev build-essential git
```

- `python3-venv` is required to create the `.venv` virtual environment.
- `libpq-dev` and `build-essential` are required to compile `psycopg` if a wheel is unavailable.
- `postgresql-client` provides `psql` for `backup.sh` and manual inspection.

#### Fedora

```bash
sudo dnf install -y python3 python3-pip postgresql libpq-devel gcc git
```

#### Arch Linux

```bash
sudo pacman -Sy --noconfirm python python-pip postgresql-libs base-devel git
```

### Optional but recommended

| Dependency | Minimum version | Purpose |
| ---------- | --------------- | ------- |
| Docker     | 24.0            | Containerized deployment via `docker compose` |
| Docker Compose | v2          | Declared in `docker-compose.yml` |

### Verifying prerequisites

```bash
python3 --version   # expect 3.11 or newer
bash --version      # expect 4.0 or newer
psql --version      # expect PostgreSQL 14 or newer
```

If any check fails, install the missing package for your distribution before running `install.sh`.

### .env preflight

Before `install.sh` initialises the database and before `run.sh` starts the app, a preflight validator runs automatically:

```bash
./scripts/preflight.sh            # validate ./.env
ENV_FILE=/path/.env ./scripts/preflight.sh
./scripts/preflight.sh --strict   # treat warnings as errors
```

It checks that required variables are set and well-formed (`DATABASE_URL` shape, `SESSION_SECRET` present, not the placeholder, ≥ 32 chars) and sanity-checks common optionals (`EVIDENCE_DIR` writable, `MAX_UPLOAD_MB` positive int, `PORT` in 1–65535). If `pg_isready` is available it also probes PostgreSQL. Exit code `1` = validation failed, `2` = no `.env` and no fallback env vars. Skip on `run.sh` with `SKIP_PREFLIGHT=1` (not recommended).

---


## Installation

### Linux

#### Ubuntu / Debian / Kali / Parrot OS

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip \
                    postgresql-client libpq-dev build-essential git
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
sudo ./install.sh
./run.sh
```

#### Fedora

```bash
sudo dnf install -y python3 python3-pip postgresql libpq-devel gcc git
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
sudo ./install.sh
./run.sh
```

#### Arch Linux

```bash
sudo pacman -Sy --noconfirm python python-pip postgresql-libs base-devel git
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
sudo ./install.sh
./run.sh
```

`install.sh` auto-detects **apt**, **dnf**, and **pacman**. Set
`SKIP_SYSTEM=1` to skip system package installation if you already have
Python 3.11+ and libpq. When run through `sudo`, it returns `.env`, `.venv`,
and the evidence directory to the invoking user so `./run.sh` works without root.

### Windows (PowerShell)

Windows is supported for development. Production deployments target Linux.

```powershell
# 1. Install prerequisites (run PowerShell as Administrator)
winget install --id Python.Python.3.12 -e
winget install --id Git.Git -e
winget install --id Docker.DockerDesktop -e   # optional

# 2. Clone and set up a virtual environment
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 3. Configure
Copy-Item .env.example .env
notepad .env    # set DATABASE_URL and SESSION_SECRET

# 4. Initialize schema and run
python -m app.cli init
python -m app.cli user add --role admin
uvicorn app.main:app --host 0.0.0.0 --port 8080
```

Then open <http://localhost:8080>. On Windows the easiest way to get
PostgreSQL is Docker Desktop (see [Docker](#docker) below).

### macOS

```bash
# 1. Install prerequisites
brew install python@3.12 postgresql@16 git
brew install --cask docker    # optional

# 2. Clone and set up
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 3. Configure and run
cp .env.example .env
$EDITOR .env
python -m app.cli init
python -m app.cli user add --role admin
./run.sh
```

### Docker

The Compose stack starts PostgreSQL and the app together.

```bash
cp .env.example .env
# Edit .env and replace SESSION_SECRET with a long random value.
docker compose up --build          # initialize the schema and start (foreground)
docker compose up -d --build       # start (detached)
docker compose logs -f app         # tail app logs
docker compose restart app         # restart just the app
docker compose down                # stop and remove containers
docker compose down -v             # stop and delete volumes (destroys data)

# Create the first admin user
docker compose exec app python -m app.cli user add --role admin
```

Open <http://localhost:8080>.

### Manual (no Docker)

```bash
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
python3 -m venv .venv
source .venv/bin/activate                # Linux/macOS
# .\.venv\Scripts\Activate.ps1           # Windows PowerShell
pip install -r requirements.txt
cp .env.example .env                     # then edit DATABASE_URL / SESSION_SECRET
python -m app.cli init                   # create/upgrade schema
python -m app.cli user add --role admin  # seed the first admin
./run.sh                                 # or: uvicorn app.main:app --port 8080
```

---

## Configuration

All configuration is read from environment variables. In development the app
loads them from a `.env` file in the project root. A template is provided as
[`.env.example`](.env.example) — you must copy it to `.env` and edit the values
before the portal can start.

`install.sh` copies `.env.example` to `.env` when configuration is absent or
incomplete, generates a random `SESSION_SECRET`, and warns you to review
`DATABASE_URL` before preflight and schema initialization.

Generate a strong `SESSION_SECRET` manually:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

---

## Environment Variables

Variables marked **Required** must be set before running the application.
`install.sh` creates `.env` from `.env.example` when it is absent or incomplete,
generates a random `SESSION_SECRET`, exports the values, and runs preflight before
initializing the schema. PostgreSQL must therefore be reachable through
`DATABASE_URL` during installation.

| Variable          | Required | Default                                             | Purpose                                                        |
| ----------------- | :------: | --------------------------------------------------- | -------------------------------------------------------------- |
| `DATABASE_URL`    | ✅       | `postgresql://cmpt:cmpt@localhost:5432/cmpt`        | PostgreSQL connection string used by the portal and CLI.       |
| `SESSION_SECRET`  | ✅       | `dev-insecure-secret` (app fallback; preflight rejects it) | Signs session cookies. Use a 48+ char random value in prod. |
| `EVIDENCE_DIR`    |          | `./data/evidence`                                   | Directory for uploaded evidence (content-addressed by SHA-256).|
| `MAX_UPLOAD_MB`   |          | `500`                                               | Maximum upload size (megabytes).                               |
| `HOST`            |          | `0.0.0.0`                                           | Bind address for uvicorn.                                      |
| `PORT`            |          | `8080`                                              | Bind port for uvicorn.                                         |

### Pre-run checklist

1. Ensure `.env.example` exists in the project root.
2. Copy it to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Edit `.env` and set a real `DATABASE_URL`.
4. Change `SESSION_SECRET` to a long random string (or let `install.sh` generate one).
5. Verify the PostgreSQL user/database from `DATABASE_URL` exists and is reachable.

---

## Running in Development Mode

```bash
source .venv/bin/activate
uvicorn app.main:app --reload --host 127.0.0.1 --port 8080
```

`--reload` restarts the server on file changes. Run the test suite in a
second terminal (see [Testing](#testing)).

---

## Production Deployment

1. Provision Linux + PostgreSQL, then run `sudo ./install.sh`.
2. Put the app behind a TLS-terminating reverse proxy (nginx or Caddy).
3. Install the systemd unit:

   ```bash
   sudo cp systemd/cmpt.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now cmpt
   sudo systemctl status cmpt
   ```

4. The supplied unit assumes user `cmpt` and files in `/opt/cmpt`; create those or adjust `User`, `WorkingDirectory`, and `EnvironmentFile` to match your installation before enabling it.
5. Schedule `backup.sh` via cron or a systemd timer.
6. Restrict PostgreSQL access to localhost (or a private network).
7. Rotate `SESSION_SECRET` if it was ever committed or shared.

---

## REST API Overview

The portal is server-rendered (Jinja2 + HTMX). Endpoints return HTML fragments
suitable for HTMX swaps, not JSON. A dedicated JSON API is **Planned**.

| Method | Path                                    | Purpose                                    |
| ------ | --------------------------------------- | ------------------------------------------ |
| GET    | `/`                                     | Dashboard (counts, recent activity)        |
| GET / POST | `/login`, `POST /logout`            | Session auth                               |
| GET / POST | `/projects`                         | List / create projects                     |
| GET    | `/projects/{id}`                        | Project detail                             |
| POST   | `/projects/{id}/edit`, `/delete`        | Update / delete project                    |
| POST   | `/projects/{id}/assessments`            | Create assessment                          |
| GET    | `/assessments/{id}`                     | Assessment detail                          |
| GET    | `/findings`                             | Scoped finding register                    |
| POST   | `/assessments/{id}/findings`            | Create finding                             |
| POST   | `/findings/{id}/edit`, `/delete`        | Update / delete finding                    |
| GET / POST | `/test-cases`, `/test-cases/create` | Test-case catalog / create                 |
| GET    | `/test-cases/{id}`                      | Test-case detail and execution             |
| POST   | `/assessments/{id}/evidence`            | Upload evidence with tags/custody notes    |
| GET    | `/evidence`                             | Evidence inventory and inspector           |
| GET    | `/evidence/{id}/preview`, `/download`   | Authorized, audit-logged artifact access   |
| GET / POST | `/analysis/apk`, `/analysis/ipa`    | Binary inventory; `/upload` analyzes files |
| GET    | `/analysis/item/{id}`                   | Persisted binary analysis                  |
| GET / POST | `/dynamic`, `/dynamic/create`       | Dynamic runs / create with checklist       |
| GET    | `/dynamic/{id}`                         | Checklist and hook/HTTP workspace          |
| GET    | `/threat-intel`                         | Advisories and scoped SDK/finding links    |
| POST   | `/threat-intel/refresh`                 | On-demand NVD and CISA KEV refresh         |
| GET    | `/assessments/{id}/report`              | Printable HTML report                      |
| GET    | `/assessments/{id}/report.html`         | Audit-logged HTML report export            |

---

## Authentication

- Passwords are hashed with **argon2id** (`passlib[argon2]`).
- Sessions are stored in **signed, httpOnly cookies** (`itsdangerous`, 12-hour
  lifetime).
- Every mutation is authorized by server-side role and ownership checks.
- Row scoping is enforced in SQL against `owner_id` (and team membership when
  added).
- No client-side auth checks; no role columns on user profiles.

---

## Security Features

| Area              | Implementation                                                                 |
| ----------------- | ------------------------------------------------------------------------------ |
| Password hashing  | argon2id via `passlib[argon2]`                                                 |
| Session cookies   | signed with `itsdangerous`, httpOnly, 12-hour TTL                              |
| Authorization     | server-side RBAC (`admin` / `tester` / `viewer`) + row scoping                 |
| Input validation  | FastAPI form parsing, UUID path validation, explicit field validators         |
| Upload safety     | SHA-256 content addressing, MIME allowlist, 500 MB cap, path sanitization      |
| SQL               | parameterized queries only (`psycopg`), no string concatenation                |
| Audit log         | every login, logout, CRUD, upload, download, delete written to `audit_log`     |
| Secrets           | read from `.env` / environment; never committed; installer generates one       |
| Transport         | run behind nginx/Caddy with TLS in production                                  |

Rate limiting is **not** built in — put the app behind a reverse proxy (nginx
`limit_req`, Caddy `rate_limit`, or Cloudflare) if you need it.

---

## CLI Commands

The `./cmpt` wrapper loads `.env` and invokes `python -m app.cli`.

```bash
./cmpt init                                   # create/upgrade schema
./cmpt user add --email me@x --role admin     # create a user
./cmpt user add --role tester                 # prompts for email + password
./cmpt user list                              # list users
./cmpt user passwd me@example.com             # reset password (prompted)
./cmpt project list                           # list projects
```

Available roles: `admin`, `tester`, `viewer`. Passwords must be at least 8
characters.

---

## Backup and Restore

**Backup** (writes to `./backups/`):

```bash
./backup.sh
# → backups/cmpt-<timestamp>.sql
# → backups/cmpt-<timestamp>-evidence.tgz
```

**Restore**:

```bash
# Database
psql "$DATABASE_URL" < backups/cmpt-<timestamp>.sql

# Evidence files
tar xzf backups/cmpt-<timestamp>-evidence.tgz -C data/
```

Store backups off-host and encrypted (`age`, `gpg`, or your object-store's
server-side encryption).

---

## Logs

- **uvicorn** logs to stdout — captured by systemd (`journalctl -u cmpt -f`)
  or by Docker (`docker compose logs -f app`).
- **Audit log** lives in the `audit_log` Postgres table; query it with `psql`
  or via any BI tool.
- Add a reverse-proxy access log (nginx/Caddy) for HTTP-level auditing.

---

## Testing

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt

ruff check .          # lint
ruff format --check . # formatting
mypy app              # type-check
python -m compileall -q app
pytest -q             # unit + integration tests
pytest --cov=app      # with coverage (requires pytest-cov)
```

CI runs `ruff`, `mypy`, and `pytest` on every push and pull request — see
[`.github/workflows/ci.yml`](.github/workflows/ci.yml).

---

## Developer Guide

**Folder structure** — see [Project Structure](#project-structure).

**Adding a new module / router:**

1. Create `app/routers/<name>.py` with a `router = APIRouter(...)`.
2. Mount it in `app/main.py`: `app.include_router(name.router)`.
3. Add templates under `templates/` (extend `base.html`).
4. Add tests under `tests/test_<name>.py`.
5. Document any new environment variables in `.env.example` and this README.

**Coding standards:** ruff-clean, type-hinted, tested. Run
`ruff check . && mypy app && pytest -q` before opening a PR. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

**Auth flow:** `POST /login` verifies argon2 hash → sets signed session
cookie → `app/auth.py` `current_user` dependency reads it on subsequent
requests → server-side role and ownership checks gate writes.

---

## Troubleshooting

<details>
<summary><strong>“destination path ‘cybermobile-rescue’ already exists and is not an empty directory”</strong></summary>

This happens when `git clone` tries to create the `cybermobile-rescue` folder but a folder with that name already exists.

Choose one of these fixes:

```bash
# Option 1: remove the old folder (only if you don’t need its contents)
rm -rf cybermobile-rescue

# Then clone again
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
```

```bash
# Option 2: rename the existing folder first
mv cybermobile-rescue cybermobile-rescue-old

# Then clone again
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
```

```bash
# Option 3: clone into a different folder name
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git my-cmpt-copy
cd my-cmpt-copy
```

The recommended folder name is `cybermobile-rescue` because the rest of the README and the systemd service assume that name. If you use a different name, adjust `cd` commands and paths accordingly.
</details>

<details>
<summary><strong>Port 8080 already in use</strong></summary>

```bash
# Find and stop the process, or run on a different port:
PORT=8090 ./run.sh
```
</details>

<details>
<summary><strong>Docker daemon not running</strong></summary>

Start Docker Desktop (macOS/Windows) or `sudo systemctl start docker` (Linux).
Verify with `docker info`.
</details>

<details>
<summary><strong>Python version mismatch</strong></summary>

Requires Python 3.11+. Check with `python3 --version`. On Ubuntu 22.04, use
`sudo add-apt-repository ppa:deadsnakes/ppa && sudo apt install python3.12`.
</details>

<details>
<summary><strong><code>psycopg</code> build fails on install</strong></summary>

Install libpq headers: `sudo apt install libpq-dev` (Debian/Ubuntu),
`sudo dnf install libpq-devel gcc` (Fedora), or use the bundled
`psycopg[binary]` wheel (already pinned in `requirements.txt`).
</details>

<details>
<summary><strong>Database connection failure</strong></summary>

- Confirm PostgreSQL is running: `pg_isready -h <host>`.
- Confirm `DATABASE_URL` in `.env` matches your credentials.
- With Docker: `docker compose ps db` and `docker compose logs db`.
</details>

<details>
<summary><strong>Permission denied on <code>./install.sh</code> or <code>./run.sh</code></strong></summary>

```bash
chmod +x install.sh run.sh backup.sh cmpt
```
</details>

<details>
<summary><strong>Missing environment variables</strong></summary>

Copy the template and fill in required values:
`cp .env.example .env && $EDITOR .env`. `DATABASE_URL` and `SESSION_SECRET`
are required.
</details>

---

## FAQ

**Is there a hosted version?** No. This is self-hosted by design — client
data stays on infrastructure you control.

**Does it parse APK / IPA files?** Yes. APK parsing uses androguard; IPA parsing reads Info.plist, mobileprovision entitlements, ATS declarations, URL schemes, and Mach-O hardening metadata. Results and original hashes are persisted.

**Can I use MySQL / SQLite instead of PostgreSQL?** No. The schema uses
Postgres-specific types (`uuid`, `jsonb`, enums).

**Is there a REST/JSON API?** Not yet — the UI is HTMX-driven and returns
HTML fragments. A JSON API is **Planned**.

**How do I add SSO (SAML/OIDC)?** **Planned** — see [Roadmap](ROADMAP.md).

**Can I run it on Windows in production?** It works for development, but the
installer, systemd unit, and backup script target Linux.

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md)
before opening a pull request. In short: lint (`ruff`), type-check (`mypy`),
test (`pytest`), then send a PR with a clear description.

---

## Security Policy

Please report vulnerabilities privately. See [SECURITY.md](SECURITY.md) for
the disclosure process and scope.

---

## Roadmap

Planned work — including deeper binary hardening analysis, reusable instrumentation scripts, review workflow, and SSO — is tracked in [ROADMAP.md](ROADMAP.md).

---

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release notes.

---

## License

Released under the [MIT License](LICENSE).

---

## Credits

Built with:
[FastAPI](https://fastapi.tiangolo.com/) ·
[uvicorn](https://www.uvicorn.org/) ·
[Jinja2](https://jinja.palletsprojects.com/) ·
[HTMX](https://htmx.org/) ·
[PostgreSQL](https://www.postgresql.org/) ·
[psycopg](https://www.psycopg.org/) ·
[passlib](https://passlib.readthedocs.io/) ·
[itsdangerous](https://itsdangerous.palletsprojects.com/) ·
[Tailwind CSS](https://tailwindcss.com/).

Icon and screenshot placeholders under `docs/images/` are original artwork
generated for this repository.

---

## Disclaimer

> ⚠️ **Authorized security testing only.**
>
> CyberMobile Rescue is intended for use by professionals conducting
> penetration tests **with explicit written authorization** from the system
> owner. Using this software to access, probe, or attack systems,
> applications, or accounts without permission is illegal in most
> jurisdictions and is expressly against the intent of this project.
>
> The authors and contributors accept no liability for misuse or for any
> damage arising from use of this software. See the [LICENSE](LICENSE) for
> the full warranty disclaimer.
