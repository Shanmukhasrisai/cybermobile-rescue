import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  DEMO_CHECKLIST,
  DEMO_DEVICES,
  DEMO_ENDPOINTS,
  DEMO_EVIDENCE,
  DEMO_FINDINGS,
  DEMO_RUNTIME_CHECKS,
  DEMO_SESSION,
  DEMO_TIMELINE,
  DEMO_TRANSACTIONS,
} from "@/lib/dynamic/demo-data";
import type {
  ApiEndpoint,
  ChecklistItem,
  CheckStatus,
  DemoDevice,
  EvidenceItem,
  HttpTransaction,
  RuntimeCheck,
  RuntimeFinding,
  TimelineEvent,
} from "@/lib/dynamic/types";
import { downloadBlob, findingsToCsv, summariseSession } from "@/lib/dynamic/export";
import type { Severity } from "@/lib/assessments/types";

export const Route = createFileRoute("/dynamic")({
  head: () => ({
    meta: [
      { title: "Dynamic Testing Workspace — CyberMobilePenTest" },
      {
        name: "description",
        content:
          "SOC-style dashboard for authorized dynamic mobile security assessments: connected devices, runtime checks, network traffic, checklist, evidence, and PDF/CSV export.",
      },
      { property: "og:title", content: "Dynamic Testing Workspace — CyberMobilePenTest" },
      {
        property: "og:description",
        content:
          "Runtime findings, HTTP traffic, API inventory, checklist, and reporting for authorized mobile security assessments.",
      },
    ],
  }),
  component: DynamicWorkspacePage,
});

// ---------- Small primitives ----------------------------------------------

const SEV_STYLES: Record<Severity, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  INFO: "bg-muted text-muted-foreground border-border",
};

const STATUS_STYLES: Record<CheckStatus, string> = {
  pass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  fail: "bg-red-500/15 text-red-300 border-red-500/40",
  warn: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  unknown: "bg-muted text-muted-foreground border-border",
};

function SevBadge({ level }: { level: Severity }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${SEV_STYLES[level]}`}
    >
      {level}
    </span>
  );
}

function StatusPill({ status }: { status: CheckStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(11, 19) + "Z";
}

// ---------- Charts (inline SVG, no deps) ----------------------------------

function Sparkline({ values, color = "currentColor" }: { values: number[]; color?: string }) {
  const w = 240;
  const h = 60;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const points = values.map((v, i) => `${i * step},${h - (v / max) * (h - 4) - 2}`).join(" ");
  const area = `M0,${h} L${points} L${w},${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" preserveAspectRatio="none">
      <path d={area} fill={color} fillOpacity={0.15} />
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.5} />
    </svg>
  );
}

function BarChart({
  data,
  color = "currentColor",
}: {
  data: Array<{ label: string; value: number }>;
  color?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-1.5">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3 text-xs">
          <div className="w-24 shrink-0 truncate text-muted-foreground" title={d.label}>
            {d.label}
          </div>
          <div className="relative h-3 flex-1 overflow-hidden rounded bg-muted/40">
            <div
              className="h-full rounded"
              style={{ width: `${(d.value / max) * 100}%`, background: color }}
            />
          </div>
          <div className="w-10 shrink-0 text-right font-mono tabular-nums">{d.value}</div>
        </div>
      ))}
    </div>
  );
}

