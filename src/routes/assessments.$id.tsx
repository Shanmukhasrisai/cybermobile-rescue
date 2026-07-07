import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  computeRiskScore,
  readFileAsDataUrl,
  useAssessment,
  useAssessments,
} from "@/lib/assessments/store";
import {
  PLATFORMS,
  SEVERITIES,
  STATUSES,
  type AssessmentStatus,
  type Finding,
  type Platform,
  type Severity,
} from "@/lib/assessments/types";
import { downloadBlob, findingsToCsv } from "@/lib/assessments/export";
import { CommentsPanel } from "@/components/collab/comments-panel";
import { ReviewPanel } from "@/components/collab/review-panel";
import { ActivityFeed } from "@/components/collab/activity-feed";

export const Route = createFileRoute("/assessments/$id")({
  head: () => ({
    meta: [
      { title: "Assessment detail · CyberMobilePenTest" },
      { name: "robots", content: "noindex" },
    ],
  }),
  notFoundComponent: () => (
    <div className="mx-auto max-w-lg px-6 py-16 text-center">
      <h2 className="text-xl font-semibold">Assessment not found</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        It may have been deleted, or the link is incorrect.
      </p>
      <Link
        to="/assessments"
        className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Back to assessments
      </Link>
    </div>
  ),
  component: AssessmentDetail,
});

type Tab = "overview" | "findings" | "evidence" | "timeline" | "notes" | "comments" | "review" | "activity";

const SEV_STYLES: Record<Severity, string> = {
  CRITICAL: "bg-red-500/15 text-red-300 border-red-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  INFO: "bg-slate-500/15 text-slate-300 border-slate-500/40",
};

const STATUS_STYLES: Record<AssessmentStatus, string> = {
  Draft: "bg-slate-500/15 text-slate-300 border-slate-500/40",
  Active: "bg-primary/15 text-primary border-primary/40",
  Review: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  Completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
};

const MAX_EVIDENCE_BYTES = 3 * 1024 * 1024;

function AssessmentDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const assessment = useAssessment(id);
  const {
    updateAssessment,
    setStatus,
    reassign,
    deleteAssessment,
    addFinding,
    updateFinding,
    deleteFinding,
    addEvidence,
    deleteEvidence,
    addNote,
    deleteNote,
  } = useAssessments();

  const [tab, setTab] = useState<Tab>("overview");

  if (!assessment) throw notFound();

  const risk = computeRiskScore(assessment.findings);
  const sevCounts = SEVERITIES.reduce<Record<Severity, number>>(
    (acc, s) => {
      acc[s] = assessment.findings.filter((f) => f.severity === s).length;
      return acc;
    },
    { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  );

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-border pb-6 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <Link to="/assessments" className="text-xs text-muted-foreground hover:text-foreground">
            ← All assessments
          </Link>
          <h2 className="text-2xl font-semibold tracking-tight">{assessment.name}</h2>
          <p className="text-sm text-muted-foreground">
            {assessment.platform} · {assessment.target}
            {assessment.packageId ? ` · ${assessment.packageId}` : ""}
            {assessment.version ? ` · v${assessment.version}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={assessment.status}
            onChange={(e) => setStatus(assessment.id, e.target.value as AssessmentStatus)}
            className={`rounded-md border px-3 py-1.5 text-sm font-semibold ${STATUS_STYLES[assessment.status]}`}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s} className="bg-background text-foreground">
                {s}
              </option>
            ))}
          </select>
          <Link
            to="/assessments/$id/report"
            params={{ id: assessment.id }}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            View report
          </Link>
          <button
            onClick={() =>
              downloadBlob(`${assessment.name}-findings.csv`, "text/csv", findingsToCsv(assessment))
            }
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            Export CSV
          </button>
          <button
            onClick={() => {
              if (confirm(`Delete "${assessment.name}"? This cannot be undone.`)) {
                deleteAssessment(assessment.id);
                navigate({ to: "/assessments" });
              }
            }}
            className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-1.5 text-sm text-destructive hover:bg-destructive/20"
          >
            Delete
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Risk score" value={String(risk.score)} sub={risk.band} tone="text-primary" />
        {SEVERITIES.map((s) => (
          <Stat key={s} label={s} value={String(sevCounts[s])} sub="findings" tone="" />
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border">
        {(
          [
            "overview",
            "findings",
            "evidence",
            "timeline",
            "notes",
            "comments",
            "review",
            "activity",
          ] as Tab[]
        ).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`border-b-2 px-4 py-2 text-sm capitalize transition ${
              tab === t
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t}
            {t === "findings" && ` (${assessment.findings.length})`}
            {t === "evidence" && ` (${assessment.evidence.length})`}
            {t === "notes" && ` (${assessment.notes.length})`}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <OverviewTab
          assessment={assessment}
          onUpdate={(patch) => updateAssessment(assessment.id, patch)}
          onReassign={(tester) => reassign(assessment.id, tester)}
        />
      )}
      {tab === "findings" && (
        <FindingsTab
          assessmentId={assessment.id}
          findings={assessment.findings}
          onAdd={(f) => addFinding(assessment.id, f)}
          onUpdate={(fid, patch) => updateFinding(assessment.id, fid, patch)}
          onDelete={(fid) => deleteFinding(assessment.id, fid)}
        />
      )}
      {tab === "evidence" && (
        <EvidenceTab
          items={assessment.evidence}
          onAdd={async (file, note) => {
            if (file.size > MAX_EVIDENCE_BYTES) {
              alert(
                `File exceeds ${Math.round(MAX_EVIDENCE_BYTES / 1024 / 1024)}MB limit for browser storage.`,
              );
              return;
            }
            const dataUrl = await readFileAsDataUrl(file);
            addEvidence(assessment.id, {
              name: file.name,
              mimeType: file.type || "application/octet-stream",
              size: file.size,
              dataUrl,
              note,
            });
          }}
          onDelete={(eid) => deleteEvidence(assessment.id, eid)}
        />
      )}
      {tab === "timeline" && <TimelineTab timeline={assessment.timeline} />}
      {tab === "notes" && (
        <NotesTab
          notes={assessment.notes}
          defaultAuthor={assessment.tester}
          onAdd={(author, body) => addNote(assessment.id, author, body)}
          onDelete={(nid) => deleteNote(assessment.id, nid)}
        />
      )}
      {tab === "comments" && (
        <CommentsPanel
          assessmentId={assessment.id}
          entityType="assessment"
          entityId={assessment.id}
          title="Assessment discussion"
        />
      )}
      {tab === "review" && <ReviewPanel assessmentId={assessment.id} />}
      {tab === "activity" && (
        <div className="rounded-xl border border-border bg-card p-4">
          <ActivityFeed assessmentId={assessment.id} />
        </div>
      )}
    </main>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/* ---------------- Overview ---------------- */

