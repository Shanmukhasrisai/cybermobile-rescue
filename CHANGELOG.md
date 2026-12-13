# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- Rebranded the product and repository as CyberMobile Rescue / `cybermobile-rescue` while retaining `cmpt` CLI and database compatibility

### Fixed
- Resolved the GitHub Actions `ruff check .` failure by replacing tuple-based `isinstance` checks flagged by `UP038`

## [1.0.0] - 2026-07-12

First stable public release.

### Added
- Comprehensive README with installation guides for Linux (Ubuntu, Fedora, Arch), Windows (PowerShell), and macOS
- Hero banner and UI mockups under `docs/images/`
- `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `ROADMAP.md`
- REST API overview and Troubleshooting FAQ in README
- Dockerfile and `docker-compose.yml` with PostgreSQL healthcheck and persistent evidence volume
- `.env.example` documenting every runtime setting

### Changed
- Ported the platform from TypeScript/React to a Linux-native Python/FastAPI + Jinja2 + HTMX stack
- Raw SQL via `psycopg` (no ORM) for transparency and auditability
- `install.sh` supports apt / dnf / pacman; added `run.sh`, `backup.sh`, and systemd unit
- Lazy PostgreSQL connection pool so `/health` responds before the DB is reachable

### Security
- Argon2id password hashing
- Signed session cookies via `itsdangerous`
- Server-side RBAC (`admin`, `tester`, `viewer`)
- Evidence uploads: strict MIME allowlist, 500 MB cap, SHA-256 content-addressed dedup
- Append-only audit log for all privileged actions

### Quality
- `ruff check`, `ruff format --check`, `mypy app` all clean
- `pytest` suite (6/6) covers session signing, CLI, and security helpers
- GitHub Actions CI runs ruff, mypy, and pytest on every push and PR
- `npm run build` produces the `dist/` artifact for the sandbox

## [0.1.0] - 2026-07-08

### Added
- FastAPI + Jinja2 + HTMX portal
- PostgreSQL schema for users, projects, assessments, findings, evidence, audit log
- Session auth with argon2 password hashing and signed cookies
- RBAC: `admin`, `tester`, `viewer`
- Evidence uploads: SHA-256 dedup, MIME allowlist, 500 MB cap
- Printable HTML report
- `cmpt` CLI (schema init, user management, project listing)
- Docker Compose stack, `install.sh`, `run.sh`, `backup.sh`, systemd unit
- GitHub Actions CI: ruff, mypy, pytest

[1.0.0]: https://github.com/Shanmukhasrisai/cybermobile-rescue/releases/tag/v1.0.0
[0.1.0]: https://github.com/Shanmukhasrisai/cybermobile-rescue/releases/tag/v0.1.0
