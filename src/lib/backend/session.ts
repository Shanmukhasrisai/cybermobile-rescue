import { useEffect, useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type SessionState = { session: Session | null; ready: boolean };

let state: SessionState = { session: null, ready: false };
const listeners = new Set<() => void>();
let initialized = false;

function emit() {
  listeners.forEach((l) => l());
}

function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  supabase.auth.getSession().then(({ data }) => {
    state = { session: data.session, ready: true };
    emit();
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    state = { session, ready: true };
    emit();
  });
}

export function getCurrentSession(): Session | null {
  return state.session;
}

export function getCurrentUserId(): string | null {
  return state.session?.user.id ?? null;
}

export function subscribeSession(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSession() {
  useEffect(() => {
    init();
  }, []);
  return useSyncExternalStore(
    subscribeSession,
    () => state,
    () => ({ session: null, ready: false }) as SessionState,
  );
}
