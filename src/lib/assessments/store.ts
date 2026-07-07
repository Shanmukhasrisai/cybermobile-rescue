import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Assessment, AssessmentStatus, Evidence, Finding, Note, TimelineEntry } from "./types";
import { SEVERITY_WEIGHT } from "./types";
import { supabase } from "@/integrations/supabase/client";
import { subscribeSession, getCurrentUserId } from "@/lib/backend/session";
import {
  bgSync,
  deleteAssessment as dbDeleteAssessment,
  fetchEntities,
  upsertAssessment as dbUpsertAssessment,
} from "@/lib/backend/sync";

const STORAGE_KEY = "cybermobile.assessments.v1";

type State = { assessments: Assessment[]; loading: boolean };

const listeners = new Set<() => void>();
let state: State = { assessments: [], loading: false };
let hydrated = false;
let currentUserId: string | null = null;
let authSubscribed = false;

function readStorage(): Assessment[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { assessments?: Assessment[] };
    return Array.isArray(parsed?.assessments) ? parsed.assessments : [];
  } catch {
    return [];
  }
}

function writeStorage(assessments: Assessment[]) {
  if (typeof window === "undefined" || currentUserId) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ assessments }));
  } catch {
    /* ignore */
  }
}

function emit() {
  listeners.forEach((l) => l());
}

function setState(updater: (prev: State) => State) {
  state = updater(state);
  writeStorage(state.assessments);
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
  return { assessments: [], loading: false };
}

async function hydrateFromRemote(userId: string) {
  state = { assessments: [], loading: true };
  emit();
  try {
    const remote = await fetchEntities<Assessment>("assessments", userId);
    state = { assessments: remote, loading: false };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[assessments] fetch failed", err);
    state = { assessments: [], loading: false };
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
      state = { assessments: readStorage(), loading: false };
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
    state = { assessments: readStorage(), loading: false };
  }
  setupAuthWatcher();
}

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
function nowIso() {
  return new Date().toISOString();
}

function withTimeline(a: Assessment, entry: Omit<TimelineEntry, "id" | "at">): Assessment {
  return {
    ...a,
    updatedAt: nowIso(),
    timeline: [{ id: uid("t"), at: nowIso(), ...entry }, ...a.timeline].slice(0, 200),
  };
}

function persist(a: Assessment) {
  const owner = currentUserId;
  if (!owner) return;
  bgSync(() => dbUpsertAssessment(owner, a as unknown as { id: string } & Record<string, unknown>));
}

function persistDelete(id: string) {
  if (!currentUserId) return;
  bgSync(() => dbDeleteAssessment(id));
}

export type NewAssessmentInput = {
  name: string;
  target: string;
  platform: Assessment["platform"];
  packageId?: string;
  version?: string;
  scope?: string;
  tester: string;
  requestedBy?: string;
  startDate?: string;
  dueDate?: string;
};

