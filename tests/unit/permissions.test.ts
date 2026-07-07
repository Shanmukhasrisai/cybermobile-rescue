import { describe, it, expect } from "vitest";
import {
  can,
  hasAtLeast,
  highestRole,
  isAdmin,
  isRole,
  ownsOrAdmin,
} from "@/lib/auth/permissions";

describe("permissions", () => {
  describe("isRole", () => {
    it.each(["admin", "tester", "viewer"])("accepts %s", (r) => {
      expect(isRole(r)).toBe(true);
    });
    it.each(["superuser", "", null, 42])("rejects %p", (r) => {
      expect(isRole(r)).toBe(false);
    });
  });

  describe("highestRole", () => {
    it("returns undefined for no roles", () => {
      expect(highestRole([])).toBeUndefined();
    });
    it("picks the strongest role", () => {
      expect(highestRole(["viewer", "tester"])).toBe("tester");
      expect(highestRole(["tester", "admin", "viewer"])).toBe("admin");
    });
  });

  describe("hasAtLeast", () => {
    it("respects role hierarchy", () => {
      expect(hasAtLeast(["admin"], "viewer")).toBe(true);
      expect(hasAtLeast(["tester"], "admin")).toBe(false);
      expect(hasAtLeast(["viewer"], "tester")).toBe(false);
      expect(hasAtLeast([], "viewer")).toBe(false);
    });
  });

  describe("can", () => {
    it("gates admin-only actions", () => {
      expect(can(["admin"], "assessment:delete")).toBe(true);
      expect(can(["tester"], "assessment:delete")).toBe(false);
      expect(can(["tester"], "evidence:delete")).toBe(false);
      expect(can(["admin"], "user:manage")).toBe(true);
    });
    it("allows testers to write and upload", () => {
      expect(can(["tester"], "assessment:write")).toBe(true);
      expect(can(["tester"], "evidence:upload")).toBe(true);
      expect(can(["tester"], "finding:write")).toBe(true);
    });
    it("allows viewers to read only", () => {
      expect(can(["viewer"], "assessment:read")).toBe(true);
      expect(can(["viewer"], "assessment:write")).toBe(false);
    });
  });

  describe("ownsOrAdmin", () => {
    it("returns true when user owns the resource", () => {
      expect(ownsOrAdmin(["viewer"], "u1", "u1")).toBe(true);
    });
    it("returns true for admins regardless of ownership", () => {
      expect(ownsOrAdmin(["admin"], "someone-else", "u1")).toBe(true);
    });
    it("returns false when unauthenticated", () => {
      expect(ownsOrAdmin(["admin"], "u1", null)).toBe(false);
    });
    it("returns false for non-owner non-admin", () => {
      expect(ownsOrAdmin(["tester"], "u1", "u2")).toBe(false);
    });
  });

  it("isAdmin only true when admin role present", () => {
    expect(isAdmin(["admin", "tester"])).toBe(true);
    expect(isAdmin(["tester"])).toBe(false);
  });
});
