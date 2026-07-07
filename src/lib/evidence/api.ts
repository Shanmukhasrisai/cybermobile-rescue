import { supabase } from "@/integrations/supabase/client";
import { recordAudit } from "@/lib/collab/api";
import { sha256Hex } from "./hash";
import {
  EVIDENCE_CATEGORIES,
  inferCategory,
  validateFile,
  type EvidenceCategory,
  type EvidenceFile,
  type VirusScanStatus,
} from "./types";

const BUCKET = "evidence";

type Row = {
  id: string;
  owner_id: string;
  assessment_id: string | null;
  finding_id: string | null;
  storage_path: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  category: string;
  tags: string[] | null;
  version: number;
  parent_id: string | null;
  virus_scan_status: string;
  note: string | null;
  created_at: string;
  updated_at: string;
};

function mapRow(r: Row): EvidenceFile {
  const cat = (EVIDENCE_CATEGORIES as string[]).includes(r.category)
    ? (r.category as EvidenceCategory)
    : "other";
  const scan: VirusScanStatus =
    r.virus_scan_status === "clean" ||
    r.virus_scan_status === "infected" ||
    r.virus_scan_status === "skipped"
      ? r.virus_scan_status
      : "pending";
  return {
    id: r.id,
    ownerId: r.owner_id,
    assessmentId: r.assessment_id,
    findingId: r.finding_id,
    storagePath: r.storage_path,
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    sha256: r.sha256,
    category: cat,
    tags: r.tags ?? [],
    version: r.version,
    parentId: r.parent_id,
    virusScanStatus: scan,
    note: r.note,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export interface EvidenceListFilter {
  assessmentId?: string | null;
  findingId?: string | null;
  category?: EvidenceCategory | null;
  search?: string | null;
  tag?: string | null;
}

export async function listEvidence(filter: EvidenceListFilter = {}): Promise<EvidenceFile[]> {
  let q = supabase
    .from("evidence_files")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (filter.assessmentId) q = q.eq("assessment_id", filter.assessmentId);
  if (filter.findingId) q = q.eq("finding_id", filter.findingId);
  if (filter.category) q = q.eq("category", filter.category);
  if (filter.tag) q = q.contains("tags", [filter.tag]);
  if (filter.search) q = q.ilike("filename", `%${filter.search}%`);
  const { data, error } = await q;
  if (error) throw error;
  return (data as Row[]).map(mapRow);
}

export interface UploadInput {
  file: File;
  ownerId: string;
  category?: EvidenceCategory;
  assessmentId?: string | null;
  findingId?: string | null;
  tags?: string[];
  note?: string | null;
  parentId?: string | null;
  onProgress?: (pct: number) => void;
}

export async function uploadEvidence(input: UploadInput): Promise<EvidenceFile> {
  const category = input.category ?? inferCategory(input.file);
  const check = validateFile(input.file, category);
  if (!check.ok) throw new Error(check.reason);

  input.onProgress?.(5);
  const sha = await sha256Hex(input.file);
  input.onProgress?.(25);

  // Duplicate detection — same owner + hash within same assessment scope
  let dupQ = supabase
    .from("evidence_files")
    .select("id")
    .eq("owner_id", input.ownerId)
    .eq("sha256", sha);
  dupQ = input.assessmentId
    ? dupQ.eq("assessment_id", input.assessmentId)
    : dupQ.is("assessment_id", null);
  const { data: existing } = await dupQ.maybeSingle();

  // Version resolution: if parentId provided, bump highest version + 1
  let version = 1;
  let parentId = input.parentId ?? null;
  if (parentId) {
    const { data: siblings } = await supabase
      .from("evidence_files")
      .select("version")
      .eq("parent_id", parentId)
      .order("version", { ascending: false })
      .limit(1);
    const highest = siblings?.[0]?.version ?? 1;
    version = highest + 1;
  }

  const timestamp = Date.now();
  const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const storagePath = `${input.ownerId}/${input.assessmentId ?? "unassigned"}/${timestamp}_${safeName}`;

  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, input.file, {
      cacheControl: "3600",
      contentType: input.file.type || "application/octet-stream",
      upsert: false,
    });
  if (upErr) throw upErr;
  input.onProgress?.(80);

  const id = crypto.randomUUID();
  const { data: row, error: insErr } = await supabase
    .from("evidence_files")
    .insert({
      id,
      owner_id: input.ownerId,
      assessment_id: input.assessmentId ?? null,
      finding_id: input.findingId ?? null,
      storage_path: storagePath,
      filename: input.file.name,
      mime_type: input.file.type || "application/octet-stream",
      size_bytes: input.file.size,
      sha256: sha,
      category,
      tags: input.tags ?? [],
      version,
      parent_id: parentId,
      virus_scan_status: "pending", // placeholder for future AV integration
      note: input.note ?? null,
    })
    .select("*")
    .single();

  if (insErr) {
    // Rollback storage upload on metadata failure
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw insErr;
  }

  input.onProgress?.(100);

  const mapped = mapRow(row as Row);
  await recordAudit({
    actorId: input.ownerId,
    action: existing ? "evidence.upload.duplicate" : "evidence.upload",
    assessmentId: input.assessmentId ?? undefined,
    entityType: "evidence",
    entityId: mapped.id,
    metadata: { filename: mapped.filename, sha256: mapped.sha256, size: mapped.sizeBytes },
  });

  return mapped;
}

export async function createSignedUrl(
  storagePath: string,
  expiresInSeconds = 60,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function downloadEvidence(actorId: string, item: EvidenceFile): Promise<string> {
  const url = await createSignedUrl(item.storagePath, 120);
  await recordAudit({
    actorId,
    action: "evidence.download",
    assessmentId: item.assessmentId ?? undefined,
    entityType: "evidence",
    entityId: item.id,
    metadata: { filename: item.filename },
  });
  return url;
}

export async function deleteEvidence(actorId: string, item: EvidenceFile): Promise<void> {
  const { error: storageErr } = await supabase.storage.from(BUCKET).remove([item.storagePath]);
  if (storageErr) console.warn("[evidence] storage delete failed", storageErr);
  const { error } = await supabase.from("evidence_files").delete().eq("id", item.id);
  if (error) throw error;
  await recordAudit({
    actorId,
    action: "evidence.delete",
    assessmentId: item.assessmentId ?? undefined,
    entityType: "evidence",
    entityId: item.id,
    metadata: { filename: item.filename, sha256: item.sha256 },
  });
}

/**
 * Verify file integrity: download the object and recompute SHA-256, compare.
 */
export async function verifyIntegrity(item: EvidenceFile): Promise<boolean> {
  const { data, error } = await supabase.storage.from(BUCKET).download(item.storagePath);
  if (error) throw error;
  const actual = await sha256Hex(data);
  return actual === item.sha256;
}

export async function updateEvidence(
  id: string,
  patch: {
    tags?: string[];
    note?: string | null;
    category?: EvidenceCategory;
    assessmentId?: string | null;
    findingId?: string | null;
    virusScanStatus?: VirusScanStatus;
  },
): Promise<EvidenceFile> {
  const update: {
    tags?: string[];
    note?: string | null;
    category?: string;
    assessment_id?: string | null;
    finding_id?: string | null;
    virus_scan_status?: string;
  } = {};
  if (patch.tags !== undefined) update.tags = patch.tags;
  if (patch.note !== undefined) update.note = patch.note;
  if (patch.category !== undefined) update.category = patch.category;
  if (patch.assessmentId !== undefined) update.assessment_id = patch.assessmentId;
  if (patch.findingId !== undefined) update.finding_id = patch.findingId;
  if (patch.virusScanStatus !== undefined) update.virus_scan_status = patch.virusScanStatus;
  const { data, error } = await supabase
    .from("evidence_files")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return mapRow(data as Row);
}

export async function listVersions(item: EvidenceFile): Promise<EvidenceFile[]> {
  const rootId = item.parentId ?? item.id;
  const { data, error } = await supabase
    .from("evidence_files")
    .select("*")
    .or(`id.eq.${rootId},parent_id.eq.${rootId}`)
    .order("version", { ascending: false });
  if (error) throw error;
  return (data as Row[]).map(mapRow);
}
