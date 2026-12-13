DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles FOR SELECT TO authenticated
USING (id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::app_role)));