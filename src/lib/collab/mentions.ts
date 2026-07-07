/**
 * Shared helpers for @mentions in comment bodies. Kept dependency-free so
 * the unit tests can exercise them without pulling in React or Supabase.
 */

export const MENTION_RE = /@([A-Za-z0-9_.-]+)/g;

export interface MentionUser {
  id: string;
}

/**
 * Extract mentioned handles from a body string.
 * Deduplicates and preserves order of first occurrence.
 */
export function extractMentionHandles(body: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of body.matchAll(MENTION_RE)) {
    const handle = m[1];
    if (!seen.has(handle)) {
      seen.add(handle);
      out.push(handle);
    }
  }
  return out;
}

/**
 * Resolve mention handles to user ids using the supplied lookup.
 * Handles that don't resolve are dropped.
 */
export function resolveMentionIds<U extends MentionUser>(
  body: string,
  resolve: (handle: string) => U | undefined,
): string[] {
  const ids = new Set<string>();
  for (const handle of extractMentionHandles(body)) {
    const u = resolve(handle);
    if (u) ids.add(u.id);
  }
  return [...ids];
}
