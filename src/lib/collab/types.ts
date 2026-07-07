export type EntityType = "assessment" | "finding";

export type ReviewStatus = "pending" | "approved" | "changes_requested" | "cancelled";

export interface UserSummary {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface Comment {
  id: string;
  assessmentId: string;
  entityType: EntityType;
  entityId: string;
  parentId: string | null;
  authorId: string;
  body: string;
  mentions: string[];
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewRequest {
  id: string;
  assessmentId: string;
  requestedBy: string;
  reviewerId: string;
  status: ReviewStatus;
  requestNote: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  assessmentId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}
