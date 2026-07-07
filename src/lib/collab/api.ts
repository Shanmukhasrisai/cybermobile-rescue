import { supabase } from "@/integrations/supabase/client";
import type {
  AuditEntry,
  Comment,
  EntityType,
  Notification,
  ReviewRequest,
  ReviewStatus,
  UserSummary,
} from "./types";

/* ------------------------ mappers ------------------------ */

type CommentRow = {
  id: string;
  assessment_id: string;
  entity_type: string;
  entity_id: string;
  parent_id: string | null;
  author_id: string;
  body: string;
  mentions: string[] | null;
  resolved: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

function mapComment(r: CommentRow): Comment {
  return {
    id: r.id,
    assessmentId: r.assessment_id,
    entityType: r.entity_type as EntityType,
    entityId: r.entity_id,
    parentId: r.parent_id,
    authorId: r.author_id,
    body: r.body,
    mentions: r.mentions ?? [],
    resolved: r.resolved,
    resolvedBy: r.resolved_by,
    resolvedAt: r.resolved_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

type ReviewRow = {
  id: string;
  assessment_id: string;
  requested_by: string;
  reviewer_id: string;
  status: ReviewStatus;
  request_note: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
};

function mapReview(r: ReviewRow): ReviewRequest {
  return {
    id: r.id,
    assessmentId: r.assessment_id,
    requestedBy: r.requested_by,
    reviewerId: r.reviewer_id,
    status: r.status,
    requestNote: r.request_note,
    decisionNote: r.decision_note,
    decidedAt: r.decided_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

type NotifRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
};

function mapNotif(r: NotifRow): Notification {
  return {
    id: r.id,
    userId: r.user_id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    link: r.link,
    entityType: r.entity_type,
    entityId: r.entity_id,
    readAt: r.read_at,
    createdAt: r.created_at,
  };
}

type AuditRow = {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  assessment_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

function mapAudit(r: AuditRow): AuditEntry {
  return {
    id: r.id,
    actorId: r.actor_id,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    assessmentId: r.assessment_id,
    metadata: r.metadata ?? {},
    createdAt: r.created_at,
  };
}

/* ------------------------ comments ------------------------ */

export async function listComments(assessmentId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from("comments")
    .select("*")
    .eq("assessment_id", assessmentId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as CommentRow[]).map(mapComment);
}

export async function createComment(input: {
  assessmentId: string;
  entityType: EntityType;
  entityId: string;
  body: string;
  mentions: string[];
  parentId?: string | null;
  authorId: string;
}): Promise<Comment> {
  const { data, error } = await supabase
    .from("comments")
    .insert({
      assessment_id: input.assessmentId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      body: input.body,
      mentions: input.mentions,
      parent_id: input.parentId ?? null,
      author_id: input.authorId,
    })
    .select("*")
    .single();
  if (error) throw error;
  return mapComment(data as CommentRow);
}

export async function updateComment(id: string, patch: { body?: string }): Promise<void> {
  const { error } = await supabase.from("comments").update(patch).eq("id", id);
  if (error) throw error;
}

export async function setCommentResolved(
  id: string,
  resolved: boolean,
  userId: string,
): Promise<void> {
  const { error } = await supabase
    .from("comments")
    .update({
      resolved,
      resolved_by: resolved ? userId : null,
      resolved_at: resolved ? new Date().toISOString() : null,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteComment(id: string): Promise<void> {
  const { error } = await supabase.from("comments").delete().eq("id", id);
  if (error) throw error;
}

/* ------------------------ reviews ------------------------ */

export async function listReviewRequests(assessmentId: string): Promise<ReviewRequest[]> {
  const { data, error } = await supabase
    .from("review_requests")
    .select("*")
    .eq("assessment_id", assessmentId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ReviewRow[]).map(mapReview);
}

export async function listMyReviewQueue(userId: string): Promise<ReviewRequest[]> {
  const { data, error } = await supabase
    .from("review_requests")
    .select("*")
    .eq("reviewer_id", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ReviewRow[]).map(mapReview);
}

export async function createReviewRequest(input: {
  assessmentId: string;
  requestedBy: string;
  reviewerId: string;
  note?: string;
}): Promise<ReviewRequest> {
  const { data, error } = await supabase
    .from("review_requests")
    .insert({
      assessment_id: input.assessmentId,
      requested_by: input.requestedBy,
      reviewer_id: input.reviewerId,
      request_note: input.note ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return mapReview(data as ReviewRow);
}

export async function decideReview(
  id: string,
  status: Exclude<ReviewStatus, "pending">,
  note?: string,
): Promise<void> {
  const { error } = await supabase
    .from("review_requests")
    .update({
      status,
      decision_note: note ?? null,
      decided_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

/* ------------------------ notifications ------------------------ */

export async function listNotifications(userId: string, limit = 50): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as NotifRow[]).map(mapNotif);
}

export async function createNotification(input: {
  userId: string;
  kind: string;
  title: string;
  body?: string;
  link?: string;
  entityType?: string;
  entityId?: string;
}): Promise<void> {
  const { error } = await supabase.from("notifications").insert({
    user_id: input.userId,
    kind: input.kind,
    title: input.title,
    body: input.body ?? null,
    link: input.link ?? null,
    entity_type: input.entityType ?? null,
    entity_id: input.entityId ?? null,
  });
  // Silently ignore RLS denials so a missing sharing relationship never
  // breaks the primary user action; still surface unexpected errors.
  if (error && error.code !== "42501") throw error;
}

export async function markNotificationRead(id: string, read: boolean): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: read ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) throw error;
}

/* ------------------------ audit log ------------------------ */

export async function listAudit(
  opts: { assessmentId?: string; limit?: number } = {},
): Promise<AuditEntry[]> {
  let q = supabase.from("audit_log").select("*").order("created_at", { ascending: false });
  if (opts.assessmentId) q = q.eq("assessment_id", opts.assessmentId);
  q = q.limit(opts.limit ?? 100);
  const { data, error } = await q;
  if (error) throw error;
  return (data as AuditRow[]).map(mapAudit);
}

export async function recordAudit(input: {
  actorId: string;
  action: string;
  assessmentId?: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await supabase.from("audit_log").insert({
    actor_id: input.actorId,
    action: input.action,
    assessment_id: input.assessmentId ?? null,
    entity_type: input.entityType ?? null,
    entity_id: input.entityId ?? null,
    metadata: (input.metadata ?? {}) as Record<string, unknown>,
  });
  if (error) console.warn("[audit] insert failed", error);
}

/* ------------------------ user directory ------------------------ */

export async function listUsers(): Promise<UserSummary[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, display_name, avatar_url")
    .order("display_name", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    email: (r.email as string | null) ?? null,
    displayName: (r.display_name as string | null) ?? null,
    avatarUrl: (r.avatar_url as string | null) ?? null,
  }));
}
