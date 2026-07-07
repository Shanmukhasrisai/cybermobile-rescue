export type EvidenceCategory =
  | "screenshot"
  | "apk"
  | "ipa"
  | "pcap"
  | "log"
  | "report"
  | "archive"
  | "other";

export const EVIDENCE_CATEGORIES: EvidenceCategory[] = [
  "screenshot",
  "apk",
  "ipa",
  "pcap",
  "log",
  "report",
  "archive",
  "other",
];

export type VirusScanStatus = "pending" | "clean" | "infected" | "skipped";

export interface EvidenceFile {
  id: string;
  ownerId: string;
  assessmentId: string | null;
  findingId: string | null;
  storagePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  category: EvidenceCategory;
  tags: string[];
  version: number;
  parentId: string | null;
  virusScanStatus: VirusScanStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

// 500 MB per file
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

// MIME allowlist — grouped by category. Screenshot/report also accept generic image/pdf.
export const ALLOWED_MIME: Record<EvidenceCategory, RegExp[]> = {
  screenshot: [/^image\/(png|jpe?g|webp|gif|bmp|heic)$/i],
  apk: [/^application\/vnd\.android\.package-archive$/i, /^application\/octet-stream$/i],
  ipa: [/^application\/octet-stream$/i, /^application\/zip$/i, /^application\/x-ios-app$/i],
  pcap: [/^application\/(vnd\.tcpdump\.)?pcap(ng)?$/i, /^application\/octet-stream$/i],
  log: [/^text\/plain$/i, /^application\/json$/i, /^application\/octet-stream$/i],
  report: [/^application\/pdf$/i],
  archive: [/^application\/(zip|x-zip-compressed|x-7z-compressed|x-tar|gzip)$/i],
  other: [/.*/],
};

export function inferCategory(file: File): EvidenceCategory {
  const name = file.name.toLowerCase();
  if (file.type.startsWith("image/")) return "screenshot";
  if (name.endsWith(".apk")) return "apk";
  if (name.endsWith(".ipa")) return "ipa";
  if (name.endsWith(".pcap") || name.endsWith(".pcapng") || name.endsWith(".cap")) return "pcap";
  if (name.endsWith(".log") || name.endsWith(".txt") || name.endsWith(".json")) return "log";
  if (name.endsWith(".pdf")) return "report";
  if (
    name.endsWith(".zip") ||
    name.endsWith(".7z") ||
    name.endsWith(".tar") ||
    name.endsWith(".gz")
  )
    return "archive";
  return "other";
}

export function validateFile(
  file: File,
  category: EvidenceCategory,
): { ok: true } | { ok: false; reason: string } {
  if (file.size <= 0) return { ok: false, reason: "File is empty" };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: `File exceeds ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit` };
  }
  const patterns = ALLOWED_MIME[category] ?? ALLOWED_MIME.other;
  const mime = file.type || "application/octet-stream";
  if (!patterns.some((p) => p.test(mime))) {
    return { ok: false, reason: `MIME type '${mime}' not allowed for ${category}` };
  }
  return { ok: true };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
