import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useSession } from "@/lib/backend/session";
import { useNotifications } from "@/lib/collab/hooks";

export function NotificationsBell() {
  const { session } = useSession();
  const { items, unread, setRead, markAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  if (!session) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={`Notifications (${unread} unread)`}
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-md border border-input bg-background px-2 py-1.5 text-xs font-medium hover:bg-accent"
      >
        <span aria-hidden>🔔</span>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg border border-border bg-card shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs font-semibold">Notifications</span>
            <div className="flex gap-2 text-[10px]">
              <button
                onClick={() => void markAll()}
                className="text-muted-foreground hover:text-foreground"
              >
                Mark all read
              </button>
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                View all
              </Link>
            </div>
          </div>
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {items.length === 0 ? (
              <li className="p-4 text-center text-xs text-muted-foreground">
                You're all caught up.
              </li>
            ) : (
              items.slice(0, 10).map((n) => (
                <li key={n.id} className={n.readAt ? "" : "bg-primary/5"}>
                  <a
                    href={n.link ?? "#"}
                    onClick={() => {
                      if (!n.readAt) void setRead(n.id, true);
                      setOpen(false);
                    }}
                    className="block px-3 py-2 hover:bg-accent/50"
                  >
                    <p className="text-xs font-medium">{n.title}</p>
                    {n.body && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                        {n.body}
                      </p>
                    )}
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </a>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
