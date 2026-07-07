
-- Evidence files metadata table
CREATE TABLE public.evidence_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assessment_id text REFERENCES public.assessments(id) ON DELETE SET NULL,
  finding_id text,
  storage_path text NOT NULL UNIQUE,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text NOT NULL,
  category text NOT NULL DEFAULT 'other',
  tags text[] NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 1,
  parent_id uuid REFERENCES public.evidence_files(id) ON DELETE SET NULL,
  virus_scan_status text NOT NULL DEFAULT 'pending',
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_evidence_files_owner ON public.evidence_files(owner_id);
CREATE INDEX idx_evidence_files_assessment ON public.evidence_files(assessment_id);
CREATE INDEX idx_evidence_files_finding ON public.evidence_files(finding_id);
CREATE INDEX idx_evidence_files_sha ON public.evidence_files(sha256);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.evidence_files TO authenticated;
GRANT ALL ON public.evidence_files TO service_role;

ALTER TABLE public.evidence_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own evidence" ON public.evidence_files
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users insert own evidence" ON public.evidence_files
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users update own evidence" ON public.evidence_files
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users delete own evidence" ON public.evidence_files
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_evidence_files_touch
  BEFORE UPDATE ON public.evidence_files
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Storage policies on the `evidence` bucket. Files live under `<user_id>/...`.
CREATE POLICY "Evidence: users read own files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_role(auth.uid(), 'admin'::app_role)
    )
  );

CREATE POLICY "Evidence: users upload own files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Evidence: users update own files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'evidence'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Evidence: users delete own files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_role(auth.uid(), 'admin'::app_role)
    )
  );
