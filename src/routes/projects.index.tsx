import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useProjects, type NewProjectInput } from "@/lib/projects/store";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/projects/types";

export const Route = createFileRoute("/projects/")({
  head: () => ({
    meta: [
      { title: "Projects · CyberMobilePenTest" },
      {
        name: "description",
        content: "Manage organizations, clients, projects, and mobile security engagements.",
      },
    ],
  }),
  component: ProjectsIndex,
});

const STATUS_STYLES: Record<ProjectStatus, string> = {
  Planning: "bg-slate-500/15 text-slate-300 border-slate-500/40",
  Active: "bg-primary/15 text-primary border-primary/40",
  "On Hold": "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  Completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  Archived: "bg-zinc-500/15 text-zinc-300 border-zinc-500/40",
};

function ProjectsIndex() {
  const {
    organizations,
    clients,
    projects,
    createOrganization,
    createClient,
    createProject,
    deleteProject,
  } = useProjects();

  const [orgOpen, setOrgOpen] = useState(false);
  const [clientOpen, setClientOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"All" | ProjectStatus>("All");
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "All" && p.status !== statusFilter) return false;
      if (!needle) return true;
      const client = clients.find((c) => c.id === p.clientId);
      return (
        p.name.toLowerCase().includes(needle) ||
        (p.code ?? "").toLowerCase().includes(needle) ||
        (client?.name ?? "").toLowerCase().includes(needle)
      );
    });
  }, [projects, clients, statusFilter, q]);

  const counts = useMemo(() => {
    const c: Record<ProjectStatus | "All", number> = {
      All: projects.length,
      Planning: 0,
      Active: 0,
      "On Hold": 0,
      Completed: 0,
      Archived: 0,
    };
    for (const p of projects) c[p.status] += 1;
    return c;
  }, [projects]);

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Projects</h2>
          <p className="text-sm text-muted-foreground">
            {counts.All} total · {counts.Active} active · {counts.Planning} planning ·{" "}
            {counts.Completed} completed
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setOrgOpen(true)}
            className="rounded-md border border-border px-3 py-2 text-sm hover:bg-accent"
          >
            + Organization
          </button>
          <button
            onClick={() => setClientOpen(true)}
            className="rounded-md border border-border px-3 py-2 text-sm hover:bg-accent"
            disabled={organizations.length === 0}
          >
            + Client
          </button>
          <button
            onClick={() => setProjectOpen(true)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow"
            disabled={clients.length === 0}
          >
            + New Project
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Organizations" value={organizations.length} />
        <StatCard label="Clients" value={clients.length} />
        <StatCard
          label="Total assessments"
          value={projects.reduce((s, p) => s + p.assessmentIds.length, 0)}
        />
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex rounded-md border border-input bg-background p-1 text-sm">
          {(["All", ...PROJECT_STATUSES] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded px-3 py-1.5 transition ${statusFilter === s ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
            >
              {s}
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by project, client, code…"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm md:max-w-xs"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          {projects.length === 0
            ? "No projects yet — create an organization, then a client, then a project."
            : "No projects match your filters."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left">Project</th>
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-left">Status</th>
                <th className="px-4 py-2 text-left">Lead</th>
                <th className="px-4 py-2 text-right">Assessments</th>
                <th className="px-4 py-2 text-right">Updated</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const client = clients.find((c) => c.id === p.clientId);
                return (
                  <tr key={p.id} className="border-t border-border hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        to="/projects/$id"
                        params={{ id: p.id }}
                        className="font-medium hover:text-primary"
                      >
                        {p.name}
                      </Link>
                      {p.code && <div className="text-xs text-muted-foreground">{p.code}</div>}
                    </td>
                    <td className="px-4 py-3">{client?.name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLES[p.status]}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">{p.leadTester ?? "—"}</td>
                    <td className="px-4 py-3 text-right">{p.assessmentIds.length}</td>
                    <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              `Delete project "${p.name}"? This will not remove linked assessments.`,
                            )
                          )
                            deleteProject(p.id);
                        }}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {orgOpen && (
        <Modal title="New organization" onClose={() => setOrgOpen(false)}>
          <OrgForm
            onSubmit={(data) => {
              createOrganization(data);
              setOrgOpen(false);
            }}
          />
        </Modal>
      )}
      {clientOpen && (
        <Modal title="New client" onClose={() => setClientOpen(false)}>
          <ClientForm
            organizations={organizations}
            onSubmit={(data) => {
              createClient(data);
              setClientOpen(false);
            }}
          />
        </Modal>
      )}
      {projectOpen && (
        <Modal title="New project" onClose={() => setProjectOpen(false)}>
          <ProjectForm
            organizations={organizations}
            clients={clients}
            onSubmit={(data) => {
              createProject(data);
              setProjectOpen(false);
            }}
          />
        </Modal>
      )}
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
    </div>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-border bg-card p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function OrgForm({
  onSubmit,
}: {
  onSubmit: (v: { name: string; industry?: string; website?: string }) => void;
}) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onSubmit({ name, industry, website });
      }}
      className="space-y-3"
    >
      <Field label="Name *">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
      </Field>
      <Field label="Industry">
        <input
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          className={inputCls}
          placeholder="e.g. Fintech"
        />
      </Field>
      <Field label="Website">
        <input
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className={inputCls}
          placeholder="https://"
        />
      </Field>
      <button className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        Create
      </button>
    </form>
  );
}

