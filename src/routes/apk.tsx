import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { analyzeApk } from "@/lib/apk/analyze";
import type { ApkAnalysis, ApkComponent, ApkFinding } from "@/lib/apk/types";
import { OWASP_M_TITLES } from "@/lib/apk/mappings";
import type { Severity } from "@/lib/assessments/types";

export const Route = createFileRoute("/apk")({
  head: () => ({
    meta: [
      { title: "APK Static Analysis — CyberMobilePenTest" },
      {
        name: "description",
        content:
          "Upload an Android APK and get an offline static analysis: manifest, permissions, exported components, deep links, signatures, and OWASP MASVS / Mobile Top 10 / CWE / MITRE-mapped findings.",
      },
      { property: "og:title", content: "APK Static Analysis — CyberMobilePenTest" },
      {
        property: "og:description",
        content:
          "Offline APK static analysis with OWASP MASVS, Mobile Top 10, CWE, and MITRE Mobile ATT&CK mappings.",
      },
    ],
  }),
  component: ApkAnalysisPage,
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

function ApkAnalysisPage() {
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<ApkAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<
    "overview" | "manifest" | "permissions" | "components" | "deeplinks" | "signature" | "findings"
  >("overview");

  const run = useCallback(async (f: File) => {
    setBusy(true);
    setError(null);
    setAnalysis(null);
    try {
      const result = await analyzeApk(f);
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
    const blob = new Blob([JSON.stringify(analysis, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${analysis.packageName}-apk-analysis.json`;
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
              <h1 className="text-lg font-semibold tracking-tight">APK Static Analysis</h1>
              <p className="text-xs text-muted-foreground">
                Offline manifest, component, and signature audit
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
            <Link to="/apk" className="text-foreground font-medium">
              APK Analysis
            </Link>
            <Link to="/ipa" className="hover:text-foreground">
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
              <h2 className="text-base font-semibold">Upload APK</h2>
              <p className="text-sm text-muted-foreground">
                The file is parsed entirely in your browser. Nothing is uploaded.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90">
                {busy ? "Analyzing…" : "Choose APK"}
                <input
                  type="file"
                  accept=".apk,application/vnd.android.package-archive"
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
              Failed to parse APK: {error}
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
                    ["manifest", "AndroidManifest.xml"],
                    ["permissions", `Permissions (${analysis.permissions.length})`],
                    ["components", "Components"],
                    ["deeplinks", `Deep Links (${analysis.deepLinks.length})`],
                    ["signature", "Signature"],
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
                {tab === "manifest" && <ManifestTab xml={analysis.manifestPreview} />}
                {tab === "permissions" && <PermissionsTab a={analysis} />}
                {tab === "components" && <ComponentsTab a={analysis} />}
                {tab === "deeplinks" && <DeepLinksTab a={analysis} />}
                {tab === "signature" && <SignatureTab a={analysis} />}
                {tab === "findings" && <FindingsTab findings={analysis.findings} />}
              </div>
            </section>
          </>
        )}

        {!analysis && !busy && (
          <section className="rounded-xl border border-dashed border-border bg-card/40 p-10 text-center text-sm text-muted-foreground">
            Upload an APK to see package info, permissions, exported components, deep links,
            signature, and auto-generated findings mapped to OWASP MASVS, Mobile Top 10, CWE, and
            MITRE Mobile ATT&CK.
          </section>
        )}
      </main>
    </div>
  );
}

function SummaryCards({ a }: { a: ApkAnalysis }) {
  const bySev = a.findings.reduce<Record<string, number>>((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, {});
  const cards: Array<[string, string]> = [
    ["Package", a.packageName],
    ["Version", `${a.versionName} (${a.versionCode})`],
    ["SDK", `min ${a.minSdkVersion ?? "?"} · target ${a.targetSdkVersion ?? "?"}`],
    ["Permissions", `${a.permissions.length} (${a.dangerousPermissions.length} dangerous)`],
    [
      "Exported",
      `${a.activities.filter((c) => c.exported).length} act · ${a.services.filter((c) => c.exported).length} svc · ${a.receivers.filter((c) => c.exported).length} rcv · ${a.providers.filter((c) => c.exported).length} prv`,
    ],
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

function OverviewTab({ a }: { a: ApkAnalysis }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Package information</h3>
        <KV label="Package" value={a.packageName} />
        <KV label="Label" value={a.applicationLabel ?? "—"} />
        <KV label="Version name" value={a.versionName} />
        <KV label="Version code" value={String(a.versionCode)} />
        <KV label="File" value={`${a.fileName} · ${fmtBytes(a.fileSize)}`} />
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">SDK & runtime</h3>
        <KV label="minSdkVersion" value={a.minSdkVersion ?? "—"} />
        <KV label="targetSdkVersion" value={a.targetSdkVersion ?? "—"} />
        <KV label="compileSdkVersion" value={a.compileSdkVersion ?? "—"} />
        <KV label="Debuggable" value={a.application.debuggable ? "Yes ⚠" : "No"} />
        <KV label="Allow backup" value={a.application.allowBackup ? "Yes ⚠" : "No"} />
        <KV
          label="Cleartext traffic"
          value={
            a.application.usesCleartextTraffic === null
              ? "Not set (platform default)"
              : a.application.usesCleartextTraffic
                ? "Allowed ⚠"
                : "Denied"
          }
        />
        <KV label="Network Security Config" value={a.application.networkSecurityConfig ?? "—"} />
      </div>
    </div>
  );
}

function ManifestTab({ xml }: { xml: string }) {
  return (
    <pre className="max-h-[70vh] overflow-auto rounded-md border border-border bg-background p-4 text-xs leading-relaxed">
      <code>{xml}</code>
    </pre>
  );
}

function PermissionsTab({ a }: { a: ApkAnalysis }) {
  if (a.permissions.length === 0)
    return <p className="text-sm text-muted-foreground">No permissions declared.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {a.permissions.map((p) => {
        const dangerous = a.dangerousPermissions.includes(p);
        return (
          <li
            key={p}
            className="flex items-center justify-between rounded border border-border/60 bg-background px-3 py-2"
          >
            <span className="font-mono text-xs">{p}</span>
            {dangerous && <SeverityBadge level="HIGH" />}
          </li>
        );
      })}
    </ul>
  );
}

function ComponentGroup({ title, items }: { title: string; items: ApkComponent[] }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">
        {title} <span className="text-muted-foreground">({items.length})</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">None declared.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((c) => (
            <li
              key={`${title}:${c.name}`}
              className="rounded border border-border/60 bg-background p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <code className="truncate text-xs">{c.name}</code>
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                    c.exported
                      ? "border-orange-500/40 bg-orange-500/10 text-orange-300"
                      : "border-border bg-muted text-muted-foreground"
                  }`}
                >
                  {c.exported ? "EXPORTED" : "internal"}
                </span>
              </div>
              {c.permission && (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  permission: {c.permission}
                </div>
              )}
              {c.intentFilters.length > 0 && (
                <div className="mt-2 space-y-1 text-[11px] text-muted-foreground">
                  {c.intentFilters.map((f, i) => (
                    <div key={i} className="font-mono">
                      {f.actions.join(", ") || "(no actions)"}
                      {f.categories.length > 0 && ` · ${f.categories.join(", ")}`}
                    </div>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ComponentsTab({ a }: { a: ApkAnalysis }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ComponentGroup title="Activities" items={a.activities} />
      <ComponentGroup title="Services" items={a.services} />
      <ComponentGroup title="Broadcast Receivers" items={a.receivers} />
      <ComponentGroup title="Content Providers" items={a.providers} />
    </div>
  );
}

function DeepLinksTab({ a }: { a: ApkAnalysis }) {
  if (a.deepLinks.length === 0)
    return <p className="text-sm text-muted-foreground">No deep links declared.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
        <tr>
          <th className="pb-2">Component</th>
          <th className="pb-2">Scheme</th>
          <th className="pb-2">Host</th>
          <th className="pb-2">Path</th>
          <th className="pb-2">autoVerify</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {a.deepLinks.map((d, i) => (
          <tr key={i}>
            <td className="py-2 font-mono text-xs">{d.component}</td>
            <td className="py-2 font-mono text-xs">{d.scheme}</td>
            <td className="py-2 font-mono text-xs">{d.host ?? "—"}</td>
            <td className="py-2 font-mono text-xs">{d.path ?? "—"}</td>
            <td className="py-2">{d.autoVerify ? "yes" : "no"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SignatureTab({ a }: { a: ApkAnalysis }) {
  if (a.signatures.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        No v1 signature block found. The APK may only use v2/v3 signing schemes, or may be unsigned.
      </p>
    );
  return (
    <div className="space-y-4">
      {a.signatures.map((s) => (
        <div key={s.fileName} className="rounded border border-border/60 bg-background p-4 text-sm">
          <div className="flex items-center justify-between">
            <div className="font-mono text-xs">{s.fileName}</div>
            <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-semibold">
              {s.algorithm}
            </span>
          </div>
          <KV label="Size" value={fmtBytes(s.sizeBytes)} />
          <KV label="SHA-256" value={<code className="font-mono text-[11px]">{s.sha256}</code>} />
          <KV label="SHA-1" value={<code className="font-mono text-[11px]">{s.sha1}</code>} />
        </div>
      ))}
    </div>
  );
}

function FindingsTab({ findings }: { findings: ApkFinding[] }) {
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
