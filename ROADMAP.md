# Roadmap

Planned work, roughly ordered. Nothing here is a commitment — priorities move
with contributor bandwidth and user feedback. Items marked **Planned** are
not implemented yet.

## Near term

- **Binary hardening depth (Planned)** — embedded secrets scanning and richer Mach-O symbol analysis.
- **Automated PDF rendering (Planned)** — optional headless renderer; printable HTML/PDF is already supported by the browser.
- **Findings templates (Planned)** — reusable finding descriptions per CWE.

## Mid term

- **Dynamic instrumentation library (Planned)** — reusable Frida / objection scripts; persistent run checklists and logs are already implemented.
- **Additional intel sources (Planned)** — vendor advisories beyond the implemented NVD/CISA feeds and offline records.
- **Reviewer workflow (Planned)** — draft → review → approved states with comments and mentions.
- **SSO (Planned)** — SAML and OIDC.

## Long term

- **Signed report bundles (Planned)** — deterministic report + evidence
  tarballs signed with cosign / minisign.
- **Multi-tenant orgs (Planned)** — team scoping beyond per-project ownership.

## Non-goals

- Replacing dedicated MASTG-style scanners
- Hosted SaaS offering
- Client-side scanning (this stays a server-side portal)
