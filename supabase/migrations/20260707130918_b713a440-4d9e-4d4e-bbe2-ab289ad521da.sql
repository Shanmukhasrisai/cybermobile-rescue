
-- Helper: is caller the owner of an assessment (or admin)
CREATE OR REPLACE FUNCTION public.can_access_assessment(_assessment_id text, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.assessments a
    WHERE a.id = _assessment_id
      AND (a.owner_id = _user_id OR public.has_role(_user_id, 'admin'::app_role))
  );
$$;

-- Enum for review status
DO $$ BEGIN
  CREATE TYPE public.review_status AS ENUM ('pending','approved','changes_requested','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ================== COMMENTS ==================
CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id text NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('assessment','finding')),
  entity_id text NOT NULL,
  parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  mentions uuid[] NOT NULL DEFAULT '{}',
  resolved boolean NOT NULL DEFAULT false,
  resolved_by uuid REFERENCES auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_assessment_idx ON public.comments(assessment_id);
CREATE INDEX comments_entity_idx ON public.comments(entity_type, entity_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.comments TO authenticated;
GRANT ALL ON public.comments TO service_role;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY comments_select ON public.comments FOR SELECT TO authenticated
  USING (public.can_access_assessment(assessment_id, auth.uid()) OR author_id = auth.uid());
CREATE POLICY comments_insert ON public.comments FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_access_assessment(assessment_id, auth.uid()));
CREATE POLICY comments_update_own ON public.comments FOR UPDATE TO authenticated
  USING (author_id = auth.uid() OR public.can_access_assessment(assessment_id, auth.uid()))
  WITH CHECK (author_id = auth.uid() OR public.can_access_assessment(assessment_id, auth.uid()));
CREATE POLICY comments_delete_own ON public.comments FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_comments_touch BEFORE UPDATE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ================== REVIEW REQUESTS ==================
CREATE TABLE public.review_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id text NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status public.review_status NOT NULL DEFAULT 'pending',
  request_note text,
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_requests_assessment_idx ON public.review_requests(assessment_id);
CREATE INDEX review_requests_reviewer_idx ON public.review_requests(reviewer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_requests TO authenticated;
GRANT ALL ON public.review_requests TO service_role;
ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY review_requests_select ON public.review_requests FOR SELECT TO authenticated
  USING (
    reviewer_id = auth.uid()
    OR requested_by = auth.uid()
    OR public.can_access_assessment(assessment_id, auth.uid())
  );
CREATE POLICY review_requests_insert ON public.review_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid() AND public.can_access_assessment(assessment_id, auth.uid()));
CREATE POLICY review_requests_update ON public.review_requests FOR UPDATE TO authenticated
  USING (
    reviewer_id = auth.uid()
    OR requested_by = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::app_role)
  )
  WITH CHECK (
    reviewer_id = auth.uid()
    OR requested_by = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );
CREATE POLICY review_requests_delete ON public.review_requests FOR DELETE TO authenticated
  USING (requested_by = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_review_requests_touch BEFORE UPDATE ON public.review_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ================== NOTIFICATIONS ==================
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  entity_type text,
  entity_id text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON public.notifications(user_id, read_at, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Recipients read/update/delete their own. Any authenticated user may create a
-- notification addressed to another user (needed for mentions / review requests);
-- attempts to spam other rows are still bounded by application UX and audit_log.
CREATE POLICY notifications_select_own ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY notifications_insert_any ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (true);
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY notifications_delete_own ON public.notifications FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ================== AUDIT LOG ==================
CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id text,
  assessment_id text REFERENCES public.assessments(id) ON DELETE CASCADE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_assessment_idx ON public.audit_log(assessment_id, created_at DESC);
CREATE INDEX audit_log_actor_idx ON public.audit_log(actor_id, created_at DESC);

GRANT SELECT, INSERT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY audit_select ON public.audit_log FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR (assessment_id IS NOT NULL AND public.can_access_assessment(assessment_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );
CREATE POLICY audit_insert ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());
-- no update / delete policies: append-only
