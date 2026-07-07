import { useAuditLog, useUserDirectory, displayNameOf } from "@/lib/collab/hooks";

const ACTION_LABEL: Record<string, string> = {
  "comment.create": "commented",
  "comment.delete": "deleted a comment",
  "comment.resolve": "resolved a thread",
  "comment.reopen": "reopened a thread",
  "review.request": "requested a review",
  "review.approved": "approved the assessment",
  "review.changes_requested": "requested changes",
  "review.cancelled": "cancelled a review",
};

export function ActivityFeed({
  assessmentId,
  compact,
}: {
  assessmentId?: string;
  compact?: boolean;
}) {
  const { items, loading } = useAuditLog(assessmentId);
  const { byId } = useUserDirectory();

  if (loading) return <p className="text-xs text-muted-foreground">Loading activity…</p>;
  if (items.length === 0)
    return <p className="text-xs text-muted-foreground">No activity recorded yet.</p>;

  return (
    <ol className="space-y-2">
      {items.map((e) => {
        const actor = e.actorId ? byId.get(e.actorId) : undefined;
        return (
          <li
            key={e.id}
            className="flex items-start gap-3 rounded-md border border-border bg-card px-3 py-2 text-xs"
          >
            <div className="mt-0.5 h-2 w-2 rounded-full bg-primary/70" />
            <div className="flex-1">
              <p>
                <span className="font-semibold">{displayNameOf(actor)}</span>{" "}
                <span className="text-muted-foreground">
                  {ACTION_LABEL[e.action] ?? e.action}
                </span>
                {!compact && e.entityType && (
                  <span className="ml-1 text-muted-foreground">on {e.entityType}</span>
                )}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {new Date(e.createdAt).toLocaleString()}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
