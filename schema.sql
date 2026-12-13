-- CyberMobilePenTest — PostgreSQL schema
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