export function useAssessments() {
  useEffect(() => {
    if (hydrated) return;
    ensureHydrated();
  }, []);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const createAssessment = useCallback((input: NewAssessmentInput) => {
    const id = uid("a");
    const assessment: Assessment = {
      id,
      name: input.name.trim(),
      target: input.target.trim(),
      platform: input.platform,
      packageId: input.packageId?.trim() || undefined,
      version: input.version?.trim() || undefined,
      scope: input.scope?.trim() || undefined,
      tester: input.tester.trim(),
      requestedBy: input.requestedBy?.trim() || undefined,
      status: "Draft",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      startDate: input.startDate || undefined,
      dueDate: input.dueDate || undefined,
      findings: [],
      evidence: [],
      timeline: [
        {
          id: uid("t"),
          at: nowIso(),
          actor: input.tester.trim() || "system",
          message: `Assessment created for ${input.target.trim()} (${input.platform})`,
        },
      ],
      notes: [],
    };
    setState((prev) => ({ ...prev, assessments: [assessment, ...prev.assessments] }));
    persist(assessment);
    return id;
  }, []);

  const mutateOne = useCallback((id: string, fn: (a: Assessment) => Assessment) => {
    let updated: Assessment | null = null;
    setState((prev) => ({
      ...prev,
      assessments: prev.assessments.map((a) => {
        if (a.id !== id) return a;
        updated = fn(a);
        return updated;
      }),
    }));
    if (updated) persist(updated);
  }, []);

  const updateAssessment = useCallback(
    (id: string, patch: Partial<Assessment>) => {
      mutateOne(id, (a) => ({ ...a, ...patch, updatedAt: nowIso() }));
    },
    [mutateOne],
  );

  const setStatus = useCallback(
    (id: string, status: AssessmentStatus) => {
      mutateOne(id, (a) =>
        withTimeline({ ...a, status }, { actor: a.tester, message: `Status → ${status}` }),
      );
    },
    [mutateOne],
  );

  const reassign = useCallback(
    (id: string, tester: string) => {
      mutateOne(id, (a) =>
        withTimeline({ ...a, tester }, { actor: "system", message: `Reassigned to ${tester}` }),
      );
    },
    [mutateOne],
  );

  const deleteAssessment = useCallback((id: string) => {
    setState((prev) => ({ ...prev, assessments: prev.assessments.filter((a) => a.id !== id) }));
    persistDelete(id);
  }, []);

  const addFinding = useCallback(
    (id: string, finding: Omit<Finding, "id" | "createdAt">) => {
      mutateOne(id, (a) => {
        const newF: Finding = { ...finding, id: uid("f"), createdAt: nowIso() };
        return withTimeline(
          { ...a, findings: [newF, ...a.findings] },
          { actor: a.tester, message: `Added ${newF.severity} finding: ${newF.title}` },
        );
      });
    },
    [mutateOne],
  );

  const updateFinding = useCallback(
    (id: string, findingId: string, patch: Partial<Finding>) => {
      mutateOne(id, (a) => ({
        ...a,
        updatedAt: nowIso(),
        findings: a.findings.map((f) => (f.id === findingId ? { ...f, ...patch } : f)),
      }));
    },
    [mutateOne],
  );

  const deleteFinding = useCallback(
    (id: string, findingId: string) => {
      mutateOne(id, (a) =>
        withTimeline(
          { ...a, findings: a.findings.filter((f) => f.id !== findingId) },
          { actor: a.tester, message: "Finding removed" },
        ),
      );
    },
    [mutateOne],
  );

  const addEvidence = useCallback(
    (id: string, ev: Omit<Evidence, "id" | "addedAt">) => {
      mutateOne(id, (a) => {
        const e: Evidence = { ...ev, id: uid("e"), addedAt: nowIso() };
        return withTimeline(
          { ...a, evidence: [e, ...a.evidence] },
          { actor: a.tester, message: `Evidence attached: ${e.name}` },
        );
      });
    },
    [mutateOne],
  );

  const deleteEvidence = useCallback(
    (id: string, evidenceId: string) => {
      mutateOne(id, (a) => ({
        ...a,
        updatedAt: nowIso(),
        evidence: a.evidence.filter((e) => e.id !== evidenceId),
      }));
    },
    [mutateOne],
  );

  const addNote = useCallback(
    (id: string, author: string, body: string) => {
      mutateOne(id, (a) => ({
        ...a,
        updatedAt: nowIso(),
        notes: [{ id: uid("n"), at: nowIso(), author, body } satisfies Note, ...a.notes],
      }));
    },
    [mutateOne],
  );

  const deleteNote = useCallback(
    (id: string, noteId: string) => {
      mutateOne(id, (a) => ({ ...a, notes: a.notes.filter((n) => n.id !== noteId) }));
    },
    [mutateOne],
  );

  return {
    assessments: snapshot.assessments,
    loading: snapshot.loading,
    createAssessment,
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
  };
}

export function useAssessment(id: string | undefined) {
  const { assessments } = useAssessments();
  return assessments.find((a) => a.id === id);
}

export function computeRiskScore(findings: Finding[]): { score: number; band: string } {
  if (findings.length === 0) return { score: 0, band: "None" };
  const raw = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  const score = Math.min(100, Math.round((raw / 50) * 100));
  const band =
    score >= 80
      ? "Critical"
      : score >= 60
        ? "High"
        : score >= 30
          ? "Medium"
          : score >= 10
            ? "Low"
            : "Minimal";
  return { score, band };
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

/**
 * Save a finished report row for an assessment. No-op when signed out.
 */
export async function saveReport(assessmentId: string, title: string, payload: unknown) {
  const owner = getCurrentUserId();
  if (!owner) return;
  const { error } = await supabase.from("reports").insert({
    id: `r_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`,
    owner_id: owner,
    assessment_id: assessmentId,
    title,
    data: JSON.parse(JSON.stringify(payload)),
  });
  if (error) throw error;
}
