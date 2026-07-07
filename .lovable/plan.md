
## Goal

Replace the current TypeScript/React portal with a **Linux-native Python + Bash** version. Core features only: auth, projects, assessments, findings, evidence, and a printable HTML report. Backend is self-hosted PostgreSQL. Deployable on any Linux box with `./install.sh` and `./run.sh`.

## Stack

- **FastAPI** (ASGI web framework) + **Uvicorn** (server)
- **Jinja2** templates + **HTMX** for interactive UI without a JS build step
- **Tailwind CDN** for styling (no Node toolchain)
- **PostgreSQL 14+** via **psycopg[binary]** with a thin SQL layer (no ORM — keeps it transparent for Linux/DBA users)
- **Passlib[argon2]** for password hashing, **itsdangerous** for signed session cookies
- **python-multipart** for uploads; evidence stored on disk under `./data/evidence/<sha256>`
- **Bash** scripts for install, DB bootstrap, backup, run, and a small `cmpt` CLI

## Repo layout after replacement

```text
.
├── install.sh              # apt/dnf detect, venv, pip install, DB create
├── run.sh                  # uvicorn app.main:app
├── backup.sh               # pg_dump + evidence tarball
├── cmpt                    # bash entrypoint → python -m app.cli
├── requirements.txt
├── .env.example            # DATABASE_URL, SESSION_SECRET, EVIDENCE_DIR
├── schema.sql              # tables, indexes, roles
├── seed.sql                # default admin (prompted by install.sh)
├── app/
│   ├── main.py             # FastAPI app + router mounting
│   ├── db.py               # psycopg pool, transaction helper
│   ├── auth.py             # login, logout, session, RBAC decorator
│   ├── models.py           # dataclasses for Project/Assessment/Finding/Evidence/User
│   ├── security.py         # hashing, SHA-256, MIME sniff, size limits
│   ├── cli.py              # `cmpt user add`, `cmpt project ls`, `cmpt report build`
│   └── routers/
│       ├── projects.py
│       ├── assessments.py
│       ├── findings.py
│       ├── evidence.py
│       └── reports.py
├── templates/              # Jinja2: base.html, dashboard, forms, report
├── static/                 # small css, htmx.min.js, favicon
├── tests/                  # pytest: unit + httpx TestClient integration
├── .github/workflows/ci.yml # ruff, mypy, pytest
└── README.md               # install, run, backup, CLI usage
```

## Data model (PostgreSQL)

```text
users(id uuid pk, email unique, password_hash, role enum[admin,tester,viewer], created_at)
projects(id uuid pk, name, client, description, owner_id → users, created_at)
assessments(id uuid pk, project_id → projects, title, status enum[draft,active,review,done], created_at)
findings(id uuid pk, assessment_id → assessments, title, description,
         severity enum[info,low,med,high,crit], cvss numeric, cwe text,
         owasp text, status enum[open,fixed,accepted], created_at)
evidence(id uuid pk, assessment_id, finding_id nullable, filename, mime,
         size_bytes, sha256 unique-per-assessment, path, uploaded_by, created_at)
audit_log(id bigserial, actor_id, action, entity, entity_id, meta jsonb, at)
```

Permissions enforced in Python (RBAC via `@require_role`) + row scoping by `owner_id`/team membership. No RLS since it's app-managed.

## Routes (server-rendered + HTMX partials)

- `GET  /`                       dashboard (counts, recent activity)
- `GET/POST /login`, `POST /logout`
- `GET/POST /projects`, `GET /projects/{id}`, `POST /projects/{id}/delete`
- `GET/POST /projects/{id}/assessments`, `GET /assessments/{id}`
- `GET/POST /assessments/{id}/findings`, `POST /findings/{id}/edit`
- `POST /assessments/{id}/evidence` (multipart upload, SHA-256, MIME check, 500 MB cap)
- `GET  /evidence/{id}/download` (signed, audit-logged)
- `GET  /assessments/{id}/report` (print-to-PDF friendly HTML)

## Bash surface

- `install.sh` — detects apt/dnf, installs python3.11+, postgresql-client, creates venv, runs `schema.sql`, prompts for admin email/password
- `run.sh` — loads `.env`, runs `uvicorn app.main:app --host 0.0.0.0 --port 8080`
- `backup.sh` — `pg_dump` + `tar czf` of evidence dir into `./backups/`
- `cmpt` — thin bash wrapper around `python -m app.cli` (list users, add user, reset password, export project, rebuild report)
- Optional `systemd/cmpt.service` unit file

## Testing & CI

- `pytest` with `httpx.AsyncClient` against a throwaway Postgres (docker or `pg_tmp`)
- Unit tests: hashing, SHA-256, MIME validation, RBAC, risk scoring
- Integration tests: login flow, CRUD, evidence upload/download, report render
- `ruff` (lint) + `mypy --strict` (types) + `pytest` in GitHub Actions

## Migration steps (in this repo)

1. `git rm -r` the TS app: `src/`, `supabase/`, `tests/`, `vite.config.ts`, `tsconfig.json`, `package.json`, `bun.lock`, `playwright.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.prettierrc`, `components.json`, `.github/workflows/ci.yml`, `docs/`, `README.md`.
2. Add the Python tree above.
3. Rewrite `README.md` for the Linux distribution: prerequisites, `./install.sh`, `./run.sh`, backup, CLI, systemd, security notes.
4. Rewrite `.github/workflows/ci.yml` for Python (ruff/mypy/pytest with Postgres service).
5. Push. Since it's a full replacement, this will be a big commit — the Git history keeps the old code.

## Non-goals (this cut)

- No collaboration, comments, notifications, activity feed, review workflow
- No threat-intel center, no APK/IPA parsing, no dynamic workspace
- No SSO, no email
- Left as clearly-marked follow-up sections in the README roadmap

## Heads-up

Once I execute this, the Lovable preview stops working — this sandbox previews Vite/React apps, not FastAPI. You'll run and iterate on the Python app on your own Linux box (or via `docker compose up`, which I'll also include). Confirm you're OK with losing the in-browser preview and I'll proceed.
