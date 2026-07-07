import { describe, it, expect } from "vitest";
import { sha256Hex, sha256HexFromArrayBuffer } from "@/lib/evidence/hash";

describe("evidence/hash", () => {
  it("computes the known SHA-256 of an empty blob", async () => {
    const hash = await sha256Hex(new Blob([]));
    expect(hash).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("computes the SHA-256 of 'abc'", async () => {
    const buf = new TextEncoder().encode("abc").buffer;
    const hash = await sha256HexFromArrayBuffer(buf);
    expect(hash).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("produces the same hash for the same content across calls", async () => {
    const a = await sha256Hex(new Blob(["hello"]));
    const b = await sha256Hex(new Blob(["hello"]));
    expect(a).toBe(b);
  });
});
