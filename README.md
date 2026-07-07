# CyberMobilePenTest

> Production-grade mobile application security assessment platform — APK & IPA static analysis, dynamic testing workspace, project & client management, professional reporting, and a mobile threat-intelligence center. Built on TanStack Start + React 19 + Tailwind v4.

![status](https://img.shields.io/badge/status-active-brightgreen) ![stack](https://img.shields.io/badge/stack-TanStack%20Start%20%C2%B7%20React%2019%20%C2%B7%20Vite%207-blue) ![type-safety](https://img.shields.io/badge/TypeScript-strict-3178c6)

---

## What it does

CyberMobilePenTest is an end-to-end workspace for mobile-app security teams:

- **APK Static Analysis** — parse manifest, permissions, exported components, certificates, deep links, NSC; auto-generate findings mapped to MASVS / MSTG.
- **IPA Static Analysis** — Info.plist, ATS config, URL schemes, entitlements, embedded frameworks, provisioning profile.
- **Dynamic Testing Workspace** — SOC-style dashboard for simulated runtime analysis (SSL pinning, root/jailbreak detection, HTTP transaction timeline, MASVS checklist).
- **Assessments** — full CRUD, findings CRUD w/ CVSS + MITRE ATT&CK + CWE + OWASP mapping, evidence uploads, notes, timeline, status workflow.
- **Projects & Clients** — organizations, clients, contacts, engagements, scheduling, team assignment, project documents, project-level risk rollup.
- **Reporting Engine** — executive + technical reports, risk matrix, CVSS summary, MASVS/Top 10/ATT&CK/CWE coverage matrices, remediation roadmap. Export as **HTML**, **CSV**, or **print-to-PDF**.
- **Threat Intelligence Center** — mobile CVE database with CVSS, EPSS-style scoring, exploit availability, CWE, and vendor advisory tagging (Android/Apple).

## Screenshots

> Screenshots and demo GIFs live in `docs/screenshots/`. Drop yours in and reference them here:

```
docs/screenshots/
  dashboard.png
  apk-analysis.png
  ipa-analysis.png
  dynamic-workspace.png
  project-detail.png
  report.png
  threat-intel.png
```

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                     TanStack Start (Vite 7 · SSR)                 │
├──────────────────────────────────────────────────────────────────┤
│  src/routes/                     src/lib/                         │
│  ├─ index.tsx  (dashboard)       ├─ apk/       (static analysis)  │
│  ├─ apk.tsx                      ├─ ipa/       (static analysis)  │
│  ├─ ipa.tsx                      ├─ dynamic/   (runtime workspace)│
│  ├─ dynamic.tsx                  ├─ assessments/  (findings, store)│
│  ├─ assessments.*                ├─ projects/  (org/client/project)│
│  ├─ projects.*                   ├─ reports/   (HTML/CSV, mappings)│
│  └─ threat-intel.tsx             └─ threat-intel/ (CVE + EPSS)     │
│                                                                    │
│  src/components/ui   (shadcn primitives)                          │
│  src/data           (bundled CVE dataset)                         │
└──────────────────────────────────────────────────────────────────┘
```

State persistence today: **browser localStorage** via a small `useSyncExternalStore` abstraction per module (`assessments/store.ts`, `projects/store.ts`). Swappable — see roadmap.

## Getting started

Prerequisites: [Bun](https://bun.sh) ≥ 1.1 (or Node 20+ if you prefer npm/pnpm).

```bash
bun install
bun run dev      # http://localhost:8080
bun run lint     # ESLint (zero-warning policy)
bun run build    # Vite production build (also runs typecheck)
```

Alternative scripts: `bun run build:dev` for a debug SSR bundle, `bun run preview` to serve the production build.

## Project structure

| Path                     | Purpose                                                                       |
| ------------------------ | ----------------------------------------------------------------------------- |
| `src/routes/`            | File-based routes (TanStack Router). Layouts use `<Outlet />`.                |
| `src/lib/apk/`           | APK parsing (`app-info-parser`, JSZip), MASVS/Top-10 mapping, finding gen.    |
| `src/lib/ipa/`           | IPA parsing (Info.plist, entitlements, provisioning profile), finding gen.   |
| `src/lib/dynamic/`       | Runtime testing simulation (device state, HTTP timeline, exports).            |
| `src/lib/assessments/`   | Assessment store, findings CRUD, evidence, notes, timeline, CSV export.       |
| `src/lib/projects/`      | Organizations · clients · contacts · projects · engagements · documents.      |
| `src/lib/reports/`       | Reporting engine — mapping tables, `buildReport()`, HTML/CSV emitters.        |
| `src/lib/threat-intel/`  | CVE enrichment (EPSS-like score, exploit heuristic, CWE, vendor).             |
| `src/components/ui/`     | shadcn/ui primitives.                                                         |
| `src/data/`              | Bundled sample CVE dataset.                                                   |
| `docs/`                  | Additional docs and screenshot assets.                                        |

## Frameworks & standards

Every finding surfaces its mapping to:

- **OWASP Mobile Top 10 (2024)** — M1..M10
- **OWASP MASVS v2** — MASVS-STORAGE / CRYPTO / AUTH / NETWORK / PLATFORM / CODE / RESILIENCE / PRIVACY
- **CWE**
- **MITRE Mobile ATT&CK**
- **CVSS** (derived from severity when not provided)

Mapping tables live in `src/lib/reports/mappings.ts` — extend them there and every module (report, roadmap, exports) picks it up automatically.

## Roadmap

- [ ] Replace localStorage stores with a cloud backend (Supabase / Lovable Cloud) — schema mirrors `src/lib/*/types.ts`.
- [ ] Multi-tenant auth + RBAC (tester, lead, client-read-only).
- [ ] Live CVE ingestion (NVD 2.0 API + EPSS feed + KEV).
- [ ] Real device / emulator adapters for the Dynamic workspace (Frida bridge).
- [ ] Server-side PDF rendering (Puppeteer/Chromium) for pixel-perfect PDF export beyond the browser print pipeline.
- [ ] CI: GitHub Actions workflow for `lint`, `typecheck`, `build`, plus vitest suite.
- [ ] Signed report bundles + tamper-evident evidence hashing.

## Contributing

1. Fork & branch from `main`.
2. `bun install && bun run dev`.
3. Keep TypeScript strict, ESLint clean, and the build green: `bun run lint && bun run build`.
4. Small, focused PRs. Update mapping tables in `src/lib/reports/mappings.ts` when you introduce new categories.

## Disclaimer

For authorized security assessments, educational labs, and demonstrations only. All runtime analysis in the Dynamic workspace is simulated with sample data unless connected to an actual test device.

## License

MIT — see [LICENSE](./LICENSE) (add a license file before making the repo public).
