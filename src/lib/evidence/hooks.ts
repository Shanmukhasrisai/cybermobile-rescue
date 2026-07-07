import { useCallback, useEffect, useState } from "react";
import { getCurrentUserId } from "@/lib/backend/session";
import {
  deleteEvidence as apiDelete,
  downloadEvidence as apiDownload,
  listEvidence,
  updateEvidence as apiUpdate,
  uploadEvidence,
  verifyIntegrity,
  type EvidenceListFilter,
  type UploadInput,
} from "./api";
import type { EvidenceCategory, EvidenceFile, VirusScanStatus } from "./types";

export function useEvidence(filter: EvidenceListFilter = {}) {
  const [items, setItems] = useState<EvidenceFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filterKey = JSON.stringify(filter);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listEvidence(JSON.parse(filterKey) as EvidenceListFilter);
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const upload = useCallback(
    async (input: Omit<UploadInput, "ownerId">) => {
      const ownerId = getCurrentUserId();
      if (!ownerId) throw new Error("Sign in required to upload evidence");
      const item = await uploadEvidence({ ...input, ownerId });
      setItems((prev) => [item, ...prev]);
      return item;
    },
    [],
  );

  const remove = useCallback(async (item: EvidenceFile) => {
    const ownerId = getCurrentUserId();
    if (!ownerId) throw new Error("Sign in required");
    await apiDelete(ownerId, item);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
  }, []);

  const download = useCallback(async (item: EvidenceFile) => {
    const ownerId = getCurrentUserId();
    if (!ownerId) throw new Error("Sign in required");
    const url = await apiDownload(ownerId, item);
    window.open(url, "_blank", "noopener,noreferrer");
    return url;
  }, []);

  const verify = useCallback(async (item: EvidenceFile) => {
    return verifyIntegrity(item);
  }, []);

  const update = useCallback(
    async (
      id: string,
      patch: {
        tags?: string[];
        note?: string | null;
        category?: EvidenceCategory;
        assessmentId?: string | null;
        findingId?: string | null;
        virusScanStatus?: VirusScanStatus;
      },
    ) => {
      const next = await apiUpdate(id, patch);
      setItems((prev) => prev.map((i) => (i.id === id ? next : i)));
      return next;
    },
    [],
  );

  return { items, loading, error, refresh, upload, remove, download, verify, update };
}
