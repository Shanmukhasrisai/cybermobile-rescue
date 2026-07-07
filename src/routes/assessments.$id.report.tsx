import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { computeRiskScore, useAssessment } from "@/lib/assessments/store";
import { SEVERITIES, type Severity } from "@/lib/assessments/types";
import { downloadBlob } from "@/lib/assessments/export";
import { buildReport, findingsToCsvDetailed, toStandaloneHtml } from "@/lib/reports/generate";
import { CATEGORY_MAP, OWASP_MOBILE_TOP_10_NAMES } from "@/lib/reports/mappings";

export const Route = createFileRoute("/assessments/$id/report")({
  head: () => ({
    meta: [
      { title: "Assessment report · CyberMobilePenTest" },
      { name: "robots", content: "noindex" },
    ],
  }),
  notFoundComponent: () => (
    <div className="mx-auto max-w-lg px-6 py-16 text-center">
      <h2 className="text-xl font-semibold">Report not available</h2>
      <Link
        to="/assessments"
        className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
      >
        Back to assessments
      </Link>
    </div>
  ),
  component: ReportPage,
});

const SEV_COLOR: Record<Severity, string> = {
  CRITICAL: "#f87171",
  HIGH: "#fb923c",
  MEDIUM: "#facc15",
  LOW: "#38bdf8",
  INFO: "#94a3b8",
};

function ReportPage() {
  const { id } = Route.useParams();
  const assessment = useAssessment(id);
  if (!assessment) throw notFound();

  const risk = computeRiskScore(assessment.findings);
  const bundle = buildReport(assessment);
  const sevCounts = SEVERITIES.reduce<Record<Severity, number>>(
    (acc, s) => {
      acc[s] = assessment.findings.filter((f) => f.severity === s).length;
      return acc;
    },
    { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  );
  const sorted = [...assessment.findings].sort(
    (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
  );

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .report-page { background: white !important; color: #0f172a !important; }
          .report-page * { color: inherit; border-color: #cbd5e1 !important; }
          .report-page section { break-inside: avoid; }
        }
      `}</style>

      <div className="no-print border-b border-border bg-muted/40 px-6 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link
            to="/assessments/$id"
            params={{ id }}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← Back to assessment
          </Link>
          <div className="flex gap-2">
            <button
              onClick={() =>
                downloadBlob(
                  `${assessment.name}-findings.csv`,
                  "text/csv",
                  findingsToCsvDetailed(assessment),
                )
              }
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
            >
              Download CSV
            </button>
            <button
              onClick={() =>
                downloadBlob(
                  `${assessment.name}-report.html`,
                  "text/html",
                  toStandaloneHtml(bundle),
                )
              }
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
            >
              Download HTML
            </button>
            <button
              onClick={() => window.print()}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
            >
              Print / Save as PDF
            </button>
          </div>
        </div>
      </div>


      <article className="report-page mx-auto max-w-5xl space-y-10 px-8 py-10 text-foreground">
        {/* Cover */}
        <header className="border-b border-border pb-8">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            Mobile Security Assessment Report
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{assessment.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {assessment.platform} · {assessment.target}
            {assessment.packageId ? ` · ${assessment.packageId}` : ""}
            {assessment.version ? ` · v${assessment.version}` : ""}
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-2 text-sm md:grid-cols-4">
            <ReportField label="Status" value={assessment.status} />
            <ReportField label="Tester" value={assessment.tester || "—"} />
            <ReportField label="Requested by" value={assessment.requestedBy || "—"} />
            <ReportField label="Report generated" value={new Date().toLocaleString()} />
            <ReportField label="Start date" value={assessment.startDate || "—"} />
            <ReportField label="Due date" value={assessment.dueDate || "—"} />
            <ReportField
              label="Created"
              value={new Date(assessment.createdAt).toLocaleDateString()}
            />
            <ReportField
              label="Last update"
              value={new Date(assessment.updatedAt).toLocaleDateString()}
            />
          </dl>
        </header>

        {/* Executive summary */}
        <section>
          <h2 className="text-xl font-semibold">Executive Summary</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-[200px_1fr]">
            <div className="rounded-lg border border-border p-4 text-center">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Risk score</p>
              <p className="mt-2 text-5xl font-bold text-primary">{risk.score}</p>
              <p className="text-sm text-muted-foreground">{risk.band}</p>
            </div>
            <div>
              <p className="text-sm">
                This assessment identified <strong>{assessment.findings.length}</strong> security
                finding
                {assessment.findings.length === 1 ? "" : "s"} across the {assessment.platform}{" "}
                application at <strong>{assessment.target}</strong>. The composite risk score of{" "}
                {risk.score} places this application in the <strong>{risk.band}</strong> risk band.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {SEVERITIES.map((s) => (
                  <div key={s} className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: SEV_COLOR[s] }}
                    />
                    <span className="text-xs">
                      <strong>{sevCounts[s]}</strong>{" "}
                      <span className="text-muted-foreground">{s}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Scope */}
        {assessment.scope && (
          <section>
            <h2 className="text-xl font-semibold">Scope & Rules of Engagement</h2>
            <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-border bg-muted/20 p-4 font-mono text-xs">
              {assessment.scope}
            </pre>
          </section>
        )}

        {/* Findings */}
        <section>
          <h2 className="text-xl font-semibold">Findings ({sorted.length})</h2>
          {sorted.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No findings recorded.</p>
          ) : (
            <ol className="mt-4 space-y-5">
              {sorted.map((f, i) => (
                <li key={f.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-xs text-muted-foreground">#{i + 1}</span>
                    <span
                      className="rounded px-2 py-0.5 text-xs font-semibold"
                      style={{
                        background: `${SEV_COLOR[f.severity]}22`,
                        color: SEV_COLOR[f.severity],
                      }}
                    >
                      {f.severity}
                    </span>
                    <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs text-primary">
                      {f.category}
                    </span>
                    <h3 className="text-base font-semibold">{f.title}</h3>
                  </div>
                  {f.location && (
                    <p className="mt-2 font-mono text-xs text-muted-foreground">
                      Location: {f.location}
                    </p>
                  )}
                  {f.description && (
                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Description
                      </p>
                      <p className="mt-1 text-sm">{f.description}</p>
                    </div>
                  )}
                  {f.remediation && (
                    <div className="mt-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Remediation
                      </p>
                      <p className="mt-1 text-sm">{f.remediation}</p>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Evidence */}
        {assessment.evidence.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold">Evidence ({assessment.evidence.length})</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {assessment.evidence.map((e) => (
                <li key={e.id} className="rounded border border-border p-3">
                  <p className="font-medium">{e.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.mimeType} · {(e.size / 1024).toFixed(1)} KB · attached{" "}
                    {new Date(e.addedAt).toLocaleString()}
                  </p>
                  {e.note && <p className="mt-1 text-xs">{e.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Timeline */}
        {assessment.timeline.length > 0 && (
          <section>
            <h2 className="text-xl font-semibold">Timeline</h2>
            <ul className="mt-3 space-y-1 text-sm">
              {[...assessment.timeline].reverse().map((t) => (
                <li key={t.id}>
                  <span className="font-mono text-xs text-muted-foreground">
                    {new Date(t.at).toLocaleString()} ·
                  </span>{" "}
                  <span className="text-muted-foreground">{t.actor}:</span> {t.message}
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="border-t border-border pt-4 text-center text-xs text-muted-foreground">
          Generated by CyberMobilePenTest · Aligned with OWASP MASVS · Confidential
        </footer>
      </article>
    </>
  );
}

function ReportField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}
