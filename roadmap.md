# Repository audit tasks

- [x] Remove stale Supabase artifacts and update repository links.
- [ ] Update ignore rules and untrack `.env` (user confirmed; blocked: platform-managed, and `.env` must remain tracked).
- [x] Fix environment loading, preflight, install, run, and dev launcher scripts.
- [x] Harden Docker and add first-start schema initialization.
- [x] Audit application, templates, static assets, and tests; fix real defects only.
- [x] Run formatting, lint, typing, compile, 22 tests, runtime smoke checks, fresh installation, and signed-in workflow verification.
- [x] Report verified results and environment-limited checks (Docker daemon unavailable; configuration statically validated).
