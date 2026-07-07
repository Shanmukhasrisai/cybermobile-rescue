import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import cveData from "@/data/cve_database.json";

export const Route = createFileRoute("/")({
  component: Dashboard,
});

type CVE = {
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
};

const CVES: CVE[] = (cveData as { mobile_cves: CVE[] }).mobile_cves;

const OWASP_MOBILE_TOP_10 = [
  {
    id: "M1",
    name: "Improper Credential Usage",
    desc: "Hardcoded credentials, insecure credential transmission.",
  },
  {
    id: "M2",
    name: "Inadequate Supply Chain Security",
    desc: "Vulnerable third-party libraries and SDKs.",
  },
  {
    id: "M3",
    name: "Insecure Authentication/Authorization",
    desc: "Weak session handling, missing authZ checks.",
  },
  {
    id: "M4",
    name: "Insufficient Input/Output Validation",
    desc: "Injection, XSS, deserialization flaws.",
  },
  {
    id: "M5",
    name: "Insecure Communication",
    desc: "Missing TLS, weak ciphers, cert pinning bypass.",
  },
  { id: "M6", name: "Inadequate Privacy Controls", desc: "PII leakage, excessive permissions." },
  {
    id: "M7",
    name: "Insufficient Binary Protections",
    desc: "Missing obfuscation, root/jailbreak detection.",
  },
  {
    id: "M8",
    name: "Security Misconfiguration",
    desc: "Debug flags, exported components, permissive manifests.",
  },
  { id: "M9", name: "Insecure Data Storage", desc: "Plaintext storage, unencrypted databases." },
  { id: "M10", name: "Insufficient Cryptography", desc: "Weak algorithms (MD5, DES, ECB mode)." },
];

const MOCK_FINDINGS = [
  {
    id: 1,
    category: "M9",
    title: "Sensitive data in SharedPreferences (plaintext)",
    severity: "HIGH",
    file: "com.example.auth/PrefsStore.java:42",
  },
  {
    id: 2,
    category: "M5",
    title: "TrustManager accepts all certificates",
    severity: "CRITICAL",
    file: "com.example.net/HttpClient.kt:88",
  },
  {
    id: 3,
    category: "M8",
    title: "Debuggable flag enabled in release manifest",
    severity: "MEDIUM",
    file: "AndroidManifest.xml:14",
  },
  {
    id: 4,
    category: "M10",
    title: "AES/ECB/NoPadding cipher mode detected",
    severity: "HIGH",
    file: "com.example.crypto/Vault.java:117",
  },
  {
    id: 5,
    category: "M3",
    title: "JWT signature not verified on refresh endpoint",
    severity: "CRITICAL",
    file: "api/refresh:handler.ts:31",
  },
  {
    id: 6,
    category: "M8",
    title: "Exported activity without permission guard",
    severity: "MEDIUM",
    file: "AndroidManifest.xml:52",
  },
  {
    id: 7,
    category: "M6",
    title: "ACCESS_FINE_LOCATION requested without justification",
    severity: "LOW",
    file: "AndroidManifest.xml:9",
  },
  {
    id: 8,
    category: "M4",
    title: "SQL query built via string concatenation",
    severity: "HIGH",
    file: "com.example.db/UserDao.java:76",
  },
];

const SEV_STYLES: Record<string, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};

