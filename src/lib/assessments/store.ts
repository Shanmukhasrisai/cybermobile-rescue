import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Assessment, AssessmentStatus, Evidence, Finding, Note, TimelineEntry } from "./types";
import { SEVERITY_WEIGHT } from "./types";

const STORAGE_KEY = "cybermobile.assessments.v1";

type State = { assessments: Assessment[] };

const listeners = new Set<() => void>();
let state: State = { assessments: [] };
let hydrated = false;

function readStorage(): State {
  if (typeof window === "undefined") return { assessments: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { assessments: [] };
    const parsed = JSON.parse(raw) as State;
    if (!parsed || !Array.isArray(parsed.assessments)) return { assessments: [] };
    return parsed;
  } catch {
    return { assessments: [] };
  }
}

function writeStorage(next: State) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors — evidence uploads are the likely culprit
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
  return { assessments: [] };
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

function withTimeline(a: Assessment, entry: Omit<TimelineEntry, "id" | "at">): Assessment {
  return {
    ...a,
    updatedAt: nowIso(),
    timeline: [{ id: uid("t"), at: nowIso(), ...entry }, ...a.timeline].slice(0, 200),
  };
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
    emit();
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
    setState((prev) => ({ assessments: [assessment, ...prev.assessments] }));
    return id;
  }, []);

  const updateAssessment = useCallback((id: string, patch: Partial<Assessment>) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id ? { ...a, ...patch, updatedAt: nowIso() } : a,
      ),
    }));
  }, []);

  const setStatus = useCallback((id: string, status: AssessmentStatus) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? withTimeline({ ...a, status }, { actor: a.tester, message: `Status → ${status}` })
          : a,
      ),
    }));
  }, []);

  const reassign = useCallback((id: string, tester: string) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? withTimeline({ ...a, tester }, { actor: "system", message: `Reassigned to ${tester}` })
          : a,
      ),
    }));
  }, []);

  const deleteAssessment = useCallback((id: string) => {
    setState((prev) => ({ assessments: prev.assessments.filter((a) => a.id !== id) }));
  }, []);

  const addFinding = useCallback((id: string, finding: Omit<Finding, "id" | "createdAt">) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) => {
        if (a.id !== id) return a;
        const newF: Finding = { ...finding, id: uid("f"), createdAt: nowIso() };
        return withTimeline(
          { ...a, findings: [newF, ...a.findings] },
          { actor: a.tester, message: `Added ${newF.severity} finding: ${newF.title}` },
        );
      }),
    }));
  }, []);

  const updateFinding = useCallback((id: string, findingId: string, patch: Partial<Finding>) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? {
              ...a,
              updatedAt: nowIso(),
              findings: a.findings.map((f) => (f.id === findingId ? { ...f, ...patch } : f)),
            }
          : a,
      ),
    }));
  }, []);

  const deleteFinding = useCallback((id: string, findingId: string) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? withTimeline(
              { ...a, findings: a.findings.filter((f) => f.id !== findingId) },
              { actor: a.tester, message: "Finding removed" },
            )
          : a,
      ),
    }));
  }, []);

  const addEvidence = useCallback((id: string, ev: Omit<Evidence, "id" | "addedAt">) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) => {
        if (a.id !== id) return a;
        const e: Evidence = { ...ev, id: uid("e"), addedAt: nowIso() };
        return withTimeline(
          { ...a, evidence: [e, ...a.evidence] },
          { actor: a.tester, message: `Evidence attached: ${e.name}` },
        );
      }),
    }));
  }, []);

  const deleteEvidence = useCallback((id: string, evidenceId: string) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? {
              ...a,
              updatedAt: nowIso(),
              evidence: a.evidence.filter((e) => e.id !== evidenceId),
            }
          : a,
      ),
    }));
  }, []);

  const addNote = useCallback((id: string, author: string, body: string) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id
          ? {
              ...a,
              updatedAt: nowIso(),
              notes: [{ id: uid("n"), at: nowIso(), author, body }, ...a.notes],
            }
          : a,
      ),
    }));
  }, []);

  const deleteNote = useCallback((id: string, noteId: string) => {
    setState((prev) => ({
      assessments: prev.assessments.map((a) =>
        a.id === id ? { ...a, notes: a.notes.filter((n) => n.id !== noteId) } : a,
      ),
    }));
  }, []);

  return {
    assessments: snapshot.assessments,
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
  // Normalize: cap at 100, scale so 5 CRITICALs ≈ 100.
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