function OverviewTab({
  assessment,
  onUpdate,
  onReassign,
}: {
  assessment: ReturnType<typeof useAssessment> & object;
  onUpdate: (patch: Partial<NonNullable<ReturnType<typeof useAssessment>>>) => void;
  onReassign: (tester: string) => void;
}) {
  const [tester, setTester] = useState(assessment.tester);
  const [dirty, setDirty] = useState({ scope: assessment.scope ?? "" });

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card title="Scope & rules of engagement">
          <textarea
            rows={8}
            value={dirty.scope}
            onChange={(e) => setDirty({ scope: e.target.value })}
            onBlur={() => onUpdate({ scope: dirty.scope })}
            className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs leading-relaxed"
            placeholder="Define what's in scope, testing windows, prohibited actions…"
          />
        </Card>

        <Card title="Metadata">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <MetaField label="Platform" value={assessment.platform}>
              <select
                value={assessment.platform}
                onChange={(e) => onUpdate({ platform: e.target.value as Platform })}
                className="rounded border border-input bg-background px-2 py-1 text-sm"
              >
                {PLATFORMS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </MetaField>
            <MetaField label="Package / bundle">
              <input
                defaultValue={assessment.packageId ?? ""}
                onBlur={(e) => onUpdate({ packageId: e.target.value })}
                className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </MetaField>
            <MetaField label="Version">
              <input
                defaultValue={assessment.version ?? ""}
                onBlur={(e) => onUpdate({ version: e.target.value })}
                className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </MetaField>
            <MetaField label="Requested by">
              <input
                defaultValue={assessment.requestedBy ?? ""}
                onBlur={(e) => onUpdate({ requestedBy: e.target.value })}
                className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </MetaField>
            <MetaField label="Start date">
              <input
                type="date"
                defaultValue={assessment.startDate ?? ""}
                onBlur={(e) => onUpdate({ startDate: e.target.value })}
                className="rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </MetaField>
            <MetaField label="Due date">
              <input
                type="date"
                defaultValue={assessment.dueDate ?? ""}
                onBlur={(e) => onUpdate({ dueDate: e.target.value })}
                className="rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </MetaField>
          </dl>
        </Card>
      </div>

      <div className="space-y-4">
        <Card title="Assigned tester">
          <div className="flex gap-2">
            <input
              value={tester}
              onChange={(e) => setTester(e.target.value)}
              className="flex-1 rounded border border-input bg-background px-2 py-1.5 text-sm"
            />
            <button
              disabled={tester.trim() === assessment.tester}
              onClick={() => onReassign(tester.trim())}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Reassign
            </button>
          </div>
        </Card>
        <Card title="Activity">
          <p className="text-xs text-muted-foreground">
            Created {new Date(assessment.createdAt).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            Updated {new Date(assessment.updatedAt).toLocaleString()}
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            {assessment.timeline.length} timeline events
          </p>
        </Card>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <h3 className="border-b border-border px-5 py-3 text-sm font-semibold">{title}</h3>
      <div className="p-5">{children}</div>
    </section>
  );
}

function MetaField({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1">{children ?? value ?? "—"}</dd>
    </div>
  );
}

/* ---------------- Findings ---------------- */

const CATEGORIES = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10", "Other"];

function FindingsTab({
  assessmentId,
  findings,
  onAdd,
  onUpdate,
  onDelete,
}: {
  assessmentId: string;
  findings: Finding[];
  onAdd: (f: Omit<Finding, "id" | "createdAt">) => void;
  onUpdate: (id: string, patch: Partial<Finding>) => void;
  onDelete: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={() => {
            setAdding(true);
            setEditingId(null);
          }}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
        >
          + Add finding
        </button>
      </div>

      {adding && (
        <FindingForm
          onCancel={() => setAdding(false)}
          onSubmit={(f) => {
            onAdd(f);
            setAdding(false);
          }}
        />
      )}

      {findings.length === 0 && !adding ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No findings recorded yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {findings.map((f) => (
            <li key={f.id} className="rounded-lg border border-border bg-card p-4">
              {editingId === f.id ? (
                <FindingForm
                  initial={f}
                  onCancel={() => setEditingId(null)}
                  onSubmit={(patch) => {
                    onUpdate(f.id, patch);
                    setEditingId(null);
                  }}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${SEV_STYLES[f.severity]}`}
                    >
                      {f.severity}
                    </span>
                    <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-xs text-primary">
                      {f.category}
                    </span>
                    <h4 className="text-sm font-semibold">{f.title}</h4>
                    <div className="ml-auto flex gap-2">
                      <button
                        onClick={() =>
                          setCommentsOpen((s) => ({ ...s, [f.id]: !s[f.id] }))
                        }
                        className="text-xs text-muted-foreground hover:text-foreground"
                      >
                        💬 {commentsOpen[f.id] ? "Hide" : "Comments"}
                      </button>
                      <button
                        onClick={() => setEditingId(f.id)}
                        className="text-xs text-muted-foreground hover:text-foreground"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => confirm("Delete this finding?") && onDelete(f.id)}
                        className="text-xs text-destructive hover:opacity-80"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {f.location && (
                    <p className="mt-2 font-mono text-xs text-muted-foreground">{f.location}</p>
                  )}
                  {f.description && <p className="mt-2 text-sm">{f.description}</p>}
                  {f.remediation && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground/80">Remediation:</span>{" "}
                      {f.remediation}
                    </p>
                  )}
                  {commentsOpen[f.id] && (
                    <div className="mt-3 border-t border-border pt-3">
                      <CommentsPanel
                        assessmentId={assessmentId}
                        entityType="finding"
                        entityId={f.id}
                        compact
                      />
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FindingForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Finding;
  onSubmit: (f: Omit<Finding, "id" | "createdAt">) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<Omit<Finding, "id" | "createdAt">>({
    title: initial?.title ?? "",
    severity: initial?.severity ?? "MEDIUM",
    category: initial?.category ?? "M9",
    description: initial?.description ?? "",
    remediation: initial?.remediation ?? "",
    location: initial?.location ?? "",
  });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-[1fr_140px_120px]">
        <input
          value={f.title}
          onChange={(e) => setF({ ...f, title: e.target.value })}
          placeholder="Finding title *"
          className="rounded border border-input bg-background px-3 py-2 text-sm"
        />
        <select
          value={f.severity}
          onChange={(e) => setF({ ...f, severity: e.target.value as Severity })}
          className="rounded border border-input bg-background px-3 py-2 text-sm"
        >
          {SEVERITIES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          value={f.category}
          onChange={(e) => setF({ ...f, category: e.target.value })}
          className="rounded border border-input bg-background px-3 py-2 text-sm"
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <input
        value={f.location}
        onChange={(e) => setF({ ...f, location: e.target.value })}
        placeholder="Location (e.g. AndroidManifest.xml:14)"
        className="w-full rounded border border-input bg-background px-3 py-2 font-mono text-xs"
      />
      <textarea
        rows={3}
        value={f.description}
        onChange={(e) => setF({ ...f, description: e.target.value })}
        placeholder="Description of the issue"
        className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
      />
      <textarea
        rows={2}
        value={f.remediation}
        onChange={(e) => setF({ ...f, remediation: e.target.value })}
        placeholder="Remediation guidance"
        className="w-full rounded border border-input bg-background px-3 py-2 text-sm"
      />
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent"
        >
          Cancel
        </button>
        <button
          disabled={!f.title.trim()}
          onClick={() => onSubmit(f)}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {initial ? "Save" : "Add finding"}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Evidence ---------------- */

function EvidenceTab({
  items,
  onAdd,
  onDelete,
}: {
  items: {
    id: string;
    name: string;
    mimeType: string;
    size: number;
    addedAt: string;
    dataUrl: string;
    note?: string;
  }[];
  onAdd: (file: File, note?: string) => void | Promise<void>;
  onDelete: (id: string) => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed border-border bg-card p-6">
        <label className="block text-sm font-medium">
          Attach evidence (screenshot, log, HAR — up to 3 MB)
        </label>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional note"
          className="mt-3 w-full rounded border border-input bg-background px-3 py-2 text-sm"
        />
        <input
          type="file"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              await onAdd(file, note.trim() || undefined);
              setNote("");
              e.target.value = "";
            } finally {
              setBusy(false);
            }
          }}
          className="mt-3 block w-full text-sm text-muted-foreground file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground"
        />
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No evidence attached.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {items.map((e) => (
            <li key={e.id} className="overflow-hidden rounded-lg border border-border bg-card">
              {e.mimeType.startsWith("image/") ? (
                <img src={e.dataUrl} alt={e.name} className="h-40 w-full object-cover" />
              ) : (
                <div className="grid h-40 place-items-center bg-muted/40 text-xs text-muted-foreground">
                  {e.mimeType || "file"}
                </div>
              )}
              <div className="space-y-1 p-3">
                <a
                  href={e.dataUrl}
                  download={e.name}
                  className="block truncate text-sm font-medium hover:text-primary"
                >
                  {e.name}
                </a>
                <p className="text-xs text-muted-foreground">
                  {(e.size / 1024).toFixed(1)} KB · {new Date(e.addedAt).toLocaleString()}
                </p>
                {e.note && <p className="text-xs">{e.note}</p>}
                <button
                  onClick={() => confirm("Remove this evidence?") && onDelete(e.id)}
                  className="text-xs text-destructive hover:opacity-80"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Timeline ---------------- */

function TimelineTab({
  timeline,
}: {
  timeline: { id: string; at: string; actor: string; message: string }[];
}) {
  if (timeline.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        No activity yet.
      </p>
    );
  }
  return (
    <ol className="relative space-y-4 border-l border-border pl-6">
      {timeline.map((t) => (
        <li key={t.id} className="relative">
          <span className="absolute -left-[27px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
          <p className="text-sm">{t.message}</p>
          <p className="text-xs text-muted-foreground">
            {t.actor} · {new Date(t.at).toLocaleString()}
          </p>
        </li>
      ))}
    </ol>
  );
}

/* ---------------- Notes ---------------- */

function NotesTab({
  notes,
  defaultAuthor,
  onAdd,
  onDelete,
}: {
  notes: { id: string; at: string; author: string; body: string }[];
  defaultAuthor: string;
  onAdd: (author: string, body: string) => void;
  onDelete: (id: string) => void;
}) {
  const [author, setAuthor] = useState(defaultAuthor);
  const [body, setBody] = useState("");

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="grid gap-3 md:grid-cols-[200px_1fr]">
          <input
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Author"
            className="rounded border border-input bg-background px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Add a working note…"
            className="rounded border border-input bg-background px-3 py-2 text-sm"
          />
        </div>
        <div className="mt-3 flex justify-end">
          <button
            disabled={!body.trim() || !author.trim()}
            onClick={() => {
              onAdd(author.trim(), body.trim());
              setBody("");
            }}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            Add note
          </button>
        </div>
      </div>
      {notes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No notes yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {n.author} · {new Date(n.at).toLocaleString()}
                </p>
                <button
                  onClick={() => confirm("Delete this note?") && onDelete(n.id)}
                  className="text-xs text-destructive hover:opacity-80"
                >
                  Delete
                </button>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