function SeverityBadge({ level }: { level: string }) {
  const cls = SEV_STYLES[level.toUpperCase()] ?? "bg-muted text-muted-foreground border-border";
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold tracking-wide ${cls}`}
    >
      {level.toUpperCase()}
    </span>
  );
}

function Dashboard() {
  const [target, setTarget] = useState("");
  const [platform, setPlatform] = useState<"Android" | "iOS" | "Both">("Android");
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [scanned, setScanned] = useState(false);
  const [cveFilter, setCveFilter] = useState("");
  const [cvePlatform, setCvePlatform] = useState<string>("All");

  const stats = useMemo(() => {
    const bySev = MOCK_FINDINGS.reduce<Record<string, number>>((acc, f) => {
      acc[f.severity] = (acc[f.severity] ?? 0) + 1;
      return acc;
    }, {});
    return {
      total: MOCK_FINDINGS.length,
      critical: bySev.CRITICAL ?? 0,
      high: bySev.HIGH ?? 0,
      medium: bySev.MEDIUM ?? 0,
      low: bySev.LOW ?? 0,
    };
  }, []);

  const filteredCves = useMemo(() => {
    const q = cveFilter.trim().toLowerCase();
    return CVES.filter((c) => {
      if (cvePlatform !== "All" && c.platform !== cvePlatform) return false;
      if (!q) return true;
      return (
        c.cve_id.toLowerCase().includes(q) ||
        c.vulnerability_type.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [cveFilter, cvePlatform]);

  function runScan() {
    if (!target.trim() || scanning) return;
    setScanning(true);
    setScanned(false);
    setProgress(0);
    const start = Date.now();
    const interval = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - start) / 3500) * 100));
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        setScanning(false);
        setScanned(true);
      }
    }, 80);
  }

  function downloadReport() {
    const report = {
      target,
      platform,
      generated_at: new Date().toISOString(),
      summary: stats,
      findings: MOCK_FINDINGS,
      owasp_mobile_top_10: OWASP_MOBILE_TOP_10,
      correlated_cves: CVES.slice(0, 5),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cybermobilepentest-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-card/50 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-md bg-primary/15 text-primary ring-1 ring-primary/40">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M12 2 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-4Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">CyberMobilePenTest</h1>
              <p className="text-xs text-muted-foreground">
                Enterprise Mobile Security Audit Suite
              </p>
            </div>
          </div>
          <nav className="hidden gap-6 text-sm text-muted-foreground md:flex">
            <a href="#scan" className="hover:text-foreground">
              Scan
            </a>
            <a href="#findings" className="hover:text-foreground">
              Findings
            </a>
            <a href="#owasp" className="hover:text-foreground">
              OWASP
            </a>
            <a href="#cve" className="hover:text-foreground">
              CVE Database
            </a>
            <Link to="/apk" className="hover:text-foreground">
              APK Analysis
            </Link>
            <Link to="/ipa" className="hover:text-foreground">
              IPA Analysis
            </Link>
            <Link to="/dynamic" className="hover:text-foreground">
              Dynamic Testing
            </Link>
            <Link to="/assessments" className="hover:text-foreground">
              Assessments
            </Link>
            <Link to="/projects" className="hover:text-foreground">
              Projects
            </Link>
            <Link to="/evidence" className="hover:text-foreground">
              Evidence
            </Link>
            <Link to="/threat-intel" className="hover:text-foreground">
              Threat Intel
            </Link>
            <Link to="/activity" className="hover:text-foreground">
              Activity
            </Link>
            <Link to="/notifications" className="hover:text-foreground">
              Inbox
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-10">
        {/* Scan panel */}
        <section id="scan" className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-col gap-6 md:flex-row md:items-end">
            <div className="flex-1 space-y-2">
              <label className="text-sm font-medium">Target host or APK identifier</label>
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="e.g. 192.168.1.10  or  com.example.app"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-primary/50 focus:ring-2"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Platform</label>
              <div className="flex rounded-md border border-input bg-background p-1 text-sm">
                {(["Android", "iOS", "Both"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPlatform(p)}
                    className={`rounded px-3 py-1.5 transition ${
                      platform === p
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={runScan}
              disabled={scanning || !target.trim()}
              className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow disabled:cursor-not-allowed disabled:opacity-50"
            >
              {scanning ? "Scanning…" : "Start Audit"}
            </button>
          </div>

          {(scanning || scanned) && (
            <div className="mt-6 space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  {scanning
                    ? "Running OWASP MASVS checks, static + dynamic analysis…"
                    : "Scan complete"}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-100"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Stats */}
        <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {[
            { label: "Total Findings", value: stats.total, tone: "text-foreground" },
            { label: "Critical", value: stats.critical, tone: "text-red-400" },
            { label: "High", value: stats.high, tone: "text-orange-400" },
            { label: "Medium", value: stats.medium, tone: "text-yellow-400" },
            { label: "Low", value: stats.low, tone: "text-sky-400" },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">{s.label}</p>
              <p className={`mt-2 text-3xl font-bold ${s.tone}`}>{s.value}</p>
            </div>
          ))}
        </section>

        {/* Findings */}
        <section id="findings" className="rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
              <h2 className="text-base font-semibold">Vulnerability Findings</h2>
              <p className="text-xs text-muted-foreground">
                OWASP Mobile Top 10 correlated results
              </p>
            </div>
            <button
              onClick={downloadReport}
              className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent hover:text-accent-foreground"
            >
              Export JSON Report
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-6 py-3">Cat.</th>
                  <th className="px-6 py-3">Vulnerability</th>
                  <th className="px-6 py-3">Severity</th>
                  <th className="px-6 py-3">Location</th>
                </tr>
              </thead>
              <tbody>
                {MOCK_FINDINGS.map((f) => (
                  <tr
                    key={f.id}
                    className="border-b border-border/60 last:border-0 hover:bg-muted/30"
                  >
                    <td className="px-6 py-3 font-mono text-xs text-primary">{f.category}</td>
                    <td className="px-6 py-3">{f.title}</td>
                    <td className="px-6 py-3">
                      <SeverityBadge level={f.severity} />
                    </td>
                    <td className="px-6 py-3 font-mono text-xs text-muted-foreground">{f.file}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* OWASP */}
        <section id="owasp">
          <h2 className="mb-4 text-base font-semibold">OWASP Mobile Top 10 (2024) Coverage</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {OWASP_MOBILE_TOP_10.map((o) => (
              <div key={o.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-xs text-primary">
                    {o.id}
                  </span>
                  <h3 className="font-medium">{o.name}</h3>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">{o.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CVE Database */}
        <section id="cve" className="rounded-xl border border-border bg-card">
          <div className="flex flex-col gap-3 border-b border-border px-6 py-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-base font-semibold">CVE Correlation Database</h2>
              <p className="text-xs text-muted-foreground">{CVES.length} mobile CVEs indexed</p>
            </div>
            <div className="flex gap-2">
              <select
                value={cvePlatform}
                onChange={(e) => setCvePlatform(e.target.value)}
                className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              >
                {["All", "Android", "iOS"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <input
                value={cveFilter}
                onChange={(e) => setCveFilter(e.target.value)}
                placeholder="Search CVE, type, description…"
                className="w-64 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div className="max-h-[560px] overflow-y-auto">
            {filteredCves.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No CVEs match your filter.</p>
            ) : (
              <ul className="divide-y divide-border">
                {filteredCves.map((c) => (
                  <li key={c.cve_id} className="px-6 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-primary">
                        {c.cve_id}
                      </span>
                      <SeverityBadge level={c.severity} />
                      <span className="text-xs text-muted-foreground">
                        CVSS {c.cvss_score.toFixed(1)}
                      </span>
                      <span className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground">
                        {c.platform}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        · {c.vulnerability_type}
                      </span>
                    </div>
                    <p className="mt-2 text-sm">{c.description}</p>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground/80">Remediation:</span>{" "}
                      {c.remediation}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <footer className="border-t border-border pt-6 text-center text-xs text-muted-foreground">
          <p>
            ⚠️ Authorized security testing only. Comply with all applicable laws and obtain written
            permission before testing.
          </p>
          <p className="mt-1">
            CyberMobilePenTest · MIT License · Aligned with OWASP MASVS, GDPR, PCI-DSS
          </p>
        </footer>
      </main>
    </div>
  );
}
