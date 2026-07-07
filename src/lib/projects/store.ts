import { useCallback, useEffect, useSyncExternalStore } from "react";
import type {
  Client,
  ClientContact,
  Engagement,
  Organization,
  Project,
  ProjectDocument,
  ProjectStatus,
  ProjectTimelineEntry,
} from "./types";

const STORAGE_KEY = "cybermobile.projects.v1";

type State = {
  organizations: Organization[];
  clients: Client[];
  projects: Project[];
};

const empty: State = { organizations: [], clients: [], projects: [] };

const listeners = new Set<() => void>();
let state: State = empty;
let hydrated = false;

function readStorage(): State {
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<State>;
    return {
      organizations: parsed.organizations ?? [],
      clients: parsed.clients ?? [],
      projects: parsed.projects ?? [],
    };
  } catch {
    return empty;
  }
}

function writeStorage(next: State) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
}

function emit() {
  listeners.forEach((l) => l());
}

function setState(updater: (prev: State) => State) {
  state = updater(state);
  writeStorage(state);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): State {
  return state;
}
function getServerSnapshot(): State {
  return empty;
}

function ensureHydrated() {
  if (hydrated || typeof window === "undefined") return;
  state = readStorage();
  hydrated = true;
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
function nowIso() {
  return new Date().toISOString();
}

function withProjectTimeline(p: Project, entry: Omit<ProjectTimelineEntry, "id" | "at">): Project {
  return {
    ...p,
    updatedAt: nowIso(),
    timeline: [{ id: uid("pt"), at: nowIso(), ...entry }, ...p.timeline].slice(0, 200),
  };
}

export type NewOrgInput = { name: string; industry?: string; website?: string };
export type NewClientInput = {
  organizationId: string;
  name: string;
  contacts?: Omit<ClientContact, "id">[];
};
export type NewProjectInput = {
  organizationId: string;
  clientId: string;
  name: string;
  code?: string;
  description?: string;
  leadTester?: string;
  team?: string[];
  scheduledStart?: string;
  scheduledEnd?: string;
};

export function useProjects() {
  useEffect(() => {
    if (hydrated) return;
    ensureHydrated();
    emit();
  }, []);

  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const createOrganization = useCallback((input: NewOrgInput) => {
    const id = uid("org");
    const org: Organization = {
      id,
      name: input.name.trim(),
      industry: input.industry?.trim() || undefined,
      website: input.website?.trim() || undefined,
      createdAt: nowIso(),
    };
    setState((prev) => ({ ...prev, organizations: [org, ...prev.organizations] }));
    return id;
  }, []);

  const deleteOrganization = useCallback((id: string) => {
    setState((prev) => ({
      organizations: prev.organizations.filter((o) => o.id !== id),
      clients: prev.clients.filter((c) => c.organizationId !== id),
      projects: prev.projects.filter((p) => p.organizationId !== id),
    }));
  }, []);

  const createClient = useCallback((input: NewClientInput) => {
    const id = uid("cli");
    const client: Client = {
      id,
      organizationId: input.organizationId,
      name: input.name.trim(),
      contacts: (input.contacts ?? []).map((c) => ({ ...c, id: uid("ct") })),
      createdAt: nowIso(),
    };
    setState((prev) => ({ ...prev, clients: [client, ...prev.clients] }));
    return id;
  }, []);

  const addContact = useCallback((clientId: string, contact: Omit<ClientContact, "id">) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? { ...c, contacts: [...c.contacts, { ...contact, id: uid("ct") }] } : c,
      ),
    }));
  }, []);

  const removeContact = useCallback((clientId: string, contactId: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? { ...c, contacts: c.contacts.filter((x) => x.id !== contactId) } : c,
      ),
    }));
  }, []);

  const deleteClient = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== id),
      projects: prev.projects.filter((p) => p.clientId !== id),
    }));
  }, []);

  const createProject = useCallback((input: NewProjectInput) => {
    const id = uid("prj");
    const project: Project = {
      id,
      organizationId: input.organizationId,
      clientId: input.clientId,
      name: input.name.trim(),
      code: input.code?.trim() || undefined,
      description: input.description?.trim() || undefined,
      status: "Planning",
      leadTester: input.leadTester?.trim() || undefined,
      team: input.team ?? [],
      scheduledStart: input.scheduledStart,
      scheduledEnd: input.scheduledEnd,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      engagements: [],
      documents: [],
      assessmentIds: [],
      timeline: [
        {
          id: uid("pt"),
          at: nowIso(),
          actor: input.leadTester ?? "system",
          message: "Project created",
        },
      ],
    };
    setState((prev) => ({ ...prev, projects: [project, ...prev.projects] }));
    return id;
  }, []);

  const updateProject = useCallback((id: string, patch: Partial<Project>) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, ...patch, updatedAt: nowIso() } : p,
      ),
    }));
  }, []);

  const setProjectStatus = useCallback((id: string, status: ProjectStatus) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id
          ? withProjectTimeline(
              { ...p, status },
              { actor: "system", message: `Status → ${status}` },
            )
          : p,
      ),
    }));
  }, []);

  const deleteProject = useCallback((id: string) => {
    setState((prev) => ({ ...prev, projects: prev.projects.filter((p) => p.id !== id) }));
  }, []);

  const addEngagement = useCallback(
    (
      id: string,
      engagement: Omit<Engagement, "id" | "createdAt" | "status"> & { status?: ProjectStatus },
    ) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== id) return p;
          const e: Engagement = {
            id: uid("eng"),
            createdAt: nowIso(),
            status: engagement.status ?? "Planning",
            title: engagement.title,
            startDate: engagement.startDate,
            endDate: engagement.endDate,
            scope: engagement.scope,
          };
          return withProjectTimeline(
            { ...p, engagements: [e, ...p.engagements] },
            { actor: "system", message: `Engagement scheduled: ${e.title}` },
          );
        }),
      }));
    },
    [],
  );

  const removeEngagement = useCallback((id: string, engagementId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, engagements: p.engagements.filter((e) => e.id !== engagementId) } : p,
      ),
    }));
  }, []);

  const addDocument = useCallback((id: string, doc: Omit<ProjectDocument, "id" | "addedAt">) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== id) return p;
        const d: ProjectDocument = { ...doc, id: uid("doc"), addedAt: nowIso() };
        return withProjectTimeline(
          { ...p, documents: [d, ...p.documents] },
          { actor: "system", message: `Document uploaded: ${d.name}` },
        );
      }),
    }));
  }, []);

  const removeDocument = useCallback((id: string, documentId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id ? { ...p, documents: p.documents.filter((d) => d.id !== documentId) } : p,
      ),
    }));
  }, []);

  const linkAssessment = useCallback((id: string, assessmentId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id && !p.assessmentIds.includes(assessmentId)
          ? withProjectTimeline(
              { ...p, assessmentIds: [assessmentId, ...p.assessmentIds] },
              { actor: "system", message: `Assessment linked (${assessmentId})` },
            )
          : p,
      ),
    }));
  }, []);

  const unlinkAssessment = useCallback((id: string, assessmentId: string) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === id
          ? { ...p, assessmentIds: p.assessmentIds.filter((a) => a !== assessmentId) }
          : p,
      ),
    }));
  }, []);

  return {
    organizations: snap.organizations,
    clients: snap.clients,
    projects: snap.projects,
    createOrganization,
    deleteOrganization,
    createClient,
    deleteClient,
    addContact,
    removeContact,
    createProject,
    updateProject,
    setProjectStatus,
    deleteProject,
    addEngagement,
    removeEngagement,
    addDocument,
    removeDocument,
    linkAssessment,
    unlinkAssessment,
  };
}

export function useProject(id: string | undefined) {
  const { projects } = useProjects();
  return projects.find((p) => p.id === id);
}
