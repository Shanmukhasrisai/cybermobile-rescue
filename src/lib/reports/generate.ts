import type { Assessment, Finding, Severity } from "@/lib/assessments/types";
import { SEVERITIES } from "@/lib/assessments/types";
import { computeRiskScore } from "@/lib/assessments/store";
import {
  CATEGORY_MAP,
  OWASP_MOBILE_TOP_10_NAMES,
  RECOMMENDATIONS,
  mappingFor,
  severityToCvss,
} from "./mappings";

export interface ReportBundle {
  assessment: Assessment;
  riskScore: number;
  riskBand: string;
  sevCounts: Record<Severity, number>;
  cvssAverage: number;
  cvssHighest: number;
  masvsCoverage: { control: string; count: number }[];
  top10Coverage: { id: string; name: string; count: number }[];
  mitreCoverage: { technique: string; count: number }[];
  cweCoverage: { cwe: string; count: number }[];
  remediationRoadmap: RemediationItem[];
}

export interface RemediationItem {
  priority: 1 | 2 | 3 | 4;
  label: "Immediate" | "Short-term" | "Medium-term" | "Long-term";
  severity: Severity;
  title: string;
  action: string;
  category: string;
}

const SEVERITY_TO_PRIORITY: Record<Severity, RemediationItem["priority"]> = {
  CRITICAL: 1,
  HIGH: 2,
  MEDIUM: 3,
  LOW: 4,
  INFO: 4,
};

const PRIORITY_LABEL: Record<RemediationItem["priority"], RemediationItem["label"]> = {
  1: "Immediate",
  2: "Short-term",
  3: "Medium-term",
  4: "Long-term",
};