function Donut({
  segments,
  size = 120,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  size?: number;
}) {
  const total = segments.reduce((n, s) => n + s.value, 0) || 1;
  const r = size / 2 - 8;
  const cx = size / 2;
  const cy = size / 2;
  let offset = 0;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.1}
          strokeWidth={12}
        />
        {segments.map((s) => {
          const len = (s.value / total) * circumference;
          const el = (
            <circle
              key={s.label}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={12}
              strokeDasharray={`${len} ${circumference - len}`}
              strokeDashoffset={-offset}
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <ul className="space-y-1 text-xs">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
            <span className="text-muted-foreground">{s.label}</span>
            <span className="ml-auto font-mono tabular-nums">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Page -----------------------------------------------------------

type Tab = "overview" | "runtime" | "network" | "workflow" | "reporting";

function DynamicWorkspacePage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [checklist, setChecklist] = useState<ChecklistItem[]>(DEMO_CHECKLIST);
  const [notes, setNotes] = useState<string>(
    "Focus on refresh-token rotation and idempotency of /v2/transfers. Confirm root-detection bypass reproduces on stock device.",
  );

  const toggleItem = (id: string) =>
    setChecklist((prev) => prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c)));

  const progress = useMemo(
    () => Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100),
    [checklist],
  );

  const findings = DEMO_FINDINGS;
  const bySev = useMemo(
    () =>
      findings.reduce<Record<Severity, number>>(
        (acc, f) => {
          acc[f.severity] = (acc[f.severity] ?? 0) + 1;
          return acc;
        },
        { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
      ),
    [findings],
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur print:hidden">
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
              <h1 className="text-lg font-semibold tracking-tight">Dynamic Testing Workspace</h1>
              <p className="text-xs text-muted-foreground">
                Authorized assessments · educational labs · demonstrations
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
              APK
            </Link>
            <Link to="/ipa" className="hover:text-foreground">
              IPA
            </Link>
            <Link to="/dynamic" className="text-foreground font-medium">
              Dynamic
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-6 print:max-w-none print:px-0 print:py-0">
        <SessionBanner progress={progress} bySev={bySev} />

        <div className="mt-6 flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1 text-sm print:hidden">
          {(
            [
              ["overview", "Overview"],
              ["runtime", "Runtime Analysis"],
              ["network", "Network Analysis"],
              ["workflow", "Testing Workflow"],
              ["reporting", "Reporting"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1.5 transition ${
                tab === k
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <main className="mt-6 space-y-6">
          {tab === "overview" && <OverviewPane />}
          {tab === "runtime" && <RuntimePane checks={DEMO_RUNTIME_CHECKS} findings={findings} />}
          {tab === "network" && (
            <NetworkPane transactions={DEMO_TRANSACTIONS} endpoints={DEMO_ENDPOINTS} />
          )}
          {tab === "workflow" && (
            <WorkflowPane
              checklist={checklist}
              onToggle={toggleItem}
              progress={progress}
              timeline={DEMO_TIMELINE}
              evidence={DEMO_EVIDENCE}
              notes={notes}
              onNotesChange={setNotes}
              riskScore={DEMO_SESSION.riskScore}
              bySev={bySev}
            />
          )}
          {tab === "reporting" && <ReportingPane findings={findings} progress={progress} />}
        </main>
      </div>

      <style>{`
        @media print {
          nav, .print\\:hidden { display: none !important; }
          body { background: #fff !important; color: #000 !important; }
        }
      `}</style>
    </div>
  );
}

// ---------- Session banner -------------------------------------------------

function SessionBanner({ progress, bySev }: { progress: number; bySev: Record<Severity, number> }) {
  const s = DEMO_SESSION;
  return (
    <section className="rounded-xl border border-border bg-gradient-to-br from-card to-card/70 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            {s.status} session · {s.id}
          </div>
          <h2 className="mt-1 text-xl font-semibold">{s.target}</h2>
          <p className="text-sm text-muted-foreground">
            {s.package} · {s.platform} · tester {s.tester} · started{" "}
            {new Date(s.startedAt).toISOString().slice(0, 16).replace("T", " ")}Z
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <Metric label="Progress" value={`${progress}%`} accent="text-primary" />
          <Metric label="Risk score" value={`${s.riskScore}`} accent="text-orange-300" />
          <Metric
            label="Findings"
            value={`${bySev.CRITICAL + bySev.HIGH + bySev.MEDIUM + bySev.LOW + bySev.INFO}`}
            accent="text-foreground"
          />
        </div>
      </div>
      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-muted/40">
        <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
      </div>
    </section>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="min-w-[92px] rounded-lg border border-border bg-background/40 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-xl font-semibold ${accent}`}>{value}</div>
    </div>
  );
}

// ---------- Overview -------------------------------------------------------

function OverviewPane() {
  const android = DEMO_DEVICES.filter((d) => d.platform === "android");
  const ios = DEMO_DEVICES.filter((d) => d.platform === "ios");
  const trafficPerMinute = [2, 3, 5, 4, 6, 8, 7, 5, 9, 11, 8, 6, 4, 5, 7];
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`Android emulators (${android.length})`}>
          <ul className="space-y-2">
            {android.map((d) => (
              <DeviceRow key={d.id} d={d} />
            ))}
          </ul>
        </Panel>
        <Panel title={`iOS simulators (${ios.length})`}>
          <ul className="space-y-2">
            {ios.map((d) => (
              <DeviceRow key={d.id} d={d} />
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Network throughput" subtitle="Requests / minute (last 15 min)">
          <div className="text-primary">
            <Sparkline values={trafficPerMinute} />
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
            <span>15m ago</span>
            <span>now</span>
          </div>
        </Panel>
        <Panel title="Runtime posture">
          <BarChart
            data={[
              {
                label: "Pass",
                value: DEMO_RUNTIME_CHECKS.filter((c) => c.status === "pass").length,
              },
              {
                label: "Warn",
                value: DEMO_RUNTIME_CHECKS.filter((c) => c.status === "warn").length,
              },
              {
                label: "Fail",
                value: DEMO_RUNTIME_CHECKS.filter((c) => c.status === "fail").length,
              },
              {
                label: "Unknown",
                value: DEMO_RUNTIME_CHECKS.filter((c) => c.status === "unknown").length,
              },
            ]}
            color="hsl(var(--primary))"
          />
        </Panel>
        <Panel title="Session activity">
          <ul className="space-y-2 text-sm">
            {DEMO_TIMELINE.slice(-4)
              .reverse()
              .map((t, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  <div>
                    <div className="text-xs text-muted-foreground">{fmtTime(t.ts)}</div>
                    <div>{t.message}</div>
                  </div>
                </li>
              ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

function DeviceRow({ d }: { d: DemoDevice }) {
  const stateColor =
    d.state === "running"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
      : d.state === "booting"
        ? "bg-yellow-500/20 text-yellow-300 border-yellow-500/40"
        : "bg-muted text-muted-foreground border-border";
  return (
    <li className="rounded border border-border/60 bg-background p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">{d.name}</div>
          <div className="text-[11px] text-muted-foreground">{d.osVersion}</div>
        </div>
        <span
          className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${stateColor}`}
        >
          {d.state}
        </span>
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-2 text-[11px] text-muted-foreground">
        <Info label="Serial" value={d.serial} />
        <Info label="Arch" value={d.arch} />
        <Info label="IP" value={d.ip} />
        <Info
          label={d.platform === "android" ? "Rooted" : "Jailbroken"}
          value={(d.platform === "android" ? d.rooted : d.jailbroken) ? "yes ⚠" : "no"}
        />
      </dl>
    </li>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="uppercase tracking-wide">{label}</dt>
      <dd className="mt-0.5 truncate font-mono text-foreground">{value}</dd>
    </div>
  );
}

// ---------- Runtime --------------------------------------------------------

function RuntimePane({ checks, findings }: { checks: RuntimeCheck[]; findings: RuntimeFinding[] }) {
  return (
    <>
      <Panel title="Runtime checks" subtitle="Simulated posture across the running session">
        <ul className="grid gap-2 md:grid-cols-2">
          {checks.map((c) => (
            <li
              key={c.key}
              className="flex items-start gap-3 rounded border border-border/60 bg-background p-3"
            >
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{c.label}</span>
                  <SevBadge level={c.severity} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{c.detail}</p>
              </div>
              <StatusPill status={c.status} />
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={`Runtime findings (${findings.length})`}>
        <div className="space-y-3">
          {findings.map((f) => (
            <article key={f.id} className="rounded border border-border/60 bg-background p-4">
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-muted-foreground">{f.id}</span>
                  <h3 className="text-sm font-semibold">{f.title}</h3>
                </div>
                <SevBadge level={f.severity} />
              </header>
              <p className="mt-2 text-sm text-muted-foreground">{f.detail}</p>
              <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                <Chip>Category · {f.category}</Chip>
                <Chip>MASVS · {f.masvs}</Chip>
                <Chip>MITRE · {f.mitre}</Chip>
              </div>
            </article>
          ))}
        </div>
      </Panel>
    </>
  );
}

// ---------- Network --------------------------------------------------------

function NetworkPane({
  transactions,
  endpoints,
}: {
  transactions: HttpTransaction[];
  endpoints: ApiEndpoint[];
}) {
  const [selected, setSelected] = useState<HttpTransaction | null>(transactions[0] ?? null);
  const totalBytes = transactions.reduce((n, t) => n + t.bytesIn + t.bytesOut, 0);
  const cleartext = transactions.filter((t) => t.scheme === "http").length;
  const errors = transactions.filter((t) => t.status >= 400).length;
  const latencies = transactions.map((t) => t.ms);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Requests" value={`${transactions.length}`} sub="in current session" />
        <StatCard
          label="Cleartext"
          value={`${cleartext}`}
          sub="HTTP / total"
          accent={cleartext > 0 ? "text-red-300" : undefined}
        />
        <StatCard
          label="Errors"
          value={`${errors}`}
          sub="HTTP 4xx / 5xx"
          accent={errors > 0 ? "text-orange-300" : undefined}
        />
        <StatCard label="Data" value={fmtBytes(totalBytes)} sub="in + out" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Latency" subtitle="Per-request response time (ms)">
          <div className="text-primary">
            <Sparkline values={latencies} />
          </div>
        </Panel>
        <Panel title="Status distribution">
          <Donut
            segments={[
              {
                label: "2xx",
                value: transactions.filter((t) => t.status < 300).length,
                color: "#34d399",
              },
              {
                label: "3xx",
                value: transactions.filter((t) => t.status >= 300 && t.status < 400).length,
                color: "#60a5fa",
              },
              {
                label: "4xx",
                value: transactions.filter((t) => t.status >= 400 && t.status < 500).length,
                color: "#fbbf24",
              },
              {
                label: "5xx",
                value: transactions.filter((t) => t.status >= 500).length,
                color: "#f87171",
              },
            ]}
          />
        </Panel>
        <Panel title="Top endpoints by call count">
          <BarChart
            data={endpoints
              .slice()
              .sort((a, b) => b.calls - a.calls)
              .slice(0, 6)
              .map((e) => ({ label: `${e.method} ${e.path}`, value: e.calls }))}
            color="hsl(var(--primary))"
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel title="Request timeline" className="lg:col-span-3">
          <div className="overflow-hidden rounded border border-border/60">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-left uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5">Time</th>
                  <th className="px-2 py-1.5">Method</th>
                  <th className="px-2 py-1.5">Host / Path</th>
                  <th className="px-2 py-1.5">Status</th>
                  <th className="px-2 py-1.5 text-right">ms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {transactions.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelected(t)}
                    className={`cursor-pointer hover:bg-muted/30 ${
                      selected?.id === t.id ? "bg-muted/40" : ""
                    }`}
                  >
                    <td className="px-2 py-1.5 font-mono">{fmtTime(t.ts)}</td>
                    <td className="px-2 py-1.5 font-mono">{t.method}</td>
                    <td className="px-2 py-1.5">
                      <span
                        className={
                          t.scheme === "http"
                            ? "font-mono text-red-300"
                            : "font-mono text-foreground"
                        }
                      >
                        {t.scheme}://
                      </span>
                      <span className="font-mono">
                        {t.host}
                        {t.path}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 font-mono">
                      <StatusCode code={t.status} />
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">{t.ms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Request details" className="lg:col-span-2">
          {selected ? <TransactionDetail t={selected} /> : <Empty text="Select a request." />}
        </Panel>
      </div>

      <Panel title={`API endpoint inventory (${endpoints.length})`}>
        <div className="overflow-hidden rounded border border-border/60">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-left uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5">Method</th>
                <th className="px-2 py-1.5">Host</th>
                <th className="px-2 py-1.5">Path</th>
                <th className="px-2 py-1.5 text-right">Calls</th>
                <th className="px-2 py-1.5 text-right">Avg ms</th>
                <th className="px-2 py-1.5">Auth</th>
                <th className="px-2 py-1.5 text-right">Error rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {endpoints.map((e) => (
                <tr key={`${e.method} ${e.host}${e.path}`}>
                  <td className="px-2 py-1.5 font-mono">{e.method}</td>
                  <td className="px-2 py-1.5 font-mono">{e.host}</td>
                  <td className="px-2 py-1.5 font-mono">{e.path}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{e.calls}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{e.avgMs}</td>
                  <td className="px-2 py-1.5">{e.authenticated ? "yes" : "no"}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                    {(e.errorRate * 100).toFixed(0)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

function StatusCode({ code }: { code: number }) {
  const cls =
    code >= 500
      ? "text-red-300"
      : code >= 400
        ? "text-yellow-300"
        : code >= 300
          ? "text-sky-300"
          : "text-emerald-300";
  return <span className={cls}>{code}</span>;
}

function TransactionDetail({ t }: { t: HttpTransaction }) {
  return (
    <dl className="space-y-2 text-xs">
      <Row k="ID" v={t.id} />
      <Row k="Timestamp" v={t.ts} />
      <Row k="Method" v={t.method} />
      <Row k="URL" v={`${t.scheme}://${t.host}${t.path}`} />
      <Row k="Status" v={String(t.status)} />
      <Row k="Latency" v={`${t.ms} ms`} />
      <Row k="Sent / received" v={`${fmtBytes(t.bytesOut)} / ${fmtBytes(t.bytesIn)}`} />
      <Row k="TLS" v={t.tls ?? "—"} />
      {t.notes && (
        <div className="rounded border border-yellow-500/40 bg-yellow-500/10 p-2 text-yellow-200">
          {t.notes}
        </div>
      )}
    </dl>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-3 gap-2 border-b border-border/40 pb-1 last:border-0 last:pb-0">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="col-span-2 break-all font-mono">{v}</dd>
    </div>
  );
}

// ---------- Workflow -------------------------------------------------------

function WorkflowPane({
  checklist,
  onToggle,
  progress,
  timeline,
  evidence,
  notes,
  onNotesChange,
  riskScore,
  bySev,
}: {
  checklist: ChecklistItem[];
  onToggle: (id: string) => void;
  progress: number;
  timeline: TimelineEvent[];
  evidence: EvidenceItem[];
  notes: string;
  onNotesChange: (s: string) => void;
  riskScore: number;
  bySev: Record<Severity, number>;
}) {
  const grouped = useMemo(() => {
    const map = new Map<string, ChecklistItem[]>();
    for (const c of checklist) {
      const arr = map.get(c.category) ?? [];
      arr.push(c);
      map.set(c.category, arr);
    }
    return [...map.entries()];
  }, [checklist]);

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Assessment progress" className="lg:col-span-2">
          <div className="flex items-center gap-4">
            <div className="text-3xl font-semibold text-primary">{progress}%</div>
            <div className="flex-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted/40">
                <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {checklist.filter((c) => c.done).length} of {checklist.length} checks complete
              </div>
            </div>
          </div>
        </Panel>
        <Panel title="Risk scoring">
          <div className="flex items-center gap-4">
            <div className="text-3xl font-semibold text-orange-300">{riskScore}</div>
            <div className="flex-1 text-xs text-muted-foreground">
              {bySev.CRITICAL} critical · {bySev.HIGH} high · {bySev.MEDIUM} medium · {bySev.LOW}{" "}
              low
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Testing checklist" subtitle="MASVS-aligned dynamic checks">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {grouped.map(([cat, items]) => (
            <div key={cat}>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {cat}
              </div>
              <ul className="space-y-1.5">
                {items.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-start gap-2 rounded border border-border/60 bg-background p-2 text-xs"
                  >
                    <input
                      id={c.id}
                      type="checkbox"
                      checked={c.done}
                      onChange={() => onToggle(c.id)}
                      className="mt-0.5 h-3.5 w-3.5 accent-primary"
                    />
                    <label htmlFor={c.id} className="flex-1 cursor-pointer">
                      <div className={c.done ? "line-through text-muted-foreground" : ""}>
                        {c.title}
                      </div>
                      {c.masvs && (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">{c.masvs}</div>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={`Timeline (${timeline.length})`}>
          <ol className="relative space-y-3 border-l border-border/60 pl-4 text-sm">
            {timeline.map((t, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" />
                <div className="text-[11px] text-muted-foreground">
                  {fmtTime(t.ts)} · {t.kind}
                </div>
                <div>{t.message}</div>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title={`Evidence (${evidence.length})`}>
          <ul className="space-y-2 text-sm">
            {evidence.map((e) => (
              <li key={e.id} className="rounded border border-border/60 bg-background p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                      {e.kind}
                    </span>
                    <span className="font-mono text-xs">{e.name}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">{fmtBytes(e.sizeBytes)}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{e.summary}</p>
                <div className="mt-1 text-[10px] text-muted-foreground">
                  captured {fmtTime(e.capturedAt)}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Tester notes">
        <textarea
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          rows={5}
          className="w-full resize-y rounded-md border border-border bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          placeholder="Working notes, reproduction steps, hypotheses…"
        />
      </Panel>
    </>
  );
}

// ---------- Reporting -----------------------------------------------------

function ReportingPane({ findings, progress }: { findings: RuntimeFinding[]; progress: number }) {
  const summary = summariseSession({ ...DEMO_SESSION, progress }, findings);

  const exportCsv = () =>
    downloadBlob(findingsToCsv(findings), `${DEMO_SESSION.id}-findings.csv`, "text/csv");
  const exportSummary = () =>
    downloadBlob(summary, `${DEMO_SESSION.id}-executive-summary.md`, "text/markdown");
  const exportPdf = () => window.print();

  return (
    <>
      <Panel title="Report actions" subtitle="Client-side export — nothing is uploaded">
        <div className="flex flex-wrap gap-3 print:hidden">
          <button
            onClick={exportPdf}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Export report as PDF
          </button>
          <button
            onClick={exportCsv}
            className="rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-muted"
          >
            Export findings CSV
          </button>
          <button
            onClick={exportSummary}
            className="rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-muted"
          >
            Export executive summary (.md)
          </button>
        </div>
      </Panel>

      <Panel title="Executive summary">
        <div className="space-y-3 text-sm">
          <p>
            The <strong>{DEMO_SESSION.target}</strong> mobile application ({DEMO_SESSION.package})
            was assessed on <strong>{DEMO_SESSION.platform}</strong> using an authorized dynamic
            testing session led by <strong>{DEMO_SESSION.tester}</strong>. Testing exercised
            authentication, payments, and telemetry flows against a rooted Android device and a
            jailbroken iOS simulator to evaluate runtime resilience.
          </p>
          <p>
            The application enforces TLS 1.3 on primary API hosts and applies FLAG_SECURE on
            sensitive screens. However, SSL pinning is inconsistent, a cleartext telemetry beacon
            leaks user identifiers, and root/jailbreak detection is trivially bypassed with Frida.
            The overall risk score is <strong>{DEMO_SESSION.riskScore} / 100</strong>.
          </p>
          <ul className="ml-5 list-disc text-muted-foreground">
            <li>Immediate: pin all API hosts and remove cleartext telemetry.</li>
            <li>Short term: harden root/jailbreak detection with server-side attestation.</li>
            <li>
              Medium term: migrate refresh tokens to hardware-backed keystore (StrongBox / Secure
              Enclave).
            </li>
          </ul>
        </div>
      </Panel>

      <Panel title="Technical summary">
        <div className="overflow-hidden rounded border border-border/60">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-left uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5">ID</th>
                <th className="px-2 py-1.5">Title</th>
                <th className="px-2 py-1.5">Severity</th>
                <th className="px-2 py-1.5">MASVS</th>
                <th className="px-2 py-1.5">MITRE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {findings.map((f) => (
                <tr key={f.id}>
                  <td className="px-2 py-1.5 font-mono">{f.id}</td>
                  <td className="px-2 py-1.5">{f.title}</td>
                  <td className="px-2 py-1.5">
                    <SevBadge level={f.severity} />
                  </td>
                  <td className="px-2 py-1.5 font-mono">{f.masvs}</td>
                  <td className="px-2 py-1.5 font-mono">{f.mitre}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

// ---------- Shared helpers -------------------------------------------------

function Panel({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-border bg-card p-4 shadow-sm ${className ?? ""}`}>
      <header className="mb-3 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {subtitle && <span className="text-[11px] text-muted-foreground">{subtitle}</span>}
      </header>
      {children}
    </section>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${accent ?? "text-foreground"}`}>{value}</div>
      <div className="text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono">
      {children}
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="p-4 text-center text-xs text-muted-foreground">{text}</div>;
}
