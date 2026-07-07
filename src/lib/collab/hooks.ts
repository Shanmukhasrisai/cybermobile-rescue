import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/backend/session";
import {
  createComment,
  createNotification,
  createReviewRequest,
  decideReview,
  deleteComment,
  listAudit,
  listComments,
  listMyReviewQueue,
  listNotifications,
  listReviewRequests,
  listUsers,
  markAllNotificationsRead,
  markNotificationRead,
  recordAudit,
  setCommentResolved,
  updateComment,
} from "./api";
import type {
  AuditEntry,
  Comment,
  EntityType,
  Notification,
  ReviewRequest,
  ReviewStatus,
  UserSummary,
} from "./types";

/* ------------ user directory (cached module-scope) ------------ */

let userCache: Promise<UserSummary[]> | null = null;
let userCacheAt = 0;
const USER_TTL_MS = 60_000;

export function useUserDirectory(): {
  users: UserSummary[];
  byId: Map<string, UserSummary>;
  resolve: (handle: string) => UserSummary | undefined;
} {
  const [users, setUsers] = useState<UserSummary[]>([]);
  useEffect(() => {
    let alive = true;
    if (!userCache || Date.now() - userCacheAt > USER_TTL_MS) {
      userCache = listUsers().catch(() => []);
      userCacheAt = Date.now();
    }
    userCache.then((u) => {
      if (alive) setUsers(u);
    });
    return () => {
      alive = false;
    };
  }, []);
  const byId = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const resolve = useCallback(
    (handle: string) => {
      const h = handle.trim().toLowerCase();
      return users.find(
        (u) =>
          (u.displayName ?? "").toLowerCase() === h ||
          (u.email ?? "").toLowerCase().startsWith(`${h}@`) ||
          (u.email ?? "").toLowerCase() === h,
      );
    },
    [users],
  );
  return { users, byId, resolve };
}

export function displayNameOf(u: UserSummary | undefined | null): string {
  if (!u) return "Unknown";
  return u.displayName || (u.email ? u.email.split("@")[0] : u.id.slice(0, 8));
}

/* ------------ comments ------------ */

