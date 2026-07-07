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
import { getCurrentUserId, subscribeSession } from "@/lib/backend/session";
import { supabase } from "@/integrations/supabase/client";
import {
  bgSync,
  deleteProject as dbDeleteProject,
  fetchEntities,
  upsertProject as dbUpsertProject,
} from "@/lib/backend/sync";

const STORAGE_KEY = "cybermobile.projects.v1";

type State = {
  organizations: Organization[];
  clients: Client[];
  projects: Project[];
  loading: boolean;
};

const empty: State = { organizations: [], clients: [], projects: [], loading: false };

const listeners = new Set<() => void>();
let state: State = empty;
let hydrated = false;
let currentUserId: string | null = null;
let authSubscribed = false;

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
      loading: false,
    };
  } catch {
    return empty;
  }
}

function writeStorage(next: State) {
  if (typeof window === "undefined" || currentUserId) return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        organizations: next.organizations,
        clients: next.clients,
        projects: next.projects,
      }),
    );
  } catch {
    /* ignore */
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

async function fetchOrgsAndClients(
  userId: string,
): Promise<{ organizations: Organization[]; clients: Client[] }> {
  const { data } = await supabase.from("organizations").select("data").eq("owner_id", userId);
  const organizations: Organization[] = [];
  const clients: Client[] = [];
  for (const row of data ?? []) {
    const blob = (row as { data: { organizations?: Organization[]; clients?: Client[] } }).data;
    if (blob?.organizations) organizations.push(...blob.organizations);
    if (blob?.clients) clients.push(...blob.clients);
  }
  return { organizations, clients };
}

async function persistOrgsAndClients(
  userId: string,
  organizations: Organization[],
  clients: Client[],
) {
  if (organizations.length === 0) return;
  const primary = organizations[0];
  const { error } = await supabase.from("organizations").upsert(
    {
      id: primary.id,
      owner_id: userId,
      name: primary.name,
      data: JSON.parse(JSON.stringify({ organizations, clients })),
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

async function hydrateFromRemote(userId: string) {
  state = { ...empty, loading: true };
  emit();
  try {
    const [projects, meta] = await Promise.all([
      fetchEntities<Project>("projects", userId),
      fetchOrgsAndClients(userId),
    ]);
    state = { ...meta, projects, loading: false };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[projects] fetch failed", err);
    state = { ...empty };
  }
  emit();
}

function setupAuthWatcher() {
  if (authSubscribed || typeof window === "undefined") return;
  authSubscribed = true;
  const apply = () => {
    const uid = getCurrentUserId();
    if (uid === currentUserId) return;
    currentUserId = uid;
    if (uid) {
      void hydrateFromRemote(uid);
    } else {
      state = readStorage();
      emit();
    }
  };
  subscribeSession(apply);
  apply();
}

function ensureHydrated() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  currentUserId = getCurrentUserId();
  if (currentUserId) {
    void hydrateFromRemote(currentUserId);
  } else {
    state = readStorage();
  }
  setupAuthWatcher();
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

function persistProject(p: Project) {
  const owner = currentUserId;
  if (!owner) return;
  bgSync(() =>
    dbUpsertProject(
      owner,
      p as unknown as { id: string; clientId: string } & Record<string, unknown>,
    ),
  );
}

function persistDelete(id: string) {
  if (!currentUserId) return;
  bgSync(() => dbDeleteProject(id));
}

function persistMeta() {
  const owner = currentUserId;
  if (!owner) return;
  bgSync(() => persistOrgsAndClients(owner, state.organizations, state.clients));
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
    persistMeta();
    return id;
  }, []);

  const deleteOrganization = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      organizations: prev.organizations.filter((o) => o.id !== id),
      clients: prev.clients.filter((c) => c.organizationId !== id),
      projects: prev.projects.filter((p) => p.organizationId !== id),
    }));
    persistMeta();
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
    persistMeta();
    return id;
  }, []);

  const addContact = useCallback((clientId: string, contact: Omit<ClientContact, "id">) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? { ...c, contacts: [...c.contacts, { ...contact, id: uid("ct") }] } : c,
      ),
    }));
    persistMeta();
  }, []);

  const removeContact = useCallback((clientId: string, contactId: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId ? { ...c, contacts: c.contacts.filter((x) => x.id !== contactId) } : c,
      ),
    }));
    persistMeta();
  }, []);

  const deleteClient = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== id),
      projects: prev.projects.filter((p) => p.clientId !== id),
    }));
    persistMeta();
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
    persistProject(project);
    return id;
  }, []);

  const mutateProject = useCallback((id: string, fn: (p: Project) => Project) => {
    let updated: Project | null = null;
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => {
        if (p.id !== id) return p;
        updated = fn(p);
        return updated;
      }),
    }));
    if (updated) persistProject(updated);
  }, []);

  const updateProject = useCallback(
    (id: string, patch: Partial<Project>) => {
      mutateProject(id, (p) => ({ ...p, ...patch, updatedAt: nowIso() }));
    },
    [mutateProject],
  );

  const setProjectStatus = useCallback(
    (id: string, status: ProjectStatus) => {
      mutateProject(id, (p) =>
        withProjectTimeline({ ...p, status }, { actor: "system", message: `Status → ${status}` }),
      );
    },
    [mutateProject],
  );

  const deleteProject = useCallback((id: string) => {
    setState((prev) => ({ ...prev, projects: prev.projects.filter((p) => p.id !== id) }));
    persistDelete(id);
  }, []);

  const addEngagement = useCallback(
    (
      id: string,
      engagement: Omit<Engagement, "id" | "createdAt" | "status"> & { status?: ProjectStatus },
    ) => {
      mutateProject(id, (p) => {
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
      });
    },
    [mutateProject],
  );

  const removeEngagement = useCallback(
    (id: string, engagementId: string) => {
      mutateProject(id, (p) => ({
        ...p,
        engagements: p.engagements.filter((e) => e.id !== engagementId),
      }));
    },
    [mutateProject],
  );

  const addDocument = useCallback(
    (id: string, doc: Omit<ProjectDocument, "id" | "addedAt">) => {
      mutateProject(id, (p) => {
        const d: ProjectDocument = { ...doc, id: uid("doc"), addedAt: nowIso() };
        return withProjectTimeline(
          { ...p, documents: [d, ...p.documents] },
          { actor: "system", message: `Document uploaded: ${d.name}` },
        );
      });
    },
    [mutateProject],
  );

  const removeDocument = useCallback(
    (id: string, documentId: string) => {
      mutateProject(id, (p) => ({
        ...p,
        documents: p.documents.filter((d) => d.id !== documentId),
      }));
    },
    [mutateProject],
  );

  const linkAssessment = useCallback(
    (id: string, assessmentId: string) => {
      mutateProject(id, (p) =>
        p.assessmentIds.includes(assessmentId)
          ? p
          : withProjectTimeline(
              { ...p, assessmentIds: [assessmentId, ...p.assessmentIds] },
              { actor: "system", message: `Assessment linked (${assessmentId})` },
            ),
      );
    },
    [mutateProject],
  );

  const unlinkAssessment = useCallback(
    (id: string, assessmentId: string) => {
      mutateProject(id, (p) => ({
        ...p,
        assessmentIds: p.assessmentIds.filter((a) => a !== assessmentId),
      }));
    },
    [mutateProject],
  );

  return {
    organizations: snap.organizations,
    clients: snap.clients,
    projects: snap.projects,
    loading: snap.loading,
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
