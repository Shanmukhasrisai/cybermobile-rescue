<div align="center">

# 🛡️ CyberMobilePenTest

### Enterprise-Grade Mobile Application Security Assessment Platform

_APK & IPA static analysis · Dynamic testing workspace · Multi-tenant collaboration · Cloud evidence vault · Executive reporting · Live threat intelligence_

[![CI](https://img.shields.io/badge/CI-passing-brightgreen?style=for-the-badge&logo=githubactions&logoColor=white)]()
[![Coverage](https://img.shields.io/badge/coverage-80%25+-brightgreen?style=for-the-badge&logo=vitest&logoColor=white)]()
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white)]()
[![License](https://img.shields.io/badge/license-MIT-yellow?style=for-the-badge)]()
[![Stack](https://img.shields.io/badge/TanStack%20Start-v1-ff4154?style=for-the-badge&logo=react)]()
[![Tailwind](https://img.shields.io/badge/Tailwind-v4-38bdf8?style=for-the-badge&logo=tailwindcss&logoColor=white)]()

<sub>Built for authorized red-team engagements, security consultancies, and internal AppSec programs.</sub>

</div>

---

## 📖 Overview

**CyberMobilePenTest** is a full-stack, multi-tenant workspace for mobile application security teams. It unifies the entire assessment lifecycle — from intake to executive report — behind a single, opinionated UI backed by a hardened cloud database, row-level security, cryptographically-verified evidence storage, and a real-time collaboration layer.

It is built for the reality of modern mobile pentesting: multiple engagements in flight, distributed testers, strict client confidentiality, and reports that must map cleanly to **OWASP MASVS**, **OWASP Mobile Top 10 (2024)**, **MITRE Mobile ATT&CK**, **CWE**, and **CVSS**.

> ⚠️ For authorized security testing only. Use exclusively on systems you own or have explicit written permission to test.

---

## ✨ Feature Overview

### 🔬 Static & Dynamic Analysis
- **APK Analysis** — manifest, permissions, exported components, signing certificates, deep links, Network Security Config; auto-mapped to MASVS/MSTG.
- **IPA Analysis** — Info.plist, ATS configuration, URL schemes, entitlements, embedded frameworks, provisioning profile inspection.
- **Dynamic Workspace** — SOC-style runtime dashboard: SSL pinning checks, root/jailbreak detection, HTTP transaction timeline, MASVS live checklist.

### 📋 Assessment Management
- Full CRUD for **assessments**, **findings**, **notes**, and **timeline events**.
- CVSS scoring, severity weighting, and automated risk rollups.
- Framework mapping baked in — every finding surfaces its OWASP / MASVS / CWE / ATT&CK tags.
- Status workflow: `Draft → Active → Review → Completed`.

### 👥 Multi-Tenant Collaboration
- **Organizations · Projects · Clients · Engagements** hierarchy.
- Role-based access: **admin**, **tester**, **viewer**.
- Threaded **comments on findings & assessments** with `@mention` support.
- **Review requests**, **approval workflow**, and **reviewer status**.
- Resolvable conversations, real-time **activity feed**, and **notifications**.
- Full **audit log** for every mutation.

### 🗄️ Cloud Evidence Vault
- Secure, RLS-protected object storage for screenshots, APKs, IPAs, PCAPs, logs, PDFs, ZIPs.
- **SHA-256 integrity verification** on every upload.
- Server-side MIME validation, 500 MB size limit, signed short-lived download URLs.
- Drag-and-drop uploader with progress, inline image/PDF preview, tags, categories, and finding/assessment linkage.
- Audit-logged upload / download / delete events.

### 📊 Reporting Engine
- Executive & technical reports with risk matrix, CVSS summary, and framework coverage grids.
- Remediation roadmap generated from findings.
- Export as **HTML**, **CSV**, or **print-to-PDF**.

### 🌐 Threat Intelligence Center
- Bundled mobile CVE dataset enriched with CVSS, EPSS-style scoring, exploit availability, CWE, and vendor advisories (Android / Apple).
- Search & filter across the corpus.

---

## 🖼️ Screenshots

> Drop assets into `docs/screenshots/` and they render here automatically.

<table>
  <tr>
    <td align="center"><strong>Dashboard</strong><br/><img src="docs/screenshots/dashboard.png" alt="Dashboard" width="420"/></td>
    <td align="center"><strong>APK Analysis</strong><br/><img src="docs/screenshots/apk-analysis.png" alt="APK Analysis" width="420"/></td>
  </tr>
  <tr>
    <td align="center"><strong>Dynamic Workspace</strong><br/><img src="docs/screenshots/dynamic-workspace.png" alt="Dynamic Workspace" width="420"/></td>
    <td align="center"><strong>Assessment Detail</strong><br/><img src="docs/screenshots/assessment.png" alt="Assessment" width="420"/></td>
  </tr>
  <tr>
    <td align="center"><strong>Evidence Vault</strong><br/><img src="docs/screenshots/evidence.png" alt="Evidence" width="420"/></td>
    <td align="center"><strong>Executive Report</strong><br/><img src="docs/screenshots/report.png" alt="Report" width="420"/></td>
  </tr>
</table>

---

## 🏗️ Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                            Browser (React 19 SPA/SSR)                       │
│  Routes · Components · TanStack Query · shadcn/ui · Tailwind v4             │
└──────────────┬──────────────────────────────────────────────┬──────────────┘
               │ createServerFn RPC                            │ realtime
               ▼                                               ▼
┌────────────────────────────────────────────┐   ┌────────────────────────────┐
│      TanStack Start Server (Nitro)         │   │   Supabase Realtime         │
│  · Server Functions (RPC)                  │   │   (comments, notifications) │
│  · /api/public/*  (webhooks, cron)         │   └────────────────────────────┘
│  · Bearer-token middleware → RLS as user   │
└──────────────┬─────────────────────────────┘
               │
               ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                         Cloud Backend (Supabase)                            │
│  Postgres  │  Auth (JWT)  │  Storage (evidence bucket)  │  RLS + Policies   │
│  Tables: organizations · projects · assessments · findings · evidence ·     │
│          notes · timeline · comments · reviews · notifications · audit_log  │
└────────────────────────────────────────────────────────────────────────────┘
```

**Design principles**

- **Zero-trust by default** — every table has RLS; every server function that touches user data goes through `requireSupabaseAuth` middleware.
- **Client stays dumb about secrets** — service-role keys live only in `.server.ts` modules; the browser never sees them.
- **Store abstraction** — UI reads/writes through per-domain stores (`assessments/store.ts`, `projects/store.ts`) so swapping local → cloud was a drop-in.

---

## 🧰 Technology Stack

| Layer            | Choice                                                                        |
| ---------------- | ----------------------------------------------------------------------------- |
| Framework        | [TanStack Start](https://tanstack.com/start) v1 (SSR + file-based routing)    |
| UI               | React 19 · Tailwind CSS v4 · shadcn/ui · Radix primitives                     |
| State / Data     | TanStack Query · `useSyncExternalStore` domain stores                         |
| Build            | Vite 7 · Bun · Nitro (Cloudflare Workers target)                              |
| Backend          | Supabase (Postgres · Auth · Storage · Realtime)                               |
| Language         | TypeScript (strict)                                                           |
| Testing          | Vitest · React Testing Library · Playwright                                   |
| Lint / Format    | ESLint (zero-warning) · Prettier                                              |
| CI/CD            | GitHub Actions                                                                |

---

## 🚀 Installation

**Prerequisites**

- [Bun](https://bun.sh) ≥ 1.1 (recommended) or Node.js ≥ 20
- A Lovable Cloud / Supabase project (auto-provisioned in Lovable)

```bash
# Clone
git clone https://github.com/<your-org>/CyberMobilePenTest.git
cd CyberMobilePenTest

# Install
bun install
```

---

## 🔐 Environment Variables

Create a `.env` file in the project root. The Supabase-related vars are auto-populated when Lovable Cloud is enabled.

| Variable                        | Scope       | Description                                    |
| ------------------------------- | ----------- | ---------------------------------------------- |
| `VITE_SUPABASE_URL`             | client + ssr | Project API URL                               |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | client + ssr | Publishable (anon) API key                    |
| `VITE_SUPABASE_PROJECT_ID`      | client + ssr | Project reference id                          |
| `SUPABASE_URL`                  | server       | Same as above, server-side                    |
| `SUPABASE_PUBLISHABLE_KEY`      | server       | Same as above, server-side                    |

> Never commit real credentials. Rotate keys via the Lovable Cloud backend panel.

---

## 💻 Running Locally

```bash
bun run dev          # Vite dev server @ http://localhost:8080
bun run build        # Production build (typecheck + bundle)
bun run build:dev    # Debug SSR bundle
bun run preview      # Serve the production build
bun run lint         # ESLint, zero-warning policy
bunx tsgo --noEmit   # Strict typecheck
```

---

## 🧪 Testing

A layered test pyramid keeps regressions out.

```bash
bun run test              # Vitest — unit / component / integration
bun run test:coverage     # Coverage report (v8, ≥80% lines)
bun run test:e2e          # Playwright end-to-end
```

**What's covered**

- **Unit** — risk scoring, MIME/SHA-256 validation, permission helpers, `@mention` parsing, framework mappings, threat-intel enrichment, utility functions.
- **Component** — auth chip, notifications bell, comments panel (with mocked session).
- **Integration** — report generation (HTML/PDF), threat-intel filter pipeline, CRUD flows.
- **E2E** — smoke test + collaboration route walkthrough via Playwright.

Coverage thresholds (enforced): **80% lines / statements / functions**, **70% branches**.

---

## 🔄 CI/CD

Every push and pull request runs `.github/workflows/ci.yml`:

| Job         | Steps                                                        |
| ----------- | ------------------------------------------------------------ |
| **quality** | `bun install` → `lint` → `tsgo --noEmit` → `test` → `build`  |
| **e2e**     | Installs Playwright + Chromium, runs the full E2E suite      |

Artifacts (Playwright HTML report) are uploaded on every run for triage.

---

## 📁 Project Structure

```text
src/
├── routes/                       # File-based routes (TanStack Router)
│   ├── __root.tsx                # App shell — head, providers, <Outlet />
│   ├── index.tsx                 # Dashboard
│   ├── auth.tsx                  # Sign-in / sign-up
│   ├── assessments.*             # List, detail, report
│   ├── projects.*                # Org / client / project hierarchy
│   ├── evidence.tsx              # Cloud evidence vault
│   ├── activity.tsx              # Activity feed
│   ├── notifications.tsx         # Notifications inbox
│   ├── apk.tsx · ipa.tsx         # Static analyzers
│   ├── dynamic.tsx               # Runtime workspace
│   ├── threat-intel.tsx          # CVE center
│   └── api/                      # Public HTTP endpoints (webhooks, cron)
│
├── components/
│   ├── ui/                       # shadcn primitives
│   ├── auth-chip.tsx
│   ├── collab/                   # comments · reviews · activity · notifications
│   └── evidence/                 # drag-drop uploader
│
├── lib/
│   ├── apk/  ipa/  dynamic/      # Analysis engines
│   ├── assessments/  projects/   # Domain stores + types
│   ├── auth/permissions.ts       # Client-side RBAC helpers
│   ├── backend/                  # Session, sync, one-time migration
│   ├── collab/                   # API · hooks · types · mention parser
│   ├── evidence/                 # API · hooks · SHA-256 hashing
│   ├── reports/                  # Framework mappings + HTML/CSV emitters
│   └── threat-intel/             # CVE enrichment
│
├── integrations/
│   ├── supabase/                 # Auto-generated client + middleware
│   └── lovable/
│
└── data/                         # Bundled CVE dataset

supabase/migrations/              # SQL migrations (RLS + GRANTs)
tests/                            # unit · component · integration · e2e
.github/workflows/ci.yml          # CI pipeline
```

---

## 🔒 Security Features

- **Row-Level Security** on every table in `public`, with explicit `GRANT` statements per role.
- **Role-based access control** via a dedicated `user_roles` table + `has_role()` `SECURITY DEFINER` function (no role columns on profiles — prevents privilege escalation).
- **Server-only privileged operations** — service-role keys never leave `.server.ts` modules; bearer-token middleware enforces per-user identity in RPC calls.
- **Storage isolation** — the `evidence` bucket is private; downloads are served through short-lived signed URLs.
- **File integrity** — SHA-256 computed client-side and re-verified on upload; duplicate detection via content hash.
- **MIME validation & size limits** — enforced server-side; virus-scan hook wired in for pluggable scanners.
- **Comprehensive audit log** — every mutation (uploads, downloads, deletes, migrations, role changes) is recorded.
- **One-time local-to-cloud migration** — transactional, idempotent, and only clears `localStorage` after a fully successful import.
- **Strict TypeScript** — no `any` in application code.
- **CSP-friendly UI tokens** — no hardcoded colors; all theme values are semantic CSS variables.

---

## 🗺️ Roadmap

- [ ] **Live CVE ingestion** — NVD 2.0 + EPSS + CISA KEV feeds.
- [ ] **Frida bridge** — real device / emulator adapter for the Dynamic workspace.
- [ ] **Server-side PDF rendering** — pixel-perfect reports via headless Chromium in an edge worker.
- [ ] **Signed report bundles** — detached signatures + tamper-evident evidence manifests.
- [ ] **SAML / OIDC SSO** for enterprise tenants.
- [ ] **Client portal** — read-only role with scoped views of active engagements.
- [ ] **Slack / Teams / Jira** webhooks for findings and review requests.
- [ ] **AI-assisted triage** — auto-suggest remediation and severity from finding text.
- [ ] **Mobile device farm** integration (BrowserStack / SauceLabs / self-hosted STF).

---

## 🤝 Contributing

1. Fork and branch from `main`.
2. `bun install && bun run dev`.
3. Keep TypeScript strict, ESLint clean, and CI green: `bun run lint && bun run test && bun run build`.
4. Update framework mapping tables in `src/lib/reports/mappings.ts` when introducing new categories.
5. Open a focused, well-described pull request.

---

## ⚖️ Disclaimer

CyberMobilePenTest is intended **exclusively** for authorized security assessments, educational labs, and internal red-team exercises. Unauthorized use against systems you do not own or lack written permission to test is illegal in most jurisdictions. The authors and contributors assume **no liability** for misuse.

---

## 📄 License

Released under the [MIT License](./LICENSE). © 2026 CyberMobilePenTest contributors.

<div align="center">
<sub>Built with ❤️ by security engineers, for security engineers.</sub>
</div>
