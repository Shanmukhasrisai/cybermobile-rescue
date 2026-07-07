import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { analyzeIpa } from "@/lib/ipa/analyze";
import type { IpaAnalysis, IpaFinding } from "@/lib/ipa/types";
import { OWASP_M_TITLES } from "@/lib/apk/mappings";
import type { Severity } from "@/lib/assessments/types";

export const Route = createFileRoute("/ipa")({
  head: () => ({
    meta: [
      { title: "iOS IPA Static Analysis — CyberMobilePenTest" },
      {
        name: "description",
        content:
          "Upload an iOS IPA and get an offline static analysis: Info.plist, ATS, URL schemes, entitlements, provisioning profile, frameworks, and OWASP MASVS / Mobile Top 10 / CWE / MITRE-mapped findings.",
      },
      { property: "og:title", content: "iOS IPA Static Analysis — CyberMobilePenTest" },
      {
        property: "og:description",
        content:
          "Offline IPA static analysis with OWASP MASVS, Mobile Top 10, CWE, and MITRE Mobile ATT&CK mappings.",
      },
    ],
  }),
  component: IpaAnalysisPage,
});

const SEV_STYLES: Record<Severity, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  INFO: "bg-muted text-muted-foreground border-border",
};

function SeverityBadge({ level }: { level: Severity }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold tracking-wide ${SEV_STYLES[level]}`}
    >
      {level}
    </span>
  );
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function IpaAnalysisPage() {
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<IpaAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<
    | "overview"
    | "plist"
    | "ats"
    | "urlschemes"
    | "entitlements"
    | "privacy"
    | "frameworks"
    | "provisioning"
    | "findings"
  >("overview");

  const run = useCallback(async (f: File) => {
    setBusy(true);
    setError(null);
    setAnalysis(null);
    try {
      const result = await analyzeIpa(f);
      setAnalysis(result);
      setTab("overview");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const download = () => {
    if (!analysis) return;
    // strip binary-ish fields for a cleaner export
    const clean: Record<string, unknown> = { ...analysis };
    delete (clean as { infoPlist?: unknown }).infoPlist;
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${analysis.bundleIdentifier}-ipa-analysis.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
                <path d="m9 12 2 2 4-4" />
              </svg>
            </Link>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">iOS IPA Static Analysis</h1>
              <p className="text-xs text-muted-foreground">
                Offline Info.plist, entitlement, and provisioning audit
              </p>
            </div>
          </div>
          <nav className="flex gap-6 text-sm text-muted-foreground">
            <Link to="/" className="hover:text-foreground">
              Dashboard
            </Link>
            <Link to="/assessments" className="hover:text-foreground">
              Assessments
            </Link>
            <Link to="/apk" className="hover:text-foreground">
              APK Analysis
            </Link>
            <Link to="/ipa" className="text-foreground font-medium">
              IPA Analysis
            </Link>
            <Link to="/dynamic" className="hover:text-foreground">
              Dynamic
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-8">
        <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-base font-semibold">Upload IPA</h2>
              <p className="text-sm text-muted-foreground">
                The file is parsed entirely in your browser. Nothing is uploaded.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90">
                {busy ? "Analyzing…" : "Choose IPA"}
                <input
                  type="file"
                  accept=".ipa,application/octet-stream"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setFile(f);
                    void run(f);
                  }}
                />
              </label>
              {analysis && (
                <button
                  onClick={download}
                  className="rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-muted"
                >
                  Export JSON
                </button>
              )}
            </div>
          </div>
          {file && (
            <p className="mt-4 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{file.name}</span> ·{" "}
              {fmtBytes(file.size)}
            </p>
          )}
          {error && (
            <div className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
              Failed to parse IPA: {error}
            </div>
          )}
        </section>

        {analysis && (
          <>
            <SummaryCards a={analysis} />

            <section className="rounded-xl border border-border bg-card shadow-sm">
              <div className="flex flex-wrap gap-1 border-b border-border p-2 text-sm">
                {(
                  [
                    ["overview", "Overview"],
                    ["plist", "Info.plist"],
                    ["ats", "ATS"],
                    [
                      "urlschemes",
                      `URL Schemes (${analysis.urlTypes.reduce((n, u) => n + u.schemes.length, 0)})`,
                    ],
                    ["entitlements", `Entitlements (${Object.keys(analysis.entitlements).length})`],
                    ["privacy", `Privacy (${analysis.privacyDescriptions.length})`],
                    ["frameworks", `Frameworks (${analysis.frameworks.length})`],
                    ["provisioning", "Provisioning"],
                    ["findings", `Findings (${analysis.findings.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setTab(key)}
                    className={`rounded-md px-3 py-1.5 transition ${
                      tab === key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="p-6">
                {tab === "overview" && <OverviewTab a={analysis} />}
                {tab === "plist" && <PlistTab xml={analysis.infoPlistPreview} />}
                {tab === "ats" && <AtsTab a={analysis} />}
                {tab === "urlschemes" && <UrlSchemesTab a={analysis} />}
                {tab === "entitlements" && <EntitlementsTab a={analysis} />}
                {tab === "privacy" && <PrivacyTab a={analysis} />}
                {tab === "frameworks" && <FrameworksTab a={analysis} />}
                {tab === "provisioning" && <ProvisioningTab a={analysis} />}
                {tab === "findings" && <FindingsTab findings={analysis.findings} />}
              </div>
            </section>
          </>
        )}

        {!analysis && !busy && (
          <section className="rounded-xl border border-dashed border-border bg-card/40 p-10 text-center text-sm text-muted-foreground">
            Upload an IPA to see bundle info, ATS config, URL schemes, entitlements, privacy
            descriptions, frameworks, provisioning profile, and auto-generated findings mapped to
            OWASP MASVS, Mobile Top 10, CWE, and MITRE Mobile ATT&CK.
          </section>
        )}
      </main>
    </div>
  );
}

function SummaryCards({ a }: { a: IpaAnalysis }) {
  const bySev = a.findings.reduce<Record<string, number>>((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, {});
  const cards: Array<[string, string]> = [
    ["Bundle ID", a.bundleIdentifier],
    ["Version", `${a.bundleShortVersion} (${a.bundleVersion})`],
    ["Minimum iOS", a.minimumOSVersion ?? "—"],
    [
      "ATS",
      a.ats.allowsArbitraryLoads
        ? "Arbitrary loads"
        : `${a.ats.exceptionDomains.length} exception domain(s)`,
    ],
    ["Frameworks", `${a.frameworks.length}`],
    [
      "Findings",
      `${a.findings.length} (${bySev.CRITICAL ?? 0} crit · ${bySev.HIGH ?? 0} high · ${bySev.MEDIUM ?? 0} med · ${bySev.LOW ?? 0} low)`,
    ],
  ];
  return (
    <section className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
      {cards.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-border bg-card p-4">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="mt-1 truncate text-sm font-semibold" title={value}>
            {value}
          </div>
        </div>
      ))}
    </section>
  );
}

function KV({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <div className="text-muted-foreground">{label}</div>
      <div className="col-span-2 break-all">{value}</div>
    </div>
  );
}

function OverviewTab({ a }: { a: IpaAnalysis }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Bundle information</h3>
        <KV label="Bundle name" value={a.bundleName ?? "—"} />
        <KV label="Display name" value={a.bundleDisplayName ?? "—"} />
        <KV label="Identifier" value={a.bundleIdentifier} />
        <KV label="Short version" value={a.bundleShortVersion} />
        <KV label="Version" value={a.bundleVersion} />
        <KV label="Executable" value={a.executable ?? "—"} />
        <KV label="File" value={`${a.fileName} · ${fmtBytes(a.fileSize)}`} />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">Platform & capabilities</h3>
        <KV label="MinimumOSVersion" value={a.minimumOSVersion ?? "—"} />
        <KV label="DTPlatformVersion" value={a.platformVersion ?? "—"} />
        <KV label="DTSDKName" value={a.sdkName ?? "—"} />
        <KV
          label="UIDeviceFamily"
          value={a.supportedDevices.length ? a.supportedDevices.join(", ") : "—"}
        />
        <KV
          label="Background modes"
          value={a.backgroundModes.length ? a.backgroundModes.join(", ") : "—"}
        />
        <KV
          label="Required capabilities"
          value={a.requiredCapabilities.length ? a.requiredCapabilities.join(", ") : "—"}
        />
        <KV label="Code signed" value={a.hasCodeSignature ? "Yes" : "No ⚠"} />
      </div>
    </div>
  );
}

function PlistTab({ xml }: { xml: string }) {
  return (
    <pre className="max-h-[70vh] overflow-auto rounded-md border border-border bg-background p-4 text-xs leading-relaxed">
      <code>{xml}</code>
    </pre>
  );
}

function AtsTab({ a }: { a: IpaAnalysis }) {
  const flags: Array<[string, boolean]> = [
    ["NSAllowsArbitraryLoads", a.ats.allowsArbitraryLoads],
    ["NSAllowsArbitraryLoadsInWebContent", a.ats.allowsArbitraryLoadsInWebContent],
    ["NSAllowsArbitraryLoadsForMedia", a.ats.allowsArbitraryLoadsForMedia],
    ["NSAllowsLocalNetworking", a.ats.allowsLocalNetworking],
  ];
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Global ATS flags</h3>
        <div className="grid gap-2 md:grid-cols-2">
          {flags.map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between rounded border border-border/60 bg-background px-3 py-2 text-sm"
            >
              <code className="font-mono text-xs">{k}</code>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  v
                    ? "border-orange-500/40 bg-orange-500/10 text-orange-300"
                    : "border-border bg-muted text-muted-foreground"
                }`}
              >
                {v ? "TRUE" : "false"}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">
          Exception domains ({a.ats.exceptionDomains.length})
        </h3>
        {a.ats.exceptionDomains.length === 0 ? (
          <p className="text-xs text-muted-foreground">None declared.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="pb-2">Domain</th>
                <th className="pb-2">Insecure HTTP</th>
                <th className="pb-2">Min TLS</th>
                <th className="pb-2">Forward secrecy</th>
                <th className="pb-2">Sub-domains</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {a.ats.exceptionDomains.map((d) => (
                <tr key={d.domain}>
                  <td className="py-2 font-mono text-xs">{d.domain}</td>
                  <td className="py-2">{d.allowsInsecureHTTPLoads ? "yes ⚠" : "no"}</td>
                  <td className="py-2 font-mono text-xs">{d.minimumTLSVersion ?? "—"}</td>
                  <td className="py-2">
                    {d.requiresForwardSecrecy === false
                      ? "disabled ⚠"
                      : d.requiresForwardSecrecy === true
                        ? "required"
                        : "default"}
                  </td>
                  <td className="py-2">{d.includesSubdomains ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function UrlSchemesTab({ a }: { a: IpaAnalysis }) {
  if (a.urlTypes.length === 0)
    return <p className="text-sm text-muted-foreground">No URL types declared.</p>;
  return (
    <div className="space-y-3">
      {a.urlTypes.map((u, i) => (
        <div key={i} className="rounded border border-border/60 bg-background p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">{u.name ?? "(unnamed)"}</div>
            <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-semibold">
              {u.role ?? "Viewer"}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {u.schemes.map((s) => (
              <code
                key={s}
                className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-xs"
              >
                {s}://
              </code>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EntitlementsTab({ a }: { a: IpaAnalysis }) {
  const entries = Object.entries(a.entitlements);
  if (entries.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        No entitlements exposed (embedded.mobileprovision missing or App Store re-signed).
      </p>
    );
  return (
    <ul className="space-y-1 text-sm">
      {entries.map(([k, v]) => (
        <li
          key={k}
          className="flex items-start justify-between gap-4 rounded border border-border/60 bg-background px-3 py-2"
        >
          <code className="font-mono text-xs">{k}</code>
          <code className="max-w-[60%] break-all text-right font-mono text-[11px] text-muted-foreground">
            {typeof v === "object" ? JSON.stringify(v) : String(v)}
          </code>
        </li>
      ))}
    </ul>
  );
}

function PrivacyTab({ a }: { a: IpaAnalysis }) {
  if (a.privacyDescriptions.length === 0)
    return <p className="text-sm text-muted-foreground">No NS*UsageDescription keys declared.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {a.privacyDescriptions.map((p) => (
        <li key={p.key} className="rounded border border-border/60 bg-background p-3">
          <code className="font-mono text-xs">{p.key}</code>
          <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
        </li>
      ))}
    </ul>
  );
}

function FrameworksTab({ a }: { a: IpaAnalysis }) {
  if (a.frameworks.length === 0)
    return <p className="text-sm text-muted-foreground">No embedded frameworks detected.</p>;
  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {a.frameworks.map((f) => (
        <li
          key={f.path}
          className="rounded border border-border/60 bg-background p-3 text-sm"
          title={f.path}
        >
          <div className="font-semibold">{f.name}</div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{f.path}</div>
        </li>
      ))}
    </ul>
  );
}

function ProvisioningTab({ a }: { a: IpaAnalysis }) {
  const p = a.provisioning;
  if (!p.present)
    return (
      <p className="text-sm text-muted-foreground">
        No embedded.mobileprovision found (App Store distributions are re-signed by Apple and do not
        carry one).
      </p>
    );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Profile</h3>
        <KV label="Name" value={p.name ?? "—"} />
        <KV label="App ID" value={p.appIdName ?? "—"} />
        <KV label="Team" value={p.teamName ?? "—"} />
        <KV label="Team ID" value={p.teamIdentifier?.join(", ") ?? "—"} />
        <KV label="UUID" value={p.uuid ?? "—"} />
        <KV label="Created" value={p.creationDate ?? "—"} />
        <KV
          label="Expires"
          value={p.expirationDate ? `${p.expirationDate}${p.expired ? " ⚠ expired" : ""}` : "—"}
        />
        <KV
          label="Distribution"
          value={
            p.provisionsAllDevices
              ? "Enterprise (all devices)"
              : p.provisionedDevices && p.provisionedDevices.length > 0
                ? `Ad-hoc (${p.provisionedDevices.length} devices)`
                : "Development / App Store"
          }
        />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">
          Developer certificates ({p.certificates.length})
        </h3>
        {p.certificates.length === 0 ? (
          <p className="text-xs text-muted-foreground">No certificates embedded.</p>
        ) : (
          <div className="space-y-3">
            {p.certificates.map((c) => (
              <div
                key={c.index}
                className="rounded border border-border/60 bg-background p-3 text-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="font-mono text-xs">Certificate #{c.index + 1}</div>
                  <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-semibold">
                    {fmtBytes(c.sizeBytes)}
                  </span>
                </div>
                <KV
                  label="SHA-256"
                  value={<code className="font-mono text-[11px]">{c.sha256}</code>}
                />
                <KV label="SHA-1" value={<code className="font-mono text-[11px]">{c.sha1}</code>} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FindingsTab({ findings }: { findings: IpaFinding[] }) {
  if (findings.length === 0)
    return <p className="text-sm text-muted-foreground">No findings generated.</p>;
  return (
    <div className="space-y-4">
      {findings.map((f) => (
        <article key={f.id} className="rounded-lg border border-border bg-background p-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{f.title}</h3>
            <SeverityBadge level={f.severity} />
          </header>
          <p className="mt-2 text-sm text-muted-foreground">{f.description}</p>
          <div className="mt-3 rounded bg-muted/40 p-3 text-xs">
            <div className="font-semibold text-foreground">Evidence</div>
            <div className="font-mono">{f.evidence}</div>
          </div>
          <div className="mt-3 text-xs">
            <div className="font-semibold text-foreground">Remediation</div>
            <div className="text-muted-foreground">{f.remediation}</div>
          </div>
          <dl className="mt-4 grid gap-2 border-t border-border/60 pt-3 text-[11px] md:grid-cols-4">
            <MappingChips label="OWASP MASVS" items={f.mapping.masvs} />
            <MappingChips
              label="Mobile Top 10"
              items={f.mapping.owaspMobileTop10.map((m) => `${m} · ${OWASP_M_TITLES[m] ?? ""}`)}
            />
            <MappingChips label="CWE" items={f.mapping.cwe} />
            <MappingChips label="MITRE Mobile" items={f.mapping.mitre} />
          </dl>
        </article>
      ))}
    </div>
  );
}

function MappingChips({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex flex-wrap gap-1">
        {items.map((i) => (
          <span
            key={i}
            className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono"
          >
            {i}
          </span>
        ))}
      </dd>
    </div>
  );
}
