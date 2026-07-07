import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useSession } from "@/lib/backend/session";
import { useAssessments } from "@/lib/assessments/store";
import { useEvidence } from "@/lib/evidence/hooks";
import { createSignedUrl } from "@/lib/evidence/api";
import { EVIDENCE_CATEGORIES, formatBytes, type EvidenceCategory } from "@/lib/evidence/types";
import { EvidenceDropzone } from "@/components/evidence/dropzone";
import type { EvidenceFile } from "@/lib/evidence/types";

export const Route = createFileRoute("/evidence")({
  head: () => ({
    meta: [
      { title: "Evidence Vault · CyberMobilePenTest" },
      {
        name: "description",
        content:
          "Secure cloud evidence storage for mobile penetration tests: screenshots, APK/IPA binaries, PCAPs, logs and PDF reports with SHA-256 integrity.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EvidencePage,
});

type PreviewState = { url: string; item: EvidenceFile } | null;

function EvidencePage() {
  const { session, ready } = useSession();
  const { assessments } = useAssessments();

  const [assessmentFilter, setAssessmentFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<EvidenceCategory | "">("");
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");

  const filter = useMemo(
    () => ({
      assessmentId: assessmentFilter || undefined,
      category: (categoryFilter || undefined) as EvidenceCategory | undefined,
      search: search.trim() || undefined,
      tag: tagFilter.trim() || undefined,
    }),
    [assessmentFilter, categoryFilter, search, tagFilter],
  );

  const { items, loading, error, upload, remove, download, verify, update } = useEvidence(filter);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ name: string; pct: number } | null>(null);
  const [preview, setPreview] = useState<PreviewState>(null);
  const [verifyStatus, setVerifyStatus] = useState<Record<string, "ok" | "bad" | "checking">>({});

  const totals = useMemo(() => {
    const bytes = items.reduce((s, i) => s + i.sizeBytes, 0);
    const byCat = items.reduce<Record<string, number>>((acc, i) => {
      acc[i.category] = (acc[i.category] ?? 0) + 1;
      return acc;
    }, {});
    return { count: items.length, bytes, byCat };
  }, [items]);

  if (ready && !session) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16 text-center">
        <h2 className="text-xl font-semibold">Sign in required</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The evidence vault is protected by row-level security. Sign in to upload or view files.
        </p>
        <Link
          to="/auth"
          className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Sign in
        </Link>
      </main>
    );
  }

  async function handleUpload(
    queue: { file: File; category: EvidenceCategory; tags: string[]; note: string }[],
  ) {
    setUploadError(null);
    for (const q of queue) {
      setUploadProgress({ name: q.file.name, pct: 0 });
      try {
        await upload({
          file: q.file,
          category: q.category,
          tags: q.tags,
          note: q.note || null,
          assessmentId: assessmentFilter || null,
          onProgress: (pct) => setUploadProgress({ name: q.file.name, pct }),
        });
      } catch (err) {
        setUploadError(`${q.file.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    setUploadProgress(null);
  }

  async function openPreview(item: EvidenceFile) {
    const url = await createSignedUrl(item.storagePath, 300);
    setPreview({ url, item });
  }

  async function runVerify(item: EvidenceFile) {
    setVerifyStatus((s) => ({ ...s, [item.id]: "checking" }));
    try {
      const ok = await verify(item);
      setVerifyStatus((s) => ({ ...s, [item.id]: ok ? "ok" : "bad" }));
    } catch {
      setVerifyStatus((s) => ({ ...s, [item.id]: "bad" }));
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-semibold">Evidence Vault</h1>
          <p className="text-sm text-muted-foreground">
            Secure cloud storage · SHA-256 integrity · RLS protected · Audit logged
          </p>
        </div>
        <nav className="flex gap-3 text-xs">
          <Link to="/" className="text-muted-foreground hover:text-foreground">
            ← Dashboard
          </Link>
          <Link to="/assessments" className="text-muted-foreground hover:text-foreground">
            Assessments
          </Link>
          <Link to="/activity" className="text-muted-foreground hover:text-foreground">
            Audit Log
          </Link>
        </nav>
      </header>

      <section className="grid gap-4 md:grid-cols-4">
        <StatCard label="Files" value={totals.count.toString()} />
        <StatCard label="Total Size" value={formatBytes(totals.bytes)} />
        <StatCard label="Screenshots" value={String(totals.byCat.screenshot ?? 0)} />
        <StatCard
          label="Binaries"
          value={String((totals.byCat.apk ?? 0) + (totals.byCat.ipa ?? 0))}
        />
      </section>

      <section className="rounded-xl border border-border bg-card p-6">
        <h2 className="mb-3 text-base font-semibold">Upload evidence</h2>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <label className="text-muted-foreground">Link to assessment:</label>
          <select
            value={assessmentFilter}
            onChange={(e) => setAssessmentFilter(e.target.value)}
            className="rounded border border-input bg-background px-2 py-1"
          >
            <option value="">Unassigned</option>
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.platform})
              </option>
            ))}
          </select>
        </div>
        <EvidenceDropzone onUpload={handleUpload} />
        {uploadProgress && (
          <div className="mt-3 space-y-1">
            <p className="text-xs text-muted-foreground">
              Uploading {uploadProgress.name} — {uploadProgress.pct}%
            </p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${uploadProgress.pct}%` }}
              />
            </div>
          </div>
        )}
        {uploadError && (
          <p className="mt-3 rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-300">
            {uploadError}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <h2 className="mr-auto text-base font-semibold">Files</h2>
          <input
            placeholder="Search filename…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-48 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          />
          <input
            placeholder="Tag filter"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="w-32 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as EvidenceCategory | "")}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          >
            <option value="">All categories</option>
            {EVIDENCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {loading && <p className="p-4 text-xs text-muted-foreground">Loading…</p>}
        {error && <p className="p-4 text-xs text-red-300">Failed to load: {error}</p>}
        {!loading && items.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No evidence yet. Upload files above to get started.
          </p>
        )}

        <ul className="divide-y divide-border">
          {items.map((item) => {
            const v = verifyStatus[item.id];
            return (
              <li key={item.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto]">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-xs uppercase text-primary">
                      {item.category}
                    </span>
                    <span className="truncate font-medium">{item.filename}</span>
                    {item.version > 1 && (
                      <span className="rounded border border-border px-1.5 py-0.5 text-[10px]">
                        v{item.version}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        item.virusScanStatus === "clean"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : item.virusScanStatus === "infected"
                            ? "bg-red-500/15 text-red-300"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      AV: {item.virusScanStatus}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                    <span>{formatBytes(item.sizeBytes)}</span>
                    <span>{item.mimeType}</span>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                    <span className="font-mono">sha256:{item.sha256.slice(0, 12)}…</span>
                    {item.assessmentId && (
                      <span>
                        assessment:{" "}
                        <Link
                          to="/assessments/$id"
                          params={{ id: item.assessmentId }}
                          className="text-primary hover:underline"
                        >
                          {item.assessmentId.slice(0, 8)}
                        </Link>
                      </span>
                    )}
                  </div>
                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.note && <p className="text-xs italic text-muted-foreground">{item.note}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  {item.mimeType.startsWith("image/") || item.mimeType === "application/pdf" ? (
                    <button
                      onClick={() => void openPreview(item)}
                      className="rounded border border-input px-2 py-1 hover:bg-accent"
                    >
                      Preview
                    </button>
                  ) : null}
                  <button
                    onClick={() => void download(item)}
                    className="rounded border border-input px-2 py-1 hover:bg-accent"
                  >
                    Download
                  </button>
                  <button
                    onClick={() => void runVerify(item)}
                    className={`rounded border px-2 py-1 ${
                      v === "ok"
                        ? "border-emerald-500/40 text-emerald-300"
                        : v === "bad"
                          ? "border-red-500/40 text-red-300"
                          : "border-input hover:bg-accent"
                    }`}
                  >
                    {v === "checking"
                      ? "…"
                      : v === "ok"
                        ? "Integrity ✓"
                        : v === "bad"
                          ? "Tampered!"
                          : "Verify"}
                  </button>
                  <button
                    onClick={() => {
                      const next = prompt("Tags (comma separated):", item.tags.join(","));
                      if (next !== null) {
                        void update(item.id, {
                          tags: next
                            .split(",")
                            .map((t) => t.trim())
                            .filter(Boolean),
                        });
                      }
                    }}
                    className="rounded border border-input px-2 py-1 hover:bg-accent"
                  >
                    Edit tags
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete ${item.filename}?`)) void remove(item);
                    }}
                    className="rounded border border-red-500/40 px-2 py-1 text-red-300 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-lg border border-border bg-card p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="truncate text-sm font-medium">{preview.item.filename}</p>
              <button
                onClick={() => setPreview(null)}
                className="rounded border border-input px-2 py-1 text-xs hover:bg-accent"
              >
                Close
              </button>
            </div>
            {preview.item.mimeType.startsWith("image/") ? (
              <img
                src={preview.url}
                alt={preview.item.filename}
                className="mx-auto max-h-[75vh] rounded"
              />
            ) : (
              <iframe
                src={preview.url}
                title={preview.item.filename}
                className="h-[75vh] w-full rounded border border-border"
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
    </div>
  );
}
