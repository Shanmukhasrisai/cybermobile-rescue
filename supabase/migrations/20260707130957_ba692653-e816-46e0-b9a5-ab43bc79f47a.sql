
-- 1) Restrict cross-user notifications
CREATE OR REPLACE FUNCTION public.can_notify(_recipient uuid, _sender uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    _recipient = _sender
    OR public.has_role(_sender, 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.owner_id = _recipient
        AND EXISTS (
          SELECT 1 FROM public.review_requests r
          WHERE r.assessment_id = a.id AND r.reviewer_id = _sender
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.owner_id = _sender
        AND EXISTS (
          SELECT 1 FROM public.review_requests r
          WHERE r.assessment_id = a.id AND r.reviewer_id = _recipient
        )
    );
$$;

DROP POLICY IF EXISTS notifications_insert_any ON public.notifications;
CREATE POLICY notifications_insert_scoped ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.can_notify(user_id, auth.uid()));

-- 2) Lock down SECURITY DEFINER helpers
REVOKE EXECUTE ON FUNCTION public.can_access_assessment(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_assessment(text, uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.can_notify(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_notify(uuid, uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_touch_updated_at() FROM PUBLIC, anon, authenticated;
