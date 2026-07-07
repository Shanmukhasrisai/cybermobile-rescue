import { describe, it, expect } from "vitest";
import { extractMentionHandles, resolveMentionIds } from "@/lib/collab/mentions";

describe("collab/mentions", () => {
  it("extracts unique handles in order of first occurrence", () => {
    expect(extractMentionHandles("hey @alice and @bob and @alice again")).toEqual([
      "alice",
      "bob",
    ]);
  });

  it("returns empty for text without mentions", () => {
    expect(extractMentionHandles("no mentions here")).toEqual([]);
  });

  it("supports underscores, dots, dashes in handles", () => {
    expect(extractMentionHandles("cc @jane.doe @user_1 @tester-2")).toEqual([
      "jane.doe",
      "user_1",
      "tester-2",
    ]);
  });

  it("resolveMentionIds drops unknown handles and returns unique ids", () => {
    const dir: Record<string, { id: string }> = {
      alice: { id: "u-1" },
      bob: { id: "u-2" },
    };
    const ids = resolveMentionIds("hi @alice @unknown @bob @alice", (h) => dir[h]);
    expect(ids.sort()).toEqual(["u-1", "u-2"]);
  });
});
