
ALTER TABLE public.reports DROP CONSTRAINT reports_assessment_id_fkey;
ALTER TABLE public.assessments DROP CONSTRAINT assessments_project_id_fkey;
ALTER TABLE public.projects ALTER COLUMN id DROP DEFAULT, ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.assessments ALTER COLUMN id DROP DEFAULT, ALTER COLUMN id TYPE TEXT USING id::text,
  ALTER COLUMN project_id TYPE TEXT USING project_id::text;
ALTER TABLE public.reports ALTER COLUMN id DROP DEFAULT, ALTER COLUMN id TYPE TEXT USING id::text,
  ALTER COLUMN assessment_id TYPE TEXT USING assessment_id::text;
ALTER TABLE public.organizations ALTER COLUMN id DROP DEFAULT, ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.assessments ADD CONSTRAINT assessments_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;
ALTER TABLE public.reports ADD CONSTRAINT reports_assessment_id_fkey FOREIGN KEY (assessment_id) REFERENCES public.assessments(id) ON DELETE CASCADE;
