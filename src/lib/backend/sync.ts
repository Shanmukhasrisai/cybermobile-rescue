import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

function toJson<T>(value: T): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

type EntityTable = "projects" | "assessments";

export async function fetchEntities<T>(table: EntityTable, ownerId: string): Promise<T[]> {
  const { data, error } = await supabase
    .from(table)
    .select("id, data, project_id")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => (row as unknown as { data: T }).data);
}

export async function upsertProject(
  ownerId: string,
  project: { id: string; clientId: string } & Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase.from("projects").upsert(
    {
      id: project.id,
      owner_id: ownerId,
      client_id: project.clientId,
      data: toJson(project),
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) throw error;
}

export async function upsertAssessment(
  ownerId: string,
  assessment: { id: string } & Record<string, unknown>,
  projectId: string | null = null,
): Promise<void> {
  const { error } = await supabase.from("assessments").upsert(
    {
      id: assessment.id,
      owner_id: ownerId,
      project_id: projectId,
      data: toJson(assessment),
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

export async function deleteAssessment(id: string): Promise<void> {
  const { error } = await supabase.from("assessments").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchMigrationDone(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("migration_log")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;
  return !!data;
}

export async function recordMigration(
  userId: string,
  summary: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabase
    .from("migration_log")
    .insert({ user_id: userId, summary: toJson(summary) });
  if (error) throw error;
}

// Best-effort background write — logs but never throws to the caller.
export function bgSync(op: () => Promise<void>): void {
  void op().catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[backend sync] failed", err);
  });
}
