import { createFileRoute, Link } from "@tanstack/react-router";
import { useSession } from "@/lib/backend/session";
import { useNotifications } from "@/lib/collab/hooks";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications · CyberMobilePenTest" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { session, ready } = useSession();
  const { items, unread, setRead, markAll, loading } = useNotifications();

  if (ready && !session) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <h2 className="text-xl font-semibold">Sign in required</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Notifications are personal. Sign in to view yours.
        </p>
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
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-8">
      <header className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {unread} unread of {items.length} total
          </p>
        </div>
        <button
          onClick={() => void markAll()}
          disabled={unread === 0}
          className="rounded-md border border-input px-3 py-1.5 text-sm disabled:opacity-50"
        >
          Mark all read
        </button>
      </header>

      {loading && <p className="text-xs text-muted-foreground">Loading…</p>}

      {items.length === 0 && !loading ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          You're all caught up.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li
              key={n.id}
              className={`rounded-lg border border-border p-4 ${n.readAt ? "bg-card" : "bg-primary/5"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{n.title}</p>
                  {n.body && (
                    <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>
                  )}
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {n.kind} · {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 text-xs">
                  {n.link && (
                    <a href={n.link} className="text-primary hover:underline">
                      Open
                    </a>
                  )}
                  <button
                    onClick={() => void setRead(n.id, !n.readAt)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {n.readAt ? "Mark unread" : "Mark read"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
