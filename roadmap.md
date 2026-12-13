# Enterprise implementation tasks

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
