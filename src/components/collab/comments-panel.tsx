import { useMemo, useState } from "react";
import { useSession } from "@/lib/backend/session";
import { useComments, useUserDirectory, displayNameOf } from "@/lib/collab/hooks";
import type { Comment, EntityType, UserSummary } from "@/lib/collab/types";

interface Props {
  assessmentId: string;
  entityType: EntityType;
  entityId: string;
  title?: string;
  compact?: boolean;
}

const MENTION_RE = /@([A-Za-z0-9_.\-]+)/g;

/**
 * Reusable comment thread for either the whole assessment or a specific finding.
 * Supports @mentions (resolved against the user directory), threaded replies,
 * resolve/reopen, and edit/delete for the author.
 */
export function CommentsPanel({ assessmentId, entityType, entityId, title, compact }: Props) {
  const { session } = useSession();
  const { items, loading, error, add, edit, remove, resolve } = useComments(assessmentId);
  const { users, byId, resolve: resolveHandle } = useUserDirectory();
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const scoped = useMemo(
    () => items.filter((c) => c.entityType === entityType && c.entityId === entityId),
    [items, entityType, entityId],
  );
  const roots = scoped.filter((c) => !c.parentId);
  const childrenOf = (id: string) => scoped.filter((c) => c.parentId === id);

  async function submit() {
    const trimmed = body.trim();
    if (!trimmed || !session) return;
    const mentions = extractMentionIds(trimmed, resolveHandle);
    setBusy(true);
    try {
      await add({ entityType, entityId, body: trimmed, mentions, parentId: replyTo });
      setBody("");
      setReplyTo(null);
    } catch (e) {
      alert(`Failed to post comment: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return (
      <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
        Sign in to view and post comments.
      </div>
    );
  }

  return (
    <section className={compact ? "space-y-3" : "space-y-4"}>
      {title && <h3 className="text-sm font-semibold">{title}</h3>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {loading && <p className="text-xs text-muted-foreground">Loading…</p>}

      {roots.length === 0 && !loading && (
        <p className="text-xs text-muted-foreground">No comments yet.</p>
      )}

      <ul className="space-y-3">
        {roots.map((c) => (
          <CommentItem
            key={c.id}
            comment={c}
            replies={childrenOf(c.id)}
            byId={byId}
            currentUserId={session.user.id}
            onReply={() => setReplyTo(c.id)}
            onResolve={(r) => resolve(c.id, r)}
            onEdit={edit}
            onDelete={remove}
          />
        ))}
      </ul>

      <div className="rounded-lg border border-border bg-card p-3">
        {replyTo && (
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>Replying to thread</span>
            <button onClick={() => setReplyTo(null)} className="hover:text-foreground">
              cancel
            </button>
          </div>
        )}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={compact ? 2 : 3}
          placeholder={`Write a comment… use @name to mention (${users.length} users)`}
          className="w-full resize-y rounded-md border border-input bg-background p-2 text-sm"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[10px] text-muted-foreground">
            Mentions notify recipients you share an assessment with.
          </span>
          <button
            onClick={submit}
            disabled={!body.trim() || busy}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Posting…" : replyTo ? "Reply" : "Post"}
          </button>
        </div>
      </div>
    </section>
  );
}

function CommentItem({
  comment,
  replies,
  byId,
  currentUserId,
  onReply,
  onResolve,
  onEdit,
  onDelete,
}: {
  comment: Comment;
  replies: Comment[];
  byId: Map<string, UserSummary>;
  currentUserId: string;
  onReply: () => void;
  onResolve: (resolved: boolean) => void;
  onEdit: (id: string, body: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const author = byId.get(comment.authorId);
  const isAuthor = comment.authorId === currentUserId;

  return (
    <li
      className={`rounded-lg border p-3 ${
        comment.resolved
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-border bg-card"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs">
            <span className="font-semibold">{displayNameOf(author)}</span>
            <span className="ml-2 text-muted-foreground">
              {new Date(comment.createdAt).toLocaleString()}
            </span>
            {comment.resolved && (
              <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                resolved
              </span>
            )}
          </p>
          {editing ? (
            <div className="mt-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-background p-2 text-sm"
              />
              <div className="mt-1 flex gap-2">
                <button
                  onClick={async () => {
                    await onEdit(comment.id, draft.trim());
                    setEditing(false);
                  }}
                  className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground"
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setDraft(comment.body);
                    setEditing(false);
                  }}
                  className="text-xs text-muted-foreground"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-1 whitespace-pre-wrap text-sm">{renderWithMentions(comment.body)}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 text-[11px]">
          <button onClick={onReply} className="text-muted-foreground hover:text-foreground">
            Reply
          </button>
          <button
            onClick={() => onResolve(!comment.resolved)}
            className="text-muted-foreground hover:text-foreground"
          >
            {comment.resolved ? "Reopen" : "Resolve"}
          </button>
          {isAuthor && !editing && (
            <>
              <button
                onClick={() => setEditing(true)}
                className="text-muted-foreground hover:text-foreground"
              >
                Edit
              </button>
              <button
                onClick={() => {
                  if (confirm("Delete this comment?")) void onDelete(comment.id);
                }}
                className="text-destructive hover:opacity-80"
              >
                Delete
              </button>
            </>
          )}
        </div>
      </div>

      {replies.length > 0 && (
        <ul className="mt-3 space-y-2 border-l border-border/60 pl-3">
          {replies.map((r) => {
            const rAuthor = byId.get(r.authorId);
            return (
              <li key={r.id} className="text-sm">
                <p className="text-[11px]">
                  <span className="font-semibold">{displayNameOf(rAuthor)}</span>
                  <span className="ml-2 text-muted-foreground">
                    {new Date(r.createdAt).toLocaleString()}
                  </span>
                </p>
                <p className="whitespace-pre-wrap">{renderWithMentions(r.body)}</p>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function renderWithMentions(body: string) {
  const parts: (string | { mention: string })[] = [];
  let last = 0;
  for (const m of body.matchAll(MENTION_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(body.slice(last, idx));
    parts.push({ mention: m[1] });
    last = idx + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return parts.map((p, i) =>
    typeof p === "string" ? (
      <span key={i}>{p}</span>
    ) : (
      <span key={i} className="rounded bg-primary/15 px-1 font-medium text-primary">
        @{p.mention}
      </span>
    ),
  );
}

function extractMentionIds(
  body: string,
  resolve: (handle: string) => UserSummary | undefined,
): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(MENTION_RE)) {
    const u = resolve(m[1]);
    if (u) ids.add(u.id);
  }
  return [...ids];
}
