import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useProject, useProjects } from "@/lib/projects/store";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/projects/types";
import { useAssessments, readFileAsDataUrl, computeRiskScore } from "@/lib/assessments/store";
import { PLATFORMS, type Platform } from "@/lib/assessments/types";

export const Route = createFileRoute("/projects/$id")({
  head: () => ({
    meta: [{ title: "Project · CyberMobilePenTest" }, { name: "robots", content: "noindex" }],
  }),
  notFoundComponent: () => (
    <div className="mx-auto max-w-lg px-6 py-16 text-center">
      <h2 className="text-xl font-semibold">Project not found</h2>
      <Link
        to="/projects"
        className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
      >
        Back to projects
      </Link>
    </div>
  ),
  component: ProjectDetail,
});

const STATUS_STYLES: Record<ProjectStatus, string> = {
  Planning: "bg-slate-500/15 text-slate-300 border-slate-500/40",
  Active: "bg-primary/15 text-primary border-primary/40",
  "On Hold": "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  Completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  Archived: "bg-zinc-500/15 text-zinc-300 border-zinc-500/40",
};

function ProjectDetail() {
  const { id } = Route.useParams();
  const project = useProject(id);
  const {
    clients,
    organizations,
    setProjectStatus,
    addContact,
    removeContact,
    addEngagement,
    removeEngagement,
    addDocument,
    removeDocument,
    linkAssessment,
    unlinkAssessment,
  } = useProjects();
  const { assessments, createAssessment } = useAssessments();

  if (!project) throw notFound();

  const client = clients.find((c) => c.id === project.clientId);
  const org = organizations.find((o) => o.id === project.organizationId);
  const linkedAssessments = assessments.filter((a) => project.assessmentIds.includes(a.id));
  const availableAssessments = assessments.filter((a) => !project.assessmentIds.includes(a.id));

  const combinedFindings = useMemo(
    () => linkedAssessments.flatMap((a) => a.findings),
    [linkedAssessments],
  );
  const risk = computeRiskScore(combinedFindings);

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
      <div>
        <Link to="/projects" className="text-sm text-muted-foreground hover:text-foreground">
          ← All projects
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-semibold tracking-tight">{project.name}</h2>
              <span
                className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLES[project.status]}`}
              >
                {project.status}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {org?.name ?? "—"} · {client?.name ?? "—"} {project.code ? ` · ${project.code}` : ""}
            </p>
            {project.description && <p className="mt-2 max-w-2xl text-sm">{project.description}</p>}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">Status</label>
            <select
              value={project.status}
              onChange={(e) => setProjectStatus(project.id, e.target.value as ProjectStatus)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard label="Risk score" value={String(risk.score)} sub={risk.band} />
        <StatCard label="Assessments" value={String(linkedAssessments.length)} />
        <StatCard label="Findings" value={String(combinedFindings.length)} />
        <StatCard
          label="Team"
          value={String((project.team.length || 0) + (project.leadTester ? 1 : 0))}
          sub={project.leadTester ? `Lead: ${project.leadTester}` : undefined}
        />
      </div>

      <section className="grid gap-8 lg:grid-cols-2">
        <Panel title="Client contacts">
          {client ? (
            <ContactsBlock
              contacts={client.contacts}
              onAdd={(c) => addContact(client.id, c)}
              onRemove={(cid) => removeContact(client.id, cid)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No client linked.</p>
          )}
        </Panel>

        <Panel title="Team">
          <div className="text-sm">
            <p>
              <span className="text-muted-foreground">Lead:</span> {project.leadTester ?? "—"}
            </p>
            <p className="mt-1">
              <span className="text-muted-foreground">Members:</span>{" "}
              {project.team.length ? project.team.join(", ") : "—"}
            </p>
            <p className="mt-3 text-xs text-muted-foreground">
              Scheduled: {project.scheduledStart ?? "—"} → {project.scheduledEnd ?? "—"}
            </p>
          </div>
        </Panel>

        <Panel title="Engagements & scheduling">
          <EngagementsBlock
            engagements={project.engagements}
            onAdd={(e) => addEngagement(project.id, e)}
            onRemove={(eid) => removeEngagement(project.id, eid)}
          />
        </Panel>

        <Panel title="Documents">
          <DocumentsBlock
            documents={project.documents}
            onAdd={(d) => addDocument(project.id, d)}
            onRemove={(did) => removeDocument(project.id, did)}
          />
        </Panel>
      </section>

      <Panel title={`Assessments (${linkedAssessments.length})`}>
        <AssessmentsBlock
          project={project}
          available={availableAssessments}
          linked={linkedAssessments}
          onLink={(aid) => linkAssessment(project.id, aid)}
          onUnlink={(aid) => unlinkAssessment(project.id, aid)}
          onCreate={(name, target, platform) => {
            const aid = createAssessment({
              name,
              target,
              platform,
              tester: project.leadTester ?? "",
            });
            linkAssessment(project.id, aid);
          }}
        />
      </Panel>

      <Panel title="Timeline">
        {project.timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {project.timeline.map((t) => (
              <li key={t.id} className="flex gap-3">
                <span className="w-40 font-mono text-xs text-muted-foreground">
                  {new Date(t.at).toLocaleString()}
                </span>
                <span>
                  <span className="text-muted-foreground">{t.actor}:</span> {t.message}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card/40 p-5">
      <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function ContactsBlock({
  contacts,
  onAdd,
  onRemove,
}: {
  contacts: { id: string; name: string; email?: string; role?: string; phone?: string }[];
  onAdd: (c: { name: string; email?: string; role?: string; phone?: string }) => void;
  onRemove: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  return (
    <div>
      <ul className="space-y-1 text-sm">
        {contacts.length === 0 && <li className="text-muted-foreground">No contacts yet.</li>}
        {contacts.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between rounded border border-border/60 px-3 py-2"
          >
            <span>
              <strong>{c.name}</strong>
              {c.role ? ` · ${c.role}` : ""}
              {c.email ? ` · ${c.email}` : ""}
            </span>
            <button
              onClick={() => onRemove(c.id)}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onAdd({ name, email: email || undefined, role: role || undefined });
          setName("");
          setEmail("");
          setRole("");
        }}
        className="mt-3 grid gap-2 md:grid-cols-4"
      >
        <input
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm md:col-span-1"
        />
        <input
          placeholder="Role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm md:col-span-1"
        />
        <input
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm md:col-span-1"
        />
        <button className="rounded-md bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
          Add contact
        </button>
      </form>
    </div>
  );
}

function EngagementsBlock({
  engagements,
  onAdd,
  onRemove,
}: {
  engagements: {
    id: string;
    title: string;
    startDate?: string;
    endDate?: string;
    scope?: string;
    status: ProjectStatus;
  }[];
  onAdd: (e: { title: string; startDate?: string; endDate?: string; scope?: string }) => void;
  onRemove: (id: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  return (
    <div>
      <ul className="space-y-2 text-sm">
        {engagements.length === 0 && (
          <li className="text-muted-foreground">No engagements scheduled.</li>
        )}
        {engagements.map((e) => (
          <li
            key={e.id}
            className="flex items-center justify-between rounded border border-border/60 px-3 py-2"
          >
            <span>
              <strong>{e.title}</strong>
              <span className="ml-2 text-xs text-muted-foreground">
                {e.startDate ?? "?"} → {e.endDate ?? "?"} · {e.status}
              </span>
            </span>
            <button
              onClick={() => onRemove(e.id)}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!title.trim()) return;
          onAdd({ title, startDate: startDate || undefined, endDate: endDate || undefined });
          setTitle("");
          setStartDate("");
          setEndDate("");
        }}
        className="mt-3 grid gap-2 md:grid-cols-4"
      >
        <input
          placeholder="Engagement title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm md:col-span-2"
        />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="rounded-md border border-input bg-background px-2 py-1 text-sm"
        />
        <button className="rounded-md bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground md:col-span-4">
          Schedule engagement
        </button>
      </form>
    </div>
  );
}

function DocumentsBlock({
  documents,
  onAdd,
  onRemove,
}: {
  documents: {
    id: string;
    name: string;
    mimeType: string;
    size: number;
    addedAt: string;
    dataUrl: string;
  }[];
  onAdd: (d: { name: string; mimeType: string; size: number; dataUrl: string }) => void;
  onRemove: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <ul className="space-y-1 text-sm">
        {documents.length === 0 && (
          <li className="text-muted-foreground">No documents attached.</li>
        )}
        {documents.map((d) => (
          <li
            key={d.id}
            className="flex items-center justify-between rounded border border-border/60 px-3 py-2"
          >
            <a href={d.dataUrl} download={d.name} className="hover:text-primary">
              <strong>{d.name}</strong>
              <span className="ml-2 text-xs text-muted-foreground">
                {d.mimeType} · {(d.size / 1024).toFixed(1)} KB
              </span>
            </a>
            <button
              onClick={() => onRemove(d.id)}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-accent">
        <input
          type="file"
          className="hidden"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            try {
              const dataUrl = await readFileAsDataUrl(file);
              onAdd({
                name: file.name,
                mimeType: file.type || "application/octet-stream",
                size: file.size,
                dataUrl,
              });
            } finally {
              setBusy(false);
              e.target.value = "";
            }
          }}
        />
        {busy ? "Uploading…" : "Upload document"}
      </label>
    </div>
  );
}

function AssessmentsBlock({
  project,
  available,
  linked,
  onLink,
  onUnlink,
  onCreate,
}: {
  project: { id: string };
  available: { id: string; name: string; platform: string; target: string; status: string }[];
  linked: {
    id: string;
    name: string;
    platform: string;
    target: string;
    status: string;
    findings: unknown[];
  }[];
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
  onCreate: (name: string, target: string, platform: Platform) => void;
}) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [platform, setPlatform] = useState<Platform>("Android");
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="space-y-4">
      {linked.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No assessments linked yet. Create one below or link an existing assessment.
        </p>
      ) : (
        <div className="overflow-hidden rounded border border-border/60">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Name</th>
                <th className="px-3 py-2 text-left">Platform</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-right">Findings</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {linked.map((a) => (
                <tr key={a.id} className="border-t border-border/60">
                  <td className="px-3 py-2">
                    <Link
                      to="/assessments/$id"
                      params={{ id: a.id }}
                      className="hover:text-primary"
                    >
                      {a.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{a.target}</div>
                  </td>
                  <td className="px-3 py-2">{a.platform}</td>
                  <td className="px-3 py-2">{a.status}</td>
                  <td className="px-3 py-2 text-right">{a.findings.length}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => onUnlink(a.id)}
                      className="text-xs text-muted-foreground hover:text-destructive"
                    >
                      Unlink
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !target.trim()) return;
            onCreate(name, target, platform);
            setName("");
            setTarget("");
          }}
          className="rounded border border-dashed border-border p-4"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Create new assessment for this project
          </p>
          <div className="grid gap-2">
            <input
              placeholder="Assessment name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm"
            />
            <input
              placeholder="Target (package or bundle id)"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm"
            />
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as Platform)}
              className="rounded-md border border-input bg-background px-2 py-1 text-sm"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button className="rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
              + Create &amp; link
            </button>
          </div>
        </form>

        <div className="rounded border border-dashed border-border p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Link existing assessment
            </p>
            <button onClick={() => setPickerOpen((v) => !v)} className="text-xs text-primary">
              {pickerOpen ? "Hide" : "Show"} ({available.length})
            </button>
          </div>
          {pickerOpen && (
            <ul className="mt-2 max-h-52 space-y-1 overflow-auto text-sm">
              {available.length === 0 && (
                <li className="text-muted-foreground">No unlinked assessments.</li>
              )}
              {available.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between rounded border border-border/60 px-2 py-1"
                >
                  <span>
                    {a.name} <span className="text-xs text-muted-foreground">({a.platform})</span>
                  </span>
                  <button
                    onClick={() => onLink(a.id)}
                    className="text-xs text-primary hover:underline"
                  >
                    Link
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Project id: <span className="font-mono">{project.id}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
