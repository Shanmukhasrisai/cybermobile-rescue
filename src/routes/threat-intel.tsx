import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CVES, cveStats, type EnrichedCVE } from "@/lib/threat-intel/data";

export const Route = createFileRoute("/threat-intel")({
  head: () => ({
    meta: [
      { title: "Threat Intelligence · CyberMobilePenTest" },
      {
        name: "description",
        content: "Mobile CVE database with CVSS, EPSS, CWE, and vendor advisory context.",
      },
    ],
  }),
  component: ThreatIntel,
});

const SEV_STYLES: Record<string, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};

function ThreatIntel() {
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState<"All" | "Android" | "iOS">("All");
  const [severity, setSeverity] = useState<"All" | "CRITICAL" | "HIGH" | "MEDIUM" | "LOW">("All");
  const [minEpss, setMinEpss] = useState(0);
  const [exploitOnly, setExploitOnly] = useState(false);
  const [selected, setSelected] = useState<EnrichedCVE | null>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return CVES.filter((c) => {
      if (platform !== "All" && !c.platform.toLowerCase().includes(platform.toLowerCase()))
        return false;
      if (severity !== "All" && c.severity !== severity) return false;
      if (c.epss < minEpss) return false;
      if (exploitOnly && !c.exploitAvailable) return false;
      if (!needle) return true;
      return (
        c.cve_id.toLowerCase().includes(needle) ||
        c.description.toLowerCase().includes(needle) ||
        c.vulnerability_type.toLowerCase().includes(needle) ||
        c.cwe.toLowerCase().includes(needle)
      );
    }).sort((a, b) => b.cvss_score - a.cvss_score);
  }, [q, platform, severity, minEpss, exploitOnly]);

  const stats = useMemo(() => cveStats(filtered), [filtered]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="grid h-9 w-9 place-items-center rounded-md bg-primary/15 text-primary ring-1 ring-primary/40"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M12 2 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-4Z" />
              </svg>
            </Link>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Threat Intelligence Center</h1>
              <p className="text-xs text-muted-foreground">
                Mobile CVE database · CVSS · EPSS · CWE · Vendor advisories
              </p>
            </div>
          </div>
          <nav className="flex gap-6 text-sm text-muted-foreground">
            <Link to="/" className="hover:text-foreground">
              Dashboard
            </Link>
            <Link to="/projects" className="hover:text-foreground">
              Projects
            </Link>
            <Link to="/assessments" className="hover:text-foreground">
              Assessments
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <div className="grid gap-4 md:grid-cols-5">
          <StatCard label="Advisories" value={stats.total} />
          <StatCard label="Critical" value={stats.critical} tint="text-red-400" />
          <StatCard label="High" value={stats.high} tint="text-orange-400" />
          <StatCard label="Exploit available" value={stats.exploitable} tint="text-red-400" />
          <StatCard label="EPSS ≥ 0.7" value={stats.highEpss} tint="text-yellow-400" />
        </div>

        <div className="rounded-lg border border-border bg-card/40 p-4">
          <div className="grid gap-3 md:grid-cols-6">
            <input
              className="md:col-span-2 rounded-md border border-input bg-background px-3 py-2 text-sm"
              placeholder="Search CVE, keyword, CWE…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as typeof platform)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="All">All platforms</option>
              <option value="Android">Android</option>
              <option value="iOS">iOS</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as typeof severity)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="All">All severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
            <label className="flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm">
              <span className="text-xs text-muted-foreground">EPSS ≥</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={minEpss}
                onChange={(e) => setMinEpss(Number(e.target.value))}
              />
              <span className="w-8 text-right font-mono text-xs">{minEpss.toFixed(2)}</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={exploitOnly}
                onChange={(e) => setExploitOnly(e.target.checked)}
              />
              Exploit available
            </label>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left">CVE</th>
                <th className="px-4 py-2 text-left">Severity</th>
                <th className="px-4 py-2 text-right">CVSS</th>
                <th className="px-4 py-2 text-right">EPSS</th>
                <th className="px-4 py-2 text-left">Platform</th>
                <th className="px-4 py-2 text-left">Type</th>
                <th className="px-4 py-2 text-left">CWE</th>
                <th className="px-4 py-2 text-left">Advisory</th>
                <th className="px-4 py-2 text-left">Exploit</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.cve_id}
                  className="cursor-pointer border-t border-border hover:bg-muted/30"
                  onClick={() => setSelected(c)}
                >
                  <td className="px-4 py-2 font-mono text-xs">{c.cve_id}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded border px-2 py-0.5 text-xs ${SEV_STYLES[c.severity] ?? ""}`}
                    >
                      {c.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right font-mono">{c.cvss_score.toFixed(1)}</td>
                  <td className="px-4 py-2 text-right font-mono">{c.epss.toFixed(2)}</td>
                  <td className="px-4 py-2">{c.platform}</td>
                  <td className="px-4 py-2">{c.vulnerability_type}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.cwe}</td>
                  <td className="px-4 py-2">{c.vendorAdvisory}</td>
                  <td className="px-4 py-2">
                    {c.exploitAvailable ? (
                      <span className="text-red-400">Yes</span>
                    ) : (
                      <span className="text-muted-foreground">No</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No advisories match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {selected && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setSelected(null)}
          >
            <div
              className="w-full max-w-2xl rounded-lg border border-border bg-card p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-xs text-muted-foreground">{selected.cve_id}</p>
                  <h3 className="mt-1 text-xl font-semibold">{selected.vulnerability_type}</h3>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span
                      className={`rounded border px-2 py-0.5 ${SEV_STYLES[selected.severity] ?? ""}`}
                    >
                      {selected.severity}
                    </span>
                    <span className="rounded border border-border px-2 py-0.5">
                      CVSS {selected.cvss_score.toFixed(1)}
                    </span>
                    <span className="rounded border border-border px-2 py-0.5">
                      EPSS {selected.epss.toFixed(2)}
                    </span>
                    <span className="rounded border border-border px-2 py-0.5 font-mono">
                      {selected.cwe}
                    </span>
                    <span className="rounded border border-border px-2 py-0.5">
                      {selected.vendorAdvisory} advisory
                    </span>
                    {selected.exploitAvailable && (
                      <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-red-300">
                        Exploit available
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              </div>
              <p className="mt-4 text-sm">{selected.description}</p>
              <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    Affected versions
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {selected.affected_versions.map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    Remediation
                  </p>
                  <p className="mt-1">{selected.remediation}</p>
                </div>
              </div>
              <div className="mt-4">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  Detection signature
                </p>
                <pre className="mt-1 overflow-auto rounded border border-border bg-muted/20 p-2 font-mono text-xs">
                  {selected.detection_signature}
                </pre>
              </div>
              <div className="mt-4">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">References</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {selected.references.map((r) => (
                    <li key={r}>
                      <a
                        href={r}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary hover:underline break-all"
                      >
                        {r}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StatCard({ label, value, tint }: { label: string; value: number; tint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${tint ?? ""}`}>{value}</p>
    </div>
  );
}