export function useComments(assessmentId: string | undefined) {
  const { session } = useSession();
  const [items, setItems] = useState<Comment[]>([]);
  const [loading, setLoading] = useState<boolean>(!!assessmentId);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!assessmentId) return;
    setLoading(true);
    try {
      setItems(await listComments(assessmentId));
      setError(null);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  // realtime subscription to keep threads live
  useEffect(() => {
    if (!assessmentId) return;
    const channel = supabase
      .channel(`comments:${assessmentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "comments",
          filter: `assessment_id=eq.${assessmentId}`,
        },
        () => {
          void load();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [assessmentId, load]);

  const add = useCallback(
    async (input: {
      entityType: EntityType;
      entityId: string;
      body: string;
      mentions: string[];
      parentId?: string | null;
    }) => {
      if (!session || !assessmentId) throw new Error("Sign in required");
      const c = await createComment({
        assessmentId,
        authorId: session.user.id,
        ...input,
      });
      setItems((prev) => [...prev, c]);
      await recordAudit({
        actorId: session.user.id,
        action: "comment.create",
        assessmentId,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: { commentId: c.id, mentions: input.mentions },
      });
      // fan-out notifications to mentioned users
      await Promise.all(
        input.mentions
          .filter((uid) => uid !== session.user.id)
          .map((uid) =>
            createNotification({
              userId: uid,
              kind: "mention",
              title: "You were mentioned in a comment",
              body: input.body.slice(0, 200),
              link: `/assessments/${assessmentId}`,
              entityType: input.entityType,
              entityId: input.entityId,
            }),
          ),
      );
      return c;
    },
    [assessmentId, session],
  );

  const edit = useCallback(
    async (id: string, body: string) => {
      await updateComment(id, { body });
      setItems((prev) => prev.map((c) => (c.id === id ? { ...c, body } : c)));
    },
    [],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteComment(id);
      setItems((prev) => prev.filter((c) => c.id !== id));
      if (session && assessmentId) {
        await recordAudit({
          actorId: session.user.id,
          action: "comment.delete",
          assessmentId,
          metadata: { commentId: id },
        });
      }
    },
    [assessmentId, session],
  );

  const resolve = useCallback(
    async (id: string, resolved: boolean) => {
      if (!session) throw new Error("Sign in required");
      await setCommentResolved(id, resolved, session.user.id);
      setItems((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                resolved,
                resolvedBy: resolved ? session.user.id : null,
                resolvedAt: resolved ? new Date().toISOString() : null,
              }
            : c,
        ),
      );
      if (assessmentId) {
        await recordAudit({
          actorId: session.user.id,
          action: resolved ? "comment.resolve" : "comment.reopen",
          assessmentId,
          metadata: { commentId: id },
        });
      }
    },
    [assessmentId, session],
  );

  return { items, loading, error, add, edit, remove, resolve, reload: load };
}

/* ------------ review requests ------------ */

export function useReviewRequests(assessmentId: string | undefined) {
  const { session } = useSession();
  const [items, setItems] = useState<ReviewRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(!!assessmentId);

  const load = useCallback(async () => {
    if (!assessmentId) return;
    setLoading(true);
    try {
      setItems(await listReviewRequests(assessmentId));
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const request = useCallback(
    async (reviewerId: string, note?: string) => {
      if (!session || !assessmentId) throw new Error("Sign in required");
      const r = await createReviewRequest({
        assessmentId,
        requestedBy: session.user.id,
        reviewerId,
        note,
      });
      setItems((prev) => [r, ...prev]);
      await recordAudit({
        actorId: session.user.id,
        action: "review.request",
        assessmentId,
        metadata: { reviewId: r.id, reviewerId },
      });
      await createNotification({
        userId: reviewerId,
        kind: "review_request",
        title: "Review requested",
        body: note?.slice(0, 200),
        link: `/assessments/${assessmentId}`,
        entityType: "assessment",
        entityId: assessmentId,
      });
      return r;
    },
    [assessmentId, session],
  );

  const decide = useCallback(
    async (id: string, status: Exclude<ReviewStatus, "pending">, note?: string) => {
      if (!session || !assessmentId) throw new Error("Sign in required");
      await decideReview(id, status, note);
      const target = items.find((r) => r.id === id);
      setItems((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, status, decisionNote: note ?? null, decidedAt: new Date().toISOString() }
            : r,
        ),
      );
      await recordAudit({
        actorId: session.user.id,
        action: `review.${status}`,
        assessmentId,
        metadata: { reviewId: id },
      });
      if (target) {
        await createNotification({
          userId: target.requestedBy,
          kind: "review_decision",
          title: `Review ${status.replace("_", " ")}`,
          body: note?.slice(0, 200),
          link: `/assessments/${assessmentId}`,
          entityType: "assessment",
          entityId: assessmentId,
        });
      }
    },
    [assessmentId, items, session],
  );

  return { items, loading, request, decide, reload: load };
}

export function useMyReviewQueue() {
  const { session } = useSession();
  const [items, setItems] = useState<ReviewRequest[]>([]);
  useEffect(() => {
    if (!session) {
      setItems([]);
      return;
    }
    void listMyReviewQueue(session.user.id).then(setItems).catch(() => setItems([]));
  }, [session]);
  return items;
}

/* ------------ notifications ------------ */

export function useNotifications() {
  const { session } = useSession();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const pollRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      setItems(await listNotifications(session.user.id));
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel(`notifications:${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${session.user.id}`,
        },
        () => {
          void load();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session, load]);

  // polling fallback (30s)
  useEffect(() => {
    if (!session) return;
    pollRef.current = window.setInterval(() => void load(), 30_000);
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, [session, load]);

  const unread = useMemo(() => items.filter((n) => !n.readAt).length, [items]);

  const setRead = useCallback(async (id: string, read: boolean) => {
    await markNotificationRead(id, read);
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: read ? new Date().toISOString() : null } : n)),
    );
  }, []);

  const markAll = useCallback(async () => {
    if (!session) return;
    await markAllNotificationsRead(session.user.id);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  }, [session]);

  return { items, unread, loading, setRead, markAll, reload: load };
}

/* ------------ audit / activity ------------ */

export function useAuditLog(assessmentId?: string) {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listAudit({ assessmentId, limit: 200 }));
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);
  useEffect(() => {
    void load();
  }, [load]);
  return { items, loading, reload: load };
}
