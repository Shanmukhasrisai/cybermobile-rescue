/**
 * Client-side RBAC helpers.
 *
 * Authoritative permission checks live in Postgres RLS + the `has_role`
 * security-definer function. These helpers exist so the UI can hide or
 * disable controls the user has no permission to use — they must never be
 * relied on as a security boundary.
 */

export type AppRole = "admin" | "tester" | "viewer";

export const ROLES: readonly AppRole[] = ["admin", "tester", "viewer"];

const ROLE_RANK: Record<AppRole, number> = {
  admin: 3,
  tester: 2,
  viewer: 1,
};

export function isRole(value: unknown): value is AppRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Highest privilege from a role set (undefined when empty). */
export function highestRole(roles: readonly AppRole[]): AppRole | undefined {
  if (roles.length === 0) return undefined;
  return [...roles].sort((a, b) => ROLE_RANK[b] - ROLE_RANK[a])[0];
}

export function hasAtLeast(roles: readonly AppRole[], minimum: AppRole): boolean {
  const top = highestRole(roles);
  if (!top) return false;
  return ROLE_RANK[top] >= ROLE_RANK[minimum];
}

export function isAdmin(roles: readonly AppRole[]): boolean {
  return roles.includes("admin");
}

export type Action =
  | "assessment:read"
  | "assessment:write"
  | "assessment:delete"
  | "finding:write"
  | "evidence:upload"
  | "evidence:delete"
  | "review:approve"
  | "user:manage";

const ACTION_MIN: Record<Action, AppRole> = {
  "assessment:read": "viewer",
  "assessment:write": "tester",
  "assessment:delete": "admin",
  "finding:write": "tester",
  "evidence:upload": "tester",
  "evidence:delete": "admin",
  "review:approve": "tester",
  "user:manage": "admin",
};

export function can(roles: readonly AppRole[], action: Action): boolean {
  return hasAtLeast(roles, ACTION_MIN[action]);
}

/**
 * Returns true when the current user is either the resource owner or an admin.
 * Ownership is the primary RLS predicate for most tables in this app.
 */
export function ownsOrAdmin(
  roles: readonly AppRole[],
  ownerId: string | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  if (!currentUserId) return false;
  if (ownerId && ownerId === currentUserId) return true;
  return isAdmin(roles);
}
