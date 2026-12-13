# Repository tasks

## Deployment flow corrections

- [x] Make artifact saves, reuse, deletion, and custody audits transactional and coordinated.
- [x] Bound and isolate parsers; validate package structures and qualify unknown results.
- [x] Recover gracefully from unavailable evidence and verify downloads.
- [x] Make dynamic tracking atomic with accurate timestamps, totals, and operator labels.
- [x] Export standalone complete reports with correct mapped-test coverage and zero CVSS.
- [x] Add regression tests, exercise the workflows, run all checks, and commit.

## Rebrand and CI repair

- [x] Replace legacy product and repository names while retaining `cmpt` CLI/database compatibility.
- [x] Fix the three `UP038` violations from GitHub Actions run 49081212785.
- [x] Run Ruff 0.8.4 and current Ruff, formatting, mypy, pytest, and compile checks.
- [x] Verify the rebranded UI and commit the completed changes.

## Enterprise implementation tasks

- [x] Add enterprise PostgreSQL schema for test cases, evidence metadata/activity, dynamic runs/logs, binary analyses, and threat intelligence.
- [x] Build shared authorization, validation, and append-only audit helpers for all new modules.
- [x] Upgrade the dashboard with scoped KPIs, severity charts, recent activity, and top findings.
- [x] Complete project, test-case, and finding CRUD with OWASP/CVSS/status workflows.
- [x] Expand printable reports with executive summary, scope, severity, MASVS coverage, and key findings.
- [x] Upgrade Evidence Vault with tags, custody metadata, preview/metadata/activity inspector, and downloads.
- [x] Implement APK manifest analysis and persisted MASVS checks.
- [x] Implement IPA plist analysis and persisted security checks.
- [x] Implement Dynamic Testing checklists, run status, hook/HTTP logs, and linked findings.
- [x] Implement Threat Intel advisories, public-feed refresh, and project/finding links.
- [x] Polish all templates and static assets to match the supplied dark-theme designs.
- [x] Add unit/integration tests and run formatting, lint, typing, compilation, and full pytest.
- [x] Verify the signed-in enterprise workflow against an isolated PostgreSQL database and visually inspect the operational pages.

## Previously blocked platform cleanup

- [ ] Update ignore rules and untrack `.env` (blocked: ignore rules are platform-managed, and `.env` must remain tracked).
