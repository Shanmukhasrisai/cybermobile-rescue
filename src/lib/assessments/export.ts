import type { Assessment } from "./types";

function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function findingsToCsv(assessment: Assessment): string {
  const header = [
    "assessment_id",
    "assessment_name",
    "target",
    "platform",
    "finding_id",
    "title",
    "severity",
    "category",
    "location",
    "description",
    "remediation",
    "created_at",
  ];
  const rows = assessment.findings.map((f) => [
    assessment.id,
    assessment.name,
    assessment.target,
    assessment.platform,
    f.id,
    f.title,
    f.severity,
    f.category,
    f.location,
    f.description,
    f.remediation,
    f.createdAt,
  ]);
  return [header, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
}

export function downloadBlob(filename: string, mime: string, content: BlobPart) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