export function buildReport(assessment: Assessment): ReportBundle {
  const { score, band } = computeRiskScore(assessment.findings);
  const sevCounts = SEVERITIES.reduce<Record<Severity, number>>(
    (acc, s) => {
      acc[s] = assessment.findings.filter((f) => f.severity === s).length;
      return acc;
    },
    { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  );

  const cvssScores = assessment.findings.map((f) => severityToCvss(f.severity));
  const cvssAverage =
    cvssScores.length === 0 ? 0 : cvssScores.reduce((a, b) => a + b, 0) / cvssScores.length;
  const cvssHighest = cvssScores.length === 0 ? 0 : Math.max(...cvssScores);

  const masvsCounts = new Map<string, number>();
  const mitreCounts = new Map<string, number>();
  const cweCounts = new Map<string, number>();
  const top10Counts = new Map<string, number>();
  for (const f of assessment.findings) {
    const m = mappingFor(f.category);
    m.masvs.forEach((c) => masvsCounts.set(c, (masvsCounts.get(c) ?? 0) + 1));
    m.mitre.forEach((c) => mitreCounts.set(c, (mitreCounts.get(c) ?? 0) + 1));
    m.cwe.forEach((c) => cweCounts.set(c, (cweCounts.get(c) ?? 0) + 1));
    if (OWASP_MOBILE_TOP_10_NAMES[f.category]) {
      top10Counts.set(f.category, (top10Counts.get(f.category) ?? 0) + 1);
    }
  }

  const top10Coverage = Object.keys(OWASP_MOBILE_TOP_10_NAMES).map((id) => ({
    id,
    name: OWASP_MOBILE_TOP_10_NAMES[id],
    count: top10Counts.get(id) ?? 0,
  }));

  const remediationRoadmap: RemediationItem[] = [...assessment.findings]
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
    .map<RemediationItem>((f) => {
      const priority = SEVERITY_TO_PRIORITY[f.severity];
      return {
        priority,
        label: PRIORITY_LABEL[priority],
        severity: f.severity,
        title: f.title,
        category: f.category,
        action:
          f.remediation?.trim() || RECOMMENDATIONS[f.category] || "Address per finding detail.",
      };
    });

  return {
    assessment,
    riskScore: score,
    riskBand: band,
    sevCounts,
    cvssAverage: Number(cvssAverage.toFixed(1)),
    cvssHighest,
    masvsCoverage: [...masvsCounts.entries()]
      .map(([control, count]) => ({ control, count }))
      .sort((a, b) => b.count - a.count),
    top10Coverage,
    mitreCoverage: [...mitreCounts.entries()]
      .map(([technique, count]) => ({ technique, count }))
      .sort((a, b) => b.count - a.count),
    cweCoverage: [...cweCounts.entries()]
      .map(([cwe, count]) => ({ cwe, count }))
      .sort((a, b) => b.count - a.count),
    remediationRoadmap,
  };
}

// ------------------- HTML export -------------------

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SEV_HEX: Record<Severity, string> = {
  CRITICAL: "#dc2626",
  HIGH: "#ea580c",
  MEDIUM: "#ca8a04",
  LOW: "#0284c7",
  INFO: "#64748b",
};

export function toStandaloneHtml(bundle: ReportBundle, opts?: { organization?: string }): string {
  const a = bundle.assessment;
  const org = opts?.organization ?? "CyberMobilePenTest";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(a.name)} — Security Assessment Report</title>
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background:#fff; margin:0; }
main { max-width: 900px; margin: 0 auto; padding: 48px 56px; }
header.cover { border-bottom: 3px solid #0f172a; padding-bottom: 24px; margin-bottom: 32px; }
h1 { font-size: 32px; margin: 4px 0; letter-spacing: -0.02em; }
h2 { font-size: 20px; margin-top: 40px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
h3 { font-size: 15px; margin: 16px 0 6px; }
.eyebrow { font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: #64748b; }
.meta { display:grid; grid-template-columns: repeat(4, 1fr); gap: 12px 24px; margin-top: 20px; font-size: 12px; }
.meta dt { color:#64748b; text-transform: uppercase; font-size: 10px; letter-spacing: 0.1em; }
.meta dd { margin: 2px 0 0; font-weight: 600; }
.card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; }
.grid { display: grid; gap: 16px; }
.grid.cols-4 { grid-template-columns: repeat(4, 1fr); }
.grid.cols-2 { grid-template-columns: 1fr 1fr; }
.metric { text-align:center; }
.metric .val { font-size: 28px; font-weight: 700; }
.metric .lbl { font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color:#64748b; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
th { background:#f8fafc; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color:#475569; }
.sev { display:inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; color:#fff; }
.finding { border:1px solid #e2e8f0; border-radius:8px; padding:16px; margin-top:12px; page-break-inside: avoid; }
.finding h4 { margin: 6px 0 4px; font-size: 14px; }
.finding .tags { font-size: 10px; color:#475569; margin-top:6px; }
.finding .tag { display:inline-block; background:#f1f5f9; padding: 2px 6px; border-radius: 4px; margin-right: 4px; }
.matrix { display:grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
.matrix .cell { padding: 12px 8px; border-radius: 4px; text-align:center; font-size:11px; color:#fff; font-weight:600; }
footer { margin-top: 60px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #64748b; text-align:center; }
@media print { body{ -webkit-print-color-adjust: exact; print-color-adjust: exact; } main { padding: 24px; } }
</style>
</head>
<body>
<main>
  <header class="cover">
    <p class="eyebrow">Mobile Application Security Assessment</p>
    <h1>${esc(a.name)}</h1>
    <p style="color:#475569;font-size:13px;margin:4px 0 0;">
      ${esc(a.platform)} · ${esc(a.target)}${a.packageId ? " · " + esc(a.packageId) : ""}${a.version ? " · v" + esc(a.version) : ""}
    </p>
    <dl class="meta">
      <div><dt>Status</dt><dd>${esc(a.status)}</dd></div>
      <div><dt>Lead Tester</dt><dd>${esc(a.tester || "—")}</dd></div>
      <div><dt>Requested By</dt><dd>${esc(a.requestedBy || "—")}</dd></div>
      <div><dt>Report Generated</dt><dd>${new Date().toLocaleDateString()}</dd></div>
      <div><dt>Start</dt><dd>${esc(a.startDate || "—")}</dd></div>
      <div><dt>Due</dt><dd>${esc(a.dueDate || "—")}</dd></div>
      <div><dt>Prepared By</dt><dd>${esc(org)}</dd></div>
      <div><dt>Classification</dt><dd>CONFIDENTIAL</dd></div>
    </dl>
  </header>

  <section>
    <h2>Executive Summary</h2>
    <div class="grid cols-4">
      <div class="card metric"><div class="lbl">Risk Score</div><div class="val" style="color:${SEV_HEX.HIGH}">${bundle.riskScore}</div><div class="lbl">${esc(bundle.riskBand)}</div></div>
      <div class="card metric"><div class="lbl">Findings</div><div class="val">${a.findings.length}</div></div>
      <div class="card metric"><div class="lbl">CVSS Avg</div><div class="val">${bundle.cvssAverage.toFixed(1)}</div></div>
      <div class="card metric"><div class="lbl">CVSS Peak</div><div class="val">${bundle.cvssHighest.toFixed(1)}</div></div>
    </div>
    <p style="margin-top:16px; font-size: 13px; line-height: 1.6;">
      This report presents the results of a mobile application security assessment performed against
      <strong>${esc(a.target)}</strong>. The engagement identified <strong>${a.findings.length}</strong>
      finding${a.findings.length === 1 ? "" : "s"} ranging in severity, placing the application in the
      <strong>${esc(bundle.riskBand)}</strong> risk band. Detailed technical findings, remediation guidance,
      and framework coverage follow in the sections below.
    </p>
    ${a.scope ? `<div class="card" style="margin-top:16px"><h3>Scope &amp; Rules of Engagement</h3><pre style="white-space:pre-wrap;font-size:12px;margin:0">${esc(a.scope)}</pre></div>` : ""}
  </section>

  <section>
    <h2>Risk Matrix</h2>
    <div class="matrix">
      ${SEVERITIES.map(
        (s) =>
          `<div class="cell" style="background:${SEV_HEX[s]}"><div style="font-size:9px;opacity:.85">${s}</div><div style="font-size:22px">${bundle.sevCounts[s]}</div></div>`,
      ).join("")}
    </div>
  </section>

  <section>
    <h2>OWASP Mobile Top 10 Coverage</h2>
    <table>
      <thead><tr><th>ID</th><th>Category</th><th style="text-align:right">Findings</th></tr></thead>
      <tbody>
        ${bundle.top10Coverage
          .map(
            (r) =>
              `<tr><td><strong>${r.id}</strong></td><td>${esc(r.name)}</td><td style="text-align:right">${r.count}</td></tr>`,
          )
          .join("")}
      </tbody>
    </table>
  </section>

  <section>
    <h2>OWASP MASVS Compliance</h2>
    ${
      bundle.masvsCoverage.length
        ? `<table><thead><tr><th>Control</th><th style="text-align:right">Findings</th></tr></thead><tbody>${bundle.masvsCoverage
            .map(
              (r) =>
                `<tr><td>${esc(r.control)}</td><td style="text-align:right">${r.count}</td></tr>`,
            )
            .join("")}</tbody></table>`
        : "<p style='font-size:12px;color:#64748b'>No MASVS-mapped findings.</p>"
    }
  </section>

  <section>
    <h2>MITRE Mobile ATT&amp;CK Coverage</h2>
    ${
      bundle.mitreCoverage.length
        ? `<table><thead><tr><th>Technique</th><th style="text-align:right">Findings</th></tr></thead><tbody>${bundle.mitreCoverage
            .map(
              (r) =>
                `<tr><td>${esc(r.technique)}</td><td style="text-align:right">${r.count}</td></tr>`,
            )
            .join("")}</tbody></table>`
        : "<p style='font-size:12px;color:#64748b'>No ATT&CK-mapped findings.</p>"
    }
  </section>

  <section>
    <h2>CWE Mapping</h2>
    ${
      bundle.cweCoverage.length
        ? `<table><thead><tr><th>CWE</th><th style="text-align:right">Findings</th></tr></thead><tbody>${bundle.cweCoverage
            .map(
              (r) => `<tr><td>${esc(r.cwe)}</td><td style="text-align:right">${r.count}</td></tr>`,
            )
            .join("")}</tbody></table>`
        : "<p style='font-size:12px;color:#64748b'>No CWE-mapped findings.</p>"
    }
  </section>

  <section>
    <h2>Technical Findings</h2>
    ${a.findings.length === 0 ? "<p style='font-size:12px;color:#64748b'>No findings recorded.</p>" : ""}
    ${[...a.findings]
      .sort((x, y) => SEVERITIES.indexOf(x.severity) - SEVERITIES.indexOf(y.severity))
      .map((f, i) => renderFindingHtml(f, i + 1))
      .join("")}
  </section>

  <section>
    <h2>Recommendations</h2>
    <ul style="font-size:13px;line-height:1.6">
      ${Object.keys(RECOMMENDATIONS)
        .filter((k) => (bundle.top10Coverage.find((t) => t.id === k)?.count ?? 0) > 0)
        .map(
          (k) =>
            `<li><strong>${k} — ${esc(OWASP_MOBILE_TOP_10_NAMES[k])}:</strong> ${esc(RECOMMENDATIONS[k])}</li>`,
        )
        .join("")}
    </ul>
  </section>

  <section>
    <h2>Remediation Roadmap</h2>
    <table>
      <thead><tr><th>Priority</th><th>Severity</th><th>Category</th><th>Finding</th><th>Action</th></tr></thead>
      <tbody>
        ${bundle.remediationRoadmap
          .map(
            (r) =>
              `<tr><td>P${r.priority} · ${r.label}</td><td><span class="sev" style="background:${SEV_HEX[r.severity]}">${r.severity}</span></td><td>${esc(r.category)}</td><td>${esc(r.title)}</td><td>${esc(r.action)}</td></tr>`,
          )
          .join("")}
      </tbody>
    </table>
  </section>

  ${
    a.evidence.length
      ? `<section><h2>Evidence Appendix</h2><ul style="font-size:12px">${a.evidence
          .map(
            (e) =>
              `<li><strong>${esc(e.name)}</strong> — ${esc(e.mimeType)}, ${(e.size / 1024).toFixed(1)} KB, attached ${new Date(e.addedAt).toLocaleString()}${e.note ? " — " + esc(e.note) : ""}</li>`,
          )
          .join("")}</ul></section>`
      : ""
  }

  <footer>
    Prepared by ${esc(org)} · Aligned with OWASP MASVS &amp; Mobile Top 10 · CONFIDENTIAL — for intended recipient only
  </footer>
</main>
</body>
</html>`;
}

function renderFindingHtml(f: Finding, index: number): string {
  const m = mappingFor(f.category);
  const cvss = severityToCvss(f.severity);
  return `<div class="finding">
    <div class="tags">
      <span class="sev" style="background:${SEV_HEX[f.severity]}">${f.severity}</span>
      <span class="tag">#${index}</span>
      <span class="tag">${esc(f.category)}</span>
      <span class="tag">CVSS ${cvss.toFixed(1)}</span>
    </div>
    <h4>${esc(f.title)}</h4>
    ${f.location ? `<div style="font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#475569">${esc(f.location)}</div>` : ""}
    ${f.description ? `<h3>Description</h3><p style="font-size:12px;margin:0">${esc(f.description)}</p>` : ""}
    ${f.remediation ? `<h3>Remediation</h3><p style="font-size:12px;margin:0">${esc(f.remediation)}</p>` : ""}
    <div class="tags" style="margin-top:8px">
      ${m.masvs.map((x) => `<span class="tag">MASVS ${esc(x)}</span>`).join("")}
      ${m.cwe.map((x) => `<span class="tag">${esc(x)}</span>`).join("")}
      ${m.mitre.map((x) => `<span class="tag">ATT&amp;CK ${esc(x)}</span>`).join("")}
    </div>
  </div>`;
}

// ------------------- CSV exports -------------------

function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function findingsToCsvDetailed(assessment: Assessment): string {
  const header = [
    "assessment",
    "target",
    "platform",
    "finding_id",
    "title",
    "severity",
    "cvss",
    "category",
    "owasp_top10",
    "masvs",
    "cwe",
    "mitre",
    "location",
    "description",
    "remediation",
    "created_at",
  ];
  const rows = assessment.findings.map((f) => {
    const m = mappingFor(f.category);
    return [
      assessment.name,
      assessment.target,
      assessment.platform,
      f.id,
      f.title,
      f.severity,
      severityToCvss(f.severity).toFixed(1),
      f.category,
      OWASP_MOBILE_TOP_10_NAMES[f.category] ?? "",
      m.masvs.join("|"),
      m.cwe.join("|"),
      m.mitre.join("|"),
      f.location,
      f.description,
      f.remediation,
      f.createdAt,
    ];
  });
  return [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
}
