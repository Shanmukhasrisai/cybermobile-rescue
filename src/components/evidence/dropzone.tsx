import { useCallback, useRef, useState } from "react";
import { EVIDENCE_CATEGORIES, inferCategory, type EvidenceCategory } from "@/lib/evidence/types";

export interface DropzoneUploadItem {
  file: File;
  category: EvidenceCategory;
  tags: string[];
  note: string;
}

interface Props {
  onUpload: (items: DropzoneUploadItem[]) => Promise<void>;
  disabled?: boolean;
  defaultAssessment?: string | null;
}

export function EvidenceDropzone({ onUpload, disabled }: Props) {
  const [queue, setQueue] = useState<DropzoneUploadItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((files: FileList | File[]) => {
    const arr = Array.from(files);
    setQueue((prev) => [
      ...prev,
      ...arr.map<DropzoneUploadItem>((f) => ({
        file: f,
        category: inferCategory(f),
        tags: [],
        note: "",
      })),
    ]);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (disabled) return;
      if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
    },
    [addFiles, disabled],
  );

  async function submit() {
    if (queue.length === 0) return;
    setBusy(true);
    try {
      await onUpload(queue);
      setQueue([]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        disabled={disabled}
        className={`flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-sm transition ${
          dragOver ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/50"
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="mb-2 h-8 w-8 text-muted-foreground"
        >
          <path d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16" />
        </svg>
        <p className="font-medium">Drop files here or click to browse</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Screenshots · APK · IPA · PCAP · Logs · PDFs · ZIPs (max 500 MB each)
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </button>

      {queue.length > 0 && (
        <div className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <p className="text-sm font-medium">{queue.length} file(s) queued</p>
            <div className="flex gap-2">
              <button
                onClick={() => setQueue([])}
                disabled={busy}
                className="rounded-md border border-input px-2 py-1 text-xs hover:bg-accent"
              >
                Clear
              </button>
              <button
                onClick={() => void submit()}
                disabled={busy}
                className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {busy ? "Uploading…" : "Upload all"}
              </button>
            </div>
          </div>
          <ul className="divide-y divide-border">
            {queue.map((item, idx) => (
              <li key={idx} className="flex flex-wrap items-center gap-3 px-4 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-mono">{item.file.name}</span>
                <span className="text-muted-foreground">
                  {(item.file.size / 1024 / 1024).toFixed(2)} MB
                </span>
                <select
                  value={item.category}
                  onChange={(e) =>
                    setQueue((prev) =>
                      prev.map((q, i) =>
                        i === idx ? { ...q, category: e.target.value as EvidenceCategory } : q,
                      ),
                    )
                  }
                  disabled={busy}
                  className="rounded border border-input bg-background px-2 py-1"
                >
                  {EVIDENCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="tags,comma,separated"
                  value={item.tags.join(",")}
                  onChange={(e) =>
                    setQueue((prev) =>
                      prev.map((q, i) =>
                        i === idx
                          ? {
                              ...q,
                              tags: e.target.value
                                .split(",")
                                .map((t) => t.trim())
                                .filter(Boolean),
                            }
                          : q,
                      ),
                    )
                  }
                  disabled={busy}
                  className="w-40 rounded border border-input bg-background px-2 py-1"
                />
                <button
                  onClick={() => setQueue((prev) => prev.filter((_, i) => i !== idx))}
                  disabled={busy}
                  className="text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
