import { createFileRoute, Link } from "@tanstack/react-router";
import { useSession } from "@/lib/backend/session";
import { ActivityFeed } from "@/components/collab/activity-feed";
import { useMyReviewQueue, useUserDirectory, displayNameOf } from "@/lib/collab/hooks";

export const Route = createFileRoute("/activity")({
  head: () => ({
    meta: [
      { title: "Activity & audit log · CyberMobilePenTest" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ActivityPage,
});

function ActivityPage() {
  const { session, ready } = useSession();
  const queue = useMyReviewQueue();
  const { byId } = useUserDirectory();

  if (ready && !session) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <h2 className="text-xl font-semibold">Sign in required</h2>
        <Link
          to="/auth"
          className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Sign in
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-8">
      <header className="border-b border-border pb-4">
        <h1 className="text-2xl font-semibold">Activity & audit log</h1>
        <p className="text-sm text-muted-foreground">
          Cross-assessment record of comments, reviews, and workflow actions.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Your review queue
        </h2>
        {queue.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing awaiting your review.</p>
        ) : (
          <ul className="space-y-2">
            {queue.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-lg border border-border bg-card p-3 text-sm"
              >
                <div>
                  <p className="font-medium">Assessment {r.assessmentId}</p>
                  <p className="text-xs text-muted-foreground">
                    Requested by {displayNameOf(byId.get(r.requestedBy))} ·{" "}
                    {new Date(r.createdAt).toLocaleString()}
                  </p>
                </div>
                <Link
                  to="/assessments/$id"
                  params={{ id: r.assessmentId }}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                >
                  Review
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Recent activity
        </h2>
        <ActivityFeed />
      </section>
    </main>
  );
}