function ClientForm({
  organizations,
  onSubmit,
}: {
  organizations: { id: string; name: string }[];
  onSubmit: (v: { organizationId: string; name: string }) => void;
}) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [name, setName] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !organizationId) return;
        onSubmit({ organizationId, name });
      }}
      className="space-y-3"
    >
      <Field label="Organization *">
        <select
          value={organizationId}
          onChange={(e) => setOrganizationId(e.target.value)}
          className={inputCls}
        >
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Client name *">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
      </Field>
      <button className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        Create
      </button>
    </form>
  );
}

function ProjectForm({
  organizations,
  clients,
  onSubmit,
}: {
  organizations: { id: string; name: string }[];
  clients: { id: string; name: string; organizationId: string }[];
  onSubmit: (v: NewProjectInput) => void;
}) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const orgClients = clients.filter((c) => c.organizationId === organizationId);
  const [clientId, setClientId] = useState(orgClients[0]?.id ?? "");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [leadTester, setLeadTester] = useState("");
  const [team, setTeam] = useState("");
  const [scheduledStart, setScheduledStart] = useState("");
  const [scheduledEnd, setScheduledEnd] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !clientId) return;
        onSubmit({
          organizationId,
          clientId,
          name,
          code: code || undefined,
          description: description || undefined,
          leadTester: leadTester || undefined,
          team: team
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          scheduledStart: scheduledStart || undefined,
          scheduledEnd: scheduledEnd || undefined,
        });
      }}
      className="grid gap-3 md:grid-cols-2"
    >
      <Field label="Organization *">
        <select
          value={organizationId}
          onChange={(e) => {
            setOrganizationId(e.target.value);
            const first = clients.find((c) => c.organizationId === e.target.value);
            setClientId(first?.id ?? "");
          }}
          className={inputCls}
        >
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Client *">
        <select
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          className={inputCls}
          disabled={orgClients.length === 0}
        >
          {orgClients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Project name *">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
      </Field>
      <Field label="Project code">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={inputCls}
          placeholder="ACME-24-Q3"
        />
      </Field>
      <Field label="Description" className="md:col-span-2">
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputCls}
        />
      </Field>
      <Field label="Lead tester">
        <input
          value={leadTester}
          onChange={(e) => setLeadTester(e.target.value)}
          className={inputCls}
        />
      </Field>
      <Field label="Team (comma-separated)">
        <input
          value={team}
          onChange={(e) => setTeam(e.target.value)}
          className={inputCls}
          placeholder="alice, bob"
        />
      </Field>
      <Field label="Scheduled start">
        <input
          type="date"
          value={scheduledStart}
          onChange={(e) => setScheduledStart(e.target.value)}
          className={inputCls}
        />
      </Field>
      <Field label="Scheduled end">
        <input
          type="date"
          value={scheduledEnd}
          onChange={(e) => setScheduledEnd(e.target.value)}
          className={inputCls}
        />
      </Field>
      <div className="md:col-span-2">
        <button className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          Create project
        </button>
      </div>
    </form>
  );
}

const inputCls =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none";

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
