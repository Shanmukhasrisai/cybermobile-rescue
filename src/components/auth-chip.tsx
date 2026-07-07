import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/backend/session";
import { runOneTimeMigration, type MigrationSummary } from "@/lib/backend/migrate";

/**
 * Header session chip: sign-in link when signed out, user menu + sign-out when signed in.
 * Also drives the one-time localStorage → Cloud migration on first sign-in.
 */
export function AuthChip() {
  const { session, ready } = useSession();
  const [migration, setMigration] = useState<{
    status: "idle" | "running" | "done" | "failed";
    summary?: MigrationSummary;
    error?: string;
  }>({ status: "idle" });

  useEffect(() => {
    if (!ready || !session) return;
    setMigration((m) => (m.status === "idle" ? { status: "running" } : m));
    runOneTimeMigration(session.user.id)
      .then((summary) => setMigration({ status: "done", summary: summary ?? undefined }))
      .catch((err) => setMigration({ status: "failed", error: String(err?.message ?? err) }));
  }, [ready, session]);

  if (!ready) {
    return <span className="text-xs text-muted-foreground">…</span>;
  }

  if (!session) {
    return (
      <Link
        to="/auth"
        className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
      >
        Sign in
      </Link>
    );
  }

  const label =
    (session.user.user_metadata?.display_name as string | undefined) ??
    session.user.email ??
    "Signed in";

  return (
    <div className="flex items-center gap-2">
      {migration.status === "running" && (
        <span className="text-[10px] text-muted-foreground">Migrating local data…</span>
      )}
      {migration.status === "done" && migration.summary && (
        <span className="text-[10px] text-emerald-500">
          Imported {migration.summary.projects} projects · {migration.summary.assessments}{" "}
          assessments
        </span>
      )}
      {migration.status === "failed" && (
        <span className="text-[10px] text-destructive" title={migration.error}>
          Migration failed — local data preserved
        </span>
      )}
      <span className="hidden text-xs text-muted-foreground sm:inline">{label}</span>
      <button
        type="button"
        onClick={() => {
          void supabase.auth.signOut();
        }}
        className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
      >
        Sign out
      </button>
    </div>
  );
}
