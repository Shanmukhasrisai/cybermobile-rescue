# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Comprehensive README with installation guides for Linux, Windows, and macOS
- `docs/images/` placeholders for UI screenshots
- `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `ROADMAP.md`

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

[Unreleased]: https://github.com/OWNER/REPO/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/OWNER/REPO/releases/tag/v0.1.0
