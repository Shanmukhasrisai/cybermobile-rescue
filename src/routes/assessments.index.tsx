import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAssessments, computeRiskScore, type NewAssessmentInput } from "@/lib/assessments/store";
import { PLATFORMS, STATUSES, type AssessmentStatus, type Platform } from "@/lib/assessments/types";

export const Route = createFileRoute("/assessments/")({
  head: () => ({
    meta: [
      { title: "Assessments · CyberMobilePenTest" },
      { name: "description", content: "Plan, run, and report mobile app security assessments." },
    ],
  }),
  component: AssessmentsIndex,
});

const STATUS_STYLES: Record<AssessmentStatus, string> = {
  Draft: "bg-slate-500/15 text-slate-300 border-slate-500/40",
  Active: "bg-primary/15 text-primary border-primary/40",
  Review: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  Completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
};

function AssessmentsIndex() {
  const { assessments, createAssessment } = useAssessments();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"All" | AssessmentStatus>("All");
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return assessments.filter((a) => {
      if (statusFilter !== "All" && a.status !== statusFilter) return false;
      if (!needle) return true;
      return (
        a.name.toLowerCase().includes(needle) ||
        a.target.toLowerCase().includes(needle) ||
        a.tester.toLowerCase().includes(needle) ||
        (a.packageId ?? "").toLowerCase().includes(needle)
      );
    });
  }, [assessments, statusFilter, q]);

  const counts = useMemo(() => {
    const c: Record<AssessmentStatus | "All", number> = {
      All: assessments.length,
      Draft: 0,
      Active: 0,
      Review: 0,
      Completed: 0,
    };
    for (const a of assessments) c[a.status] += 1;
    return c;
  }, [assessments]);

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Assessments</h2>
          <p className="text-sm text-muted-foreground">
            {counts.All} total · {counts.Active} active · {counts.Review} in review ·{" "}
            {counts.Completed} completed
          </p>
        </div>
        <button
          onClick={() => setWizardOpen(true)}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow"
        >
          + New Assessment
        </button>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex rounded-md border border-input bg-background p-1 text-sm">
          {(["All", ...STATUSES] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded px-3 py-1.5 transition ${
                statusFilter === s
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {s} <span className="ml-1 text-xs opacity-70">{counts[s]}</span>
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, target, tester, package…"
          className="w-full flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm md:max-w-sm"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center">
          <p className="text-sm text-muted-foreground">
            {assessments.length === 0
              ? "No assessments yet."
              : "No assessments match your filters."}
          </p>
          {assessments.length === 0 && (
            <button
              onClick={() => setWizardOpen(true)}
              className="mt-4 rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
            >
              Create your first assessment
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-3">Assessment</th>
                <th className="px-5 py-3">Platform</th>
                <th className="px-5 py-3">Tester</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Risk</th>
                <th className="px-5 py-3">Findings</th>
                <th className="px-5 py-3">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => {
                const risk = computeRiskScore(a.findings);
                return (
                  <tr
                    key={a.id}
                    className="border-b border-border/60 last:border-0 hover:bg-muted/30"
                  >
                    <td className="px-5 py-3">
                      <Link
                        to="/assessments/$id"
                        params={{ id: a.id }}
                        className="font-medium hover:text-primary"
                      >
                        {a.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {a.target}
                        {a.packageId ? ` · ${a.packageId}` : ""}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">{a.platform}</td>
                    <td className="px-5 py-3">
                      {a.tester || <span className="text-muted-foreground">Unassigned</span>}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[a.status]}`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-mono text-sm">{risk.score}</span>
                      <span className="ml-1.5 text-xs text-muted-foreground">{risk.band}</span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs">{a.findings.length}</td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">
                      {new Date(a.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {wizardOpen && (
        <NewAssessmentWizard
          onClose={() => setWizardOpen(false)}
          onSubmit={(input) => {
            createAssessment(input);
            setWizardOpen(false);
          }}
        />
      )}
    </main>
  );
}

function NewAssessmentWizard({
  onSubmit,
  onClose,
}: {
  onSubmit: (i: NewAssessmentInput) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<NewAssessmentInput>({
    name: "",
    target: "",
    platform: "Android" as Platform,
    packageId: "",
    version: "",
    scope: "",
    tester: "",
    requestedBy: "",
    startDate: "",
    dueDate: "",
  });

  function update<K extends keyof NewAssessmentInput>(key: K, value: NewAssessmentInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const canAdvance =
    (step === 1 && form.name.trim() && form.target.trim()) ||
    (step === 2 && form.tester.trim()) ||
    step === 3;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h3 className="text-base font-semibold">New Assessment</h3>
            <p className="text-xs text-muted-foreground">Step {step} of 3</p>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 px-6 py-6">
          {step === 1 && (
            <>
              <Field label="Assessment name" required>
                <input
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                  placeholder="Acme Banking iOS – Q1 audit"
                  className="input"
                />
              </Field>
              <Field label="Target" required>
                <input
                  value={form.target}
                  onChange={(e) => update("target", e.target.value)}
                  placeholder="app.acme.com  or  192.168.1.10"
                  className="input"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Platform">
                  <select
                    value={form.platform}
                    onChange={(e) => update("platform", e.target.value as Platform)}
                    className="input"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="App version">
                  <input
                    value={form.version}
                    onChange={(e) => update("version", e.target.value)}
                    placeholder="2.14.0"
                    className="input"
                  />
                </Field>
              </div>
              <Field label="Package / bundle ID">
                <input
                  value={form.packageId}
                  onChange={(e) => update("packageId", e.target.value)}
                  placeholder="com.acme.banking"
                  className="input"
                />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <Field label="Assigned tester" required>
                <input
                  value={form.tester}
                  onChange={(e) => update("tester", e.target.value)}
                  placeholder="Alex Rivera"
                  className="input"
                />
              </Field>
              <Field label="Requested by">
                <input
                  value={form.requestedBy}
                  onChange={(e) => update("requestedBy", e.target.value)}
                  placeholder="Product security team"
                  className="input"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start date">
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => update("startDate", e.target.value)}
                    className="input"
                  />
                </Field>
                <Field label="Due date">
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => update("dueDate", e.target.value)}
                    className="input"
                  />
                </Field>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <Field label="Scope & rules of engagement">
                <textarea
                  rows={6}
                  value={form.scope}
                  onChange={(e) => update("scope", e.target.value)}
                  placeholder="In-scope: mobile app + REST API. Out of scope: third-party SDKs. No DoS testing. Business hours only."
                  className="input font-mono text-xs leading-relaxed"
                />
              </Field>
              <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <p>
                  <span className="font-semibold text-foreground">Summary:</span>
                </p>
                <p>
                  {form.name || "(name)"} · {form.platform} · {form.target || "(target)"}
                </p>
                <p>
                  Tester: {form.tester || "(unassigned)"}
                  {form.dueDate ? ` · due ${form.dueDate}` : ""}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-6 py-4">
          <button
            onClick={() => (step === 1 ? onClose() : setStep(step - 1))}
            className="rounded-md border border-border bg-background px-4 py-2 text-sm hover:bg-accent"
          >
            {step === 1 ? "Cancel" : "Back"}
          </button>
          {step < 3 ? (
            <button
              disabled={!canAdvance}
              onClick={() => setStep(step + 1)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              Next
            </button>
          ) : (
            <button
              onClick={() => onSubmit(form)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Create Assessment
            </button>
          )}
        </div>
      </div>

      <style>{`.input { width:100%; border-radius:0.375rem; border:1px solid var(--input); background:var(--background); padding:0.5rem 0.75rem; font-size:0.875rem; color:var(--foreground); outline:none; }
        .input:focus { box-shadow:0 0 0 2px color-mix(in oklch, var(--primary) 40%, transparent); }`}</style>
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium">
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </span>
      {children}
    </label>
  );
}
