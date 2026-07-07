import type { RuntimeFinding, SessionSummary } from "./types";

export function findingsToCsv(findings: RuntimeFinding[]): string {
  const header = ["id", "title", "severity", "category", "masvs", "mitre", "detail"];
  const escape = (v: string): string => `"${v.replace(/"/g, '""')}"`;
  const rows = findings.map((f) =>
    [f.id, f.title, f.severity, f.category, f.masvs, f.mitre, f.detail].map(escape).join(","),
  );
  return [header.join(","), ...rows].join("\n");
}

export function downloadBlob(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function summariseSession(session: SessionSummary, findings: RuntimeFinding[]): string {
  const bySev = findings.reduce<Record<string, number>>((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, {});
  const lines = [
    `# Executive Summary — ${session.target}`,
    ``,
    `- Session: ${session.id}`,
    `- Package: ${session.package}`,
    `- Platform: ${session.platform}`,
    `- Tester: ${session.tester}`,
    `- Started: ${session.startedAt}`,
    `- Status: ${session.status} (${session.progress}% complete)`,
    `- Risk score: ${session.riskScore} / 100`,
    ``,
    `## Findings by severity`,
    `- CRITICAL: ${bySev.CRITICAL ?? 0}`,
    `- HIGH: ${bySev.HIGH ?? 0}`,
    `- MEDIUM: ${bySev.MEDIUM ?? 0}`,
    `- LOW: ${bySev.LOW ?? 0}`,
    `- INFO: ${bySev.INFO ?? 0}`,
  ];
  return lines.join("\n");
}
