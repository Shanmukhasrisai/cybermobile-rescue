import cveData from "@/data/cve_database.json";

export interface CVERecord {
  cve_id: string;
  severity: string;
  cvss_score: number;
  platform: string;
  vulnerability_type: string;
  description: string;
  affected_versions: string[];
  detection_signature: string;
  remediation: string;
  references: string[];
}

export interface EnrichedCVE extends CVERecord {
  epss: number; // 0..1 — deterministic pseudo-score for demo
  exploitAvailable: boolean;
  cwe: string;
  vendorAdvisory: "Android" | "Apple" | "Vendor" | "Other";
  publishedYear: number;
}

const RAW: CVERecord[] = (cveData as { mobile_cves: CVERecord[] }).mobile_cves;

// Deterministic hash → number in [0,1) to keep EPSS-like values stable across renders.
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

const TYPE_TO_CWE: Record<string, string> = {
  "Remote Code Execution": "CWE-94",
  "Privilege Escalation": "CWE-269",
  "Information Disclosure": "CWE-200",
  "Denial of Service": "CWE-400",
  "Buffer Overflow": "CWE-120",
  "Cryptographic Issues": "CWE-327",
  "Authentication Bypass": "CWE-287",
  "Improper Access Control": "CWE-284",
  "Memory Corruption": "CWE-787",
};

function vendorFor(platform: string): EnrichedCVE["vendorAdvisory"] {
  if (/android/i.test(platform)) return "Android";
  if (/ios|apple|macos/i.test(platform)) return "Apple";
  return "Other";
}

export const CVES: EnrichedCVE[] = RAW.map((c) => {
  const h = hash01(c.cve_id);
  // Bias EPSS by CVSS so higher-scored CVEs cluster higher.
  const epss = Math.min(0.99, Math.max(0.001, (c.cvss_score / 10) * 0.6 + h * 0.4));
  return {
    ...c,
    epss: Number(epss.toFixed(3)),
    exploitAvailable: epss > 0.5 || c.cvss_score >= 9,
    cwe: TYPE_TO_CWE[c.vulnerability_type] ?? "CWE-1035",
    vendorAdvisory: vendorFor(c.platform),
    publishedYear: Number((c.cve_id.match(/CVE-(\d{4})/)?.[1] ?? "2024")),
  };
});

export function cveStats(list: EnrichedCVE[]) {
  const total = list.length;
  const critical = list.filter((c) => c.severity === "CRITICAL").length;
  const high = list.filter((c) => c.severity === "HIGH").length;
  const exploitable = list.filter((c) => c.exploitAvailable).length;
  const highEpss = list.filter((c) => c.epss >= 0.7).length;
  const avgCvss = total === 0 ? 0 : list.reduce((s, c) => s + c.cvss_score, 0) / total;
  return { total, critical, high, exploitable, highEpss, avgCvss: Number(avgCvss.toFixed(2)) };
}
