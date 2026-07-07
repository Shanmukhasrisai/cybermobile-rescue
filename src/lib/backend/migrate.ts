import { supabase } from "@/integrations/supabase/client";
import type { Assessment } from "@/lib/assessments/types";
import type { Project } from "@/lib/projects/types";
import type { Json } from "@/integrations/supabase/types";

const ASSESSMENTS_KEY = "cybermobile.assessments.v1";
const PROJECTS_KEY = "cybermobile.projects.v1";

export interface MigrationSummary {
  projects: number;
  assessments: number;
  organizations: number;
  clients: number;
}

interface LocalProjects {
  organizations?: Array<{ id: string; name: string; industry?: string; website?: string }>;
  clients?: Array<{ id: string; organizationId: string; name: string; contacts?: unknown[] }>;
  projects?: Project[];
}

interface LocalAssessments {
  assessments?: Assessment[];
}

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function toJson<T>(v: T): Json {
  return JSON.parse(JSON.stringify(v)) as Json;
}

export function hasLocalData(): boolean {
  const p = readJson<LocalProjects>(PROJECTS_KEY);
  const a = readJson<LocalAssessments>(ASSESSMENTS_KEY);
  return (
    (p?.projects?.length ?? 0) > 0 ||
    (p?.organizations?.length ?? 0) > 0 ||
    (p?.clients?.length ?? 0) > 0 ||
    (a?.assessments?.length ?? 0) > 0
  );
}

/**
 * Run one-time migration from localStorage → Lovable Cloud.
 * Skips if user already migrated. Only clears localStorage on full success.
 */
export async function runOneTimeMigration(userId: string): Promise<MigrationSummary | null> {
  // Check migration_log
  const { data: existing } = await supabase
    .from("migration_log")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) return null;

  if (!hasLocalData()) {
    // Still record so we don't recheck each session
    await supabase.from("migration_log").insert({
      user_id: userId,
      summary: toJson({ projects: 0, assessments: 0, organizations: 0, clients: 0 }),
    });
    return null;
  }

  const localProjects = readJson<LocalProjects>(PROJECTS_KEY) ?? {};
  const localAssessments = readJson<LocalAssessments>(ASSESSMENTS_KEY) ?? {};

  const summary: MigrationSummary = {
    projects: 0,
    assessments: 0,
    organizations: (localProjects.organizations ?? []).length,
    clients: (localProjects.clients ?? []).length,
  };

  // Bundle orgs + clients into the first org row so they persist without extra tables
  if (summary.organizations > 0) {
    const org = localProjects.organizations![0];
    await supabase.from("organizations").upsert(
      {
        id: org.id,
        owner_id: userId,
        name: org.name,
        data: toJson({
          organizations: localProjects.organizations,
          clients: localProjects.clients ?? [],
        }),
      },
      { onConflict: "id" },
    );
  }

  // Projects
  const projects = localProjects.projects ?? [];
  if (projects.length > 0) {
    const { error } = await supabase.from("projects").upsert(
      projects.map((p) => ({
        id: p.id,
        owner_id: userId,
        client_id: p.clientId,
        data: toJson(p),
      })),
      { onConflict: "id" },
    );
    if (error) throw error;
    summary.projects = projects.length;
  }

  // Assessments — link to project if any project references it
  const projectByAssessment = new Map<string, string>();
  for (const p of projects) {
    for (const aid of p.assessmentIds ?? []) projectByAssessment.set(aid, p.id);
  }
  const assessments = localAssessments.assessments ?? [];
  if (assessments.length > 0) {
    const { error } = await supabase.from("assessments").upsert(
      assessments.map((a) => ({
        id: a.id,
        owner_id: userId,
        project_id: projectByAssessment.get(a.id) ?? null,
        data: toJson(a),
      })),
      { onConflict: "id" },
    );
    if (error) throw error;
    summary.assessments = assessments.length;
  }

  // Record migration_log
  await supabase.from("migration_log").insert({
    user_id: userId,
    summary: toJson(summary),
  });

  // Clear local only after full success
  try {
    window.localStorage.removeItem(ASSESSMENTS_KEY);
    window.localStorage.removeItem(PROJECTS_KEY);
  } catch {
    // ignore
  }

  return summary;
}
