import { useMemo, useState } from "react";
import { useSession } from "@/lib/backend/session";
import { useReviewRequests, useUserDirectory, displayNameOf } from "@/lib/collab/hooks";
import type { ReviewStatus } from "@/lib/collab/types";

const STATUS_STYLE: Record<ReviewStatus, string> = {
  pending: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  approved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  changes_requested: "bg-orange-500/15 text-orange-300 border-orange-500/40",
  cancelled: "bg-slate-500/15 text-slate-300 border-slate-500/40",
};

export function ReviewPanel({ assessmentId }: { assessmentId: string }) {
  const { session } = useSession();
  const { items, request, decide } = useReviewRequests(assessmentId);
  const { users, byId } = useUserDirectory();

  const [reviewerId, setReviewerId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const otherUsers = useMemo(
    () => users.filter((u) => u.id !== session?.user.id),
    [users, session],
  );

  if (!session) {
    return (
      <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
        Sign in to manage reviews.
      </p>
    );
  }

  async function submit() {
    if (!reviewerId) return;
    setBusy(true);
    try {
      await request(reviewerId, note.trim() || undefined);
      setReviewerId("");
      setNote("");
    } catch (e) {
      alert(`Failed to request review: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-sm font-semibold">Request review</h3>
        <div className="mt-3 grid gap-2 md:grid-cols-[220px_1fr_auto]">
          <select
            value={reviewerId}
            onChange={(e) => setReviewerId(e.target.value)}
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          >
            <option value="">Select reviewer…</option>
            {otherUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {displayNameOf(u)}
              </option>
            ))}
          </select>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note for the reviewer"
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          />
          <button
            onClick={submit}
            disabled={!reviewerId || busy}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy ? "…" : "Request"}
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card">
        <h3 className="border-b border-border px-5 py-3 text-sm font-semibold">Review history</h3>
        {items.length === 0 ? (
          <p className="p-5 text-xs text-muted-foreground">No reviews requested yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((r) => {
              const reviewer = byId.get(r.reviewerId);
              const requester = byId.get(r.requestedBy);
              const isReviewer = r.reviewerId === session.user.id;
              const isRequester = r.requestedBy === session.user.id;
              return (
                <li key={r.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${STATUS_STYLE[r.status]}`}
                    >
                      {r.status.replace("_", " ")}
                    </span>
                    <span className="text-muted-foreground">
                      Reviewer: <span className="text-foreground">{displayNameOf(reviewer)}</span>
                    </span>
                    <span className="text-muted-foreground">
                      Requested by:{" "}
                      <span className="text-foreground">{displayNameOf(requester)}</span>
                    </span>
                    <span className="text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {r.requestNote && (
                    <p className="rounded bg-background/50 p-2 text-xs">{r.requestNote}</p>
                  )}
                  {r.decisionNote && (
                    <p className="rounded bg-background/50 p-2 text-xs">
                      <span className="font-semibold">Decision:</span> {r.decisionNote}
                    </p>
                  )}
                  {r.status === "pending" && (isReviewer || isRequester) && (
                    <ReviewActions
                      isReviewer={isReviewer}
                      onDecide={(status, note) => decide(r.id, status, note)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function ReviewActions({
  isReviewer,
  onDecide,
}: {
  isReviewer: boolean;
  onDecide: (status: Exclude<ReviewStatus, "pending">, note?: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function act(status: Exclude<ReviewStatus, "pending">) {
    setBusy(true);
    try {
      await onDecide(status, note.trim() || undefined);
      setNote("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 border-t border-border pt-2">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Decision note (optional)"
        className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
      />
      <div className="flex flex-wrap gap-2">
        {isReviewer && (
          <>
            <button
              disabled={busy}
              onClick={() => act("approved")}
              className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Approve
            </button>
            <button
              disabled={busy}
              onClick={() => act("changes_requested")}
              className="rounded-md bg-orange-600 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Request changes
            </button>
          </>
        )}
        <button
          disabled={busy}
          onClick={() => act("cancelled")}
          className="rounded-md border border-input px-3 py-1 text-xs disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
