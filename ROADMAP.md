# Roadmap

Planned work, roughly ordered. Nothing here is a commitment — priorities move
with contributor bandwidth and user feedback. Items marked **Planned** are
not implemented yet.

## Near term

- **APK static analysis (Planned)** — parse manifest, permissions, exported
  components, and embedded secrets.
- **IPA static analysis (Planned)** — Info.plist, entitlements, ATS config.
- **Report export (Planned)** — one-click PDF export via a headless renderer.
- **Findings templates (Planned)** — reusable finding descriptions per CWE.

## Mid term

- **Dynamic testing helpers (Planned)** — Frida / objection script library.
- **Threat intel feed ingestion (Planned)** — CVE/MITRE lookups per finding.
- **Reviewer workflow (Planned)** — draft → review → approved states with
  comments and mentions.
- **SSO (Planned)** — SAML and OIDC.

## Long term

- **Signed report bundles (Planned)** — deterministic report + evidence
  tarballs signed with cosign / minisign.
- **Multi-tenant orgs (Planned)** — team scoping beyond per-project ownership.

## Non-goals

- Replacing dedicated MASTG-style scanners
- Hosted SaaS offering
- Client-side scanning (this stays a server-side portal)
