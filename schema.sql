-- CyberMobile Rescue — PostgreSQL schema
-- PostgreSQL 14+ provides gen_random_uuid() without pgcrypto.

DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('admin','tester','viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE assessment_status AS ENUM ('draft','active','review','done');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE finding_severity AS ENUM ('info','low','med','high','crit');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE finding_status AS ENUM ('open','fixed','accepted');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    role          user_role NOT NULL DEFAULT 'tester',
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL,
    client      text,
    description text,
    owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);

CREATE TABLE IF NOT EXISTS assessments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title      text NOT NULL,
    status     assessment_status NOT NULL DEFAULT 'draft',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assessments_project ON assessments(project_id);

CREATE TABLE IF NOT EXISTS findings (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    title         text NOT NULL,
    description   text,
    severity      finding_severity NOT NULL DEFAULT 'med',
    cvss          numeric(3,1),
    cwe           text,
    owasp         text,
    status        finding_status NOT NULL DEFAULT 'open',
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_findings_assessment ON findings(assessment_id);

CREATE TABLE IF NOT EXISTS evidence (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    finding_id    uuid REFERENCES findings(id) ON DELETE SET NULL,
    filename      text NOT NULL,
    mime          text NOT NULL,
    size_bytes    bigint NOT NULL,
    sha256        text NOT NULL,
    path          text NOT NULL,
    uploaded_by   uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (assessment_id, sha256)
);
CREATE INDEX IF NOT EXISTS idx_evidence_assessment ON evidence(assessment_id);

CREATE TABLE IF NOT EXISTS audit_log (
    id        bigserial PRIMARY KEY,
    actor_id  uuid REFERENCES users(id) ON DELETE SET NULL,
    action    text NOT NULL,
    entity    text NOT NULL,
    entity_id text,
    meta      jsonb NOT NULL DEFAULT '{}'::jsonb,
    at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at DESC);

-- Enterprise metadata remains backward-compatible with existing installations.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'Android';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS package_name text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS version text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS scope text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sdks text[] NOT NULL DEFAULT '{}';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE assessments ADD COLUMN IF NOT EXISTS executive_summary text;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS scope text;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS started_at date;
ALTER TABLE assessments ADD COLUMN IF NOT EXISTS completed_at date;

ALTER TABLE findings ADD COLUMN IF NOT EXISTS asset text;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS masvs_category text;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS mastg_test text;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS remediation text;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE evidence ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS custody_id text NOT NULL DEFAULT ('CUST-' || upper(substr(gen_random_uuid()::text, 1, 12)));
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS captured_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_custody ON evidence(custody_id);
CREATE INDEX IF NOT EXISTS idx_evidence_tags ON evidence USING gin(tags);

DO $$ BEGIN
    CREATE TYPE test_case_status AS ENUM ('pending','running','passed','failed','blocked','not_applicable');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS test_cases (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id   uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    title           text NOT NULL,
    description     text,
    steps           text,
    expected_result text,
    result_notes    text,
    masvs_category  text NOT NULL DEFAULT 'MASVS-STORAGE',
    mastg_test      text,
    status          test_case_status NOT NULL DEFAULT 'pending',
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_test_cases_assessment ON test_cases(assessment_id);
CREATE INDEX IF NOT EXISTS idx_test_cases_status ON test_cases(status);

CREATE TABLE IF NOT EXISTS dynamic_runs (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    title         text NOT NULL,
    device_name   text,
    platform      text NOT NULL DEFAULT 'Android',
    package_name  text,
    status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','paused','completed','failed')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dynamic_runs_assessment ON dynamic_runs(assessment_id);

CREATE TABLE IF NOT EXISTS dynamic_checks (
    id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id    uuid NOT NULL REFERENCES dynamic_runs(id) ON DELETE CASCADE,
    name      text NOT NULL,
    technique text,
    status    text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','passed','failed','blocked')),
    notes     text,
    sort_order integer NOT NULL DEFAULT 0,
    UNIQUE (run_id, name)
);
CREATE INDEX IF NOT EXISTS idx_dynamic_checks_run ON dynamic_checks(run_id);

CREATE TABLE IF NOT EXISTS dynamic_logs (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id      uuid NOT NULL REFERENCES dynamic_runs(id) ON DELETE CASCADE,
    finding_id  uuid REFERENCES findings(id) ON DELETE SET NULL,
    kind        text NOT NULL CHECK (kind IN ('hook','http','trace')),
    method      text,
    url         text,
    status_code integer,
    message     text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dynamic_logs_run ON dynamic_logs(run_id, created_at DESC);

CREATE TABLE IF NOT EXISTS binary_analyses (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id       uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    evidence_id         uuid NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
    platform            text NOT NULL CHECK (platform IN ('apk','ipa')),
    original_filename   text NOT NULL,
    sha256              text NOT NULL,
    size_bytes          bigint NOT NULL,
    package_name        text,
    app_name            text,
    version_name        text,
    min_sdk             text,
    target_sdk          text,
    debuggable          boolean,
    allow_backup        boolean,
    permissions         text[] NOT NULL DEFAULT '{}',
    exported_components jsonb NOT NULL DEFAULT '[]'::jsonb,
    plist               jsonb NOT NULL DEFAULT '{}'::jsonb,
    entitlements        jsonb NOT NULL DEFAULT '{}'::jsonb,
    ats                 jsonb NOT NULL DEFAULT '{}'::jsonb,
    url_schemes         text[] NOT NULL DEFAULT '{}',
    security_checks     jsonb NOT NULL DEFAULT '[]'::jsonb,
    binary_checks       jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (assessment_id, sha256)
);
CREATE INDEX IF NOT EXISTS idx_binary_analyses_assessment ON binary_analyses(assessment_id);

CREATE TABLE IF NOT EXISTS threat_advisories (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id  text NOT NULL,
    source       text NOT NULL CHECK (source IN ('manual','nvd','cisa')),
    title        text NOT NULL,
    description  text,
    severity     finding_severity NOT NULL DEFAULT 'med',
    platform     text NOT NULL DEFAULT 'all' CHECK (platform IN ('all','android','ios')),
    url          text,
    published_at timestamptz,
    created_by   uuid REFERENCES users(id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (external_id, source)
);
CREATE INDEX IF NOT EXISTS idx_threat_advisories_published ON threat_advisories(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_threat_advisories_creator ON threat_advisories(created_by);

CREATE TABLE IF NOT EXISTS threat_project_links (
    advisory_id uuid NOT NULL REFERENCES threat_advisories(id) ON DELETE CASCADE,
    project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    sdk_name    text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (advisory_id, project_id, sdk_name)
);
CREATE INDEX IF NOT EXISTS idx_threat_project_links_project ON threat_project_links(project_id);

CREATE TABLE IF NOT EXISTS threat_finding_links (
    advisory_id uuid NOT NULL REFERENCES threat_advisories(id) ON DELETE CASCADE,
    finding_id  uuid NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (advisory_id, finding_id)
);
CREATE INDEX IF NOT EXISTS idx_threat_finding_links_finding ON threat_finding_links(finding_id);

CREATE OR REPLACE FUNCTION prevent_audit_modification() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_log_append_only ON audit_log;
CREATE TRIGGER audit_log_append_only
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION prevent_audit_modification();
