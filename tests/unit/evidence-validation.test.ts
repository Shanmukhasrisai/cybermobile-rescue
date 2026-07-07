import { describe, it, expect } from "vitest";
import {
  inferCategory,
  validateFile,
  formatBytes,
  MAX_UPLOAD_BYTES,
} from "@/lib/evidence/types";

function mkFile(name: string, type: string, size: number): File {
  const blob = new Blob([new Uint8Array(size)], { type });
  return new File([blob], name, { type });
}

describe("evidence/types", () => {
  describe("inferCategory", () => {
    it("detects screenshots by MIME", () => {
      expect(inferCategory(mkFile("a.png", "image/png", 10))).toBe("screenshot");
    });
    it("detects APK/IPA by extension", () => {
      expect(inferCategory(mkFile("app.apk", "", 10))).toBe("apk");
      expect(inferCategory(mkFile("app.ipa", "", 10))).toBe("ipa");
    });
    it("detects reports/pcaps/logs/archives", () => {
      expect(inferCategory(mkFile("x.pdf", "", 1))).toBe("report");
      expect(inferCategory(mkFile("x.pcap", "", 1))).toBe("pcap");
      expect(inferCategory(mkFile("x.log", "", 1))).toBe("log");
      expect(inferCategory(mkFile("x.zip", "", 1))).toBe("archive");
    });
    it("falls back to other", () => {
      expect(inferCategory(mkFile("weird.xyz", "application/x-thing", 1))).toBe("other");
    });
  });

  describe("validateFile", () => {
    it("rejects empty files", () => {
      const res = validateFile(mkFile("a.png", "image/png", 0), "screenshot");
      expect(res.ok).toBe(false);
    });
    it("rejects files above size limit", () => {
      // fake a large file without allocating memory
      const f = { name: "big.zip", type: "application/zip", size: MAX_UPLOAD_BYTES + 1 } as File;
      const res = validateFile(f, "archive");
      expect(res.ok).toBe(false);
    });
    it("rejects mismatched MIME for category", () => {
      const res = validateFile(mkFile("a.txt", "text/plain", 5), "report");
      expect(res.ok).toBe(false);
    });
    it("accepts a valid PDF report", () => {
      const res = validateFile(mkFile("r.pdf", "application/pdf", 5), "report");
      expect(res.ok).toBe(true);
    });
  });

  describe("formatBytes", () => {
    it.each([
      [0, "0 B"],
      [512, "512 B"],
      [2048, "2.0 KB"],
      [5 * 1024 * 1024, "5.0 MB"],
      [3 * 1024 * 1024 * 1024, "3.00 GB"],
    ])("formats %i bytes", (input, expected) => {
      expect(formatBytes(input)).toBe(expected);
    });
  });
});
