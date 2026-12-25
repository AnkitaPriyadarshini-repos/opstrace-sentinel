-- AWS Amplify Gen 3 Managed PostgreSQL Schema for OpsTrace Sentinel
-- Compatible with Better Auth user identities and PostgREST Data API row-level security.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Workspaces (isolated incident & knowledge scopes)
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY DEFAULT ('ws_' || encode(gen_random_bytes(8), 'hex')),
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'production'
    CHECK (environment IN ('production', 'staging', 'development')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner
  ON workspaces (owner_id, updated_at DESC);

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS workspaces_owner_select ON workspaces;
CREATE POLICY workspaces_owner_select ON workspaces
  FOR SELECT USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS workspaces_owner_insert ON workspaces;
CREATE POLICY workspaces_owner_insert ON workspaces
  FOR INSERT WITH CHECK (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS workspaces_owner_update ON workspaces;
CREATE POLICY workspaces_owner_update ON workspaces
  FOR UPDATE USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS workspaces_owner_delete ON workspaces;
CREATE POLICY workspaces_owner_delete ON workspaces
  FOR DELETE USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

-- 2. Documents (uploaded logs, runbooks, telemetry, and followup-evidence-*.log artifacts)
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY DEFAULT ('doc_' || encode(gen_random_bytes(8), 'hex')),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  file_type TEXT NOT NULL DEFAULT 'log'
    CHECK (file_type IN ('md', 'txt', 'json', 'log')),
  kind TEXT NOT NULL DEFAULT 'log'
    CHECK (kind IN ('runbook', 'log', 'telemetry', 'postmortem')),
  content TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  line_count INTEGER NOT NULL CHECK (line_count >= 0),
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_workspace_owner
  ON documents (workspace_id, owner_id, created_at DESC);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS documents_owner_select ON documents;
CREATE POLICY documents_owner_select ON documents
  FOR SELECT USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS documents_owner_insert ON documents;
CREATE POLICY documents_owner_insert ON documents
  FOR INSERT WITH CHECK (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS documents_owner_delete ON documents;
CREATE POLICY documents_owner_delete ON documents
  FOR DELETE USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

-- 3. Incident Sessions (verdicts, confidence math, messages, and guardrail state)
CREATE TABLE IF NOT EXISTS incident_sessions (
  id TEXT PRIMARY KEY DEFAULT ('sess_' || encode(gen_random_bytes(8), 'hex')),
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  verdict TEXT NOT NULL
    CHECK (verdict IN ('grounded', 'refuted_alternative', 'insufficient_evidence')),
  severity TEXT NOT NULL
    CHECK (severity IN ('sev1', 'sev2', 'sev3')),
  status TEXT NOT NULL DEFAULT 'investigating'
    CHECK (status IN ('investigating', 'mitigated', 'resolved')),
  query TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  total_latency_ms INTEGER NOT NULL DEFAULT 0,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
  confidence_breakdown_json JSONB,
  messages_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  refuted_hypotheses_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_evidence_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  rejected_citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_sessions_workspace_owner
  ON incident_sessions (workspace_id, owner_id, updated_at DESC);

ALTER TABLE incident_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS incident_sessions_owner_select ON incident_sessions;
CREATE POLICY incident_sessions_owner_select ON incident_sessions
  FOR SELECT USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS incident_sessions_owner_insert ON incident_sessions;
CREATE POLICY incident_sessions_owner_insert ON incident_sessions
  FOR INSERT WITH CHECK (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS incident_sessions_owner_update ON incident_sessions;
CREATE POLICY incident_sessions_owner_update ON incident_sessions
  FOR UPDATE USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

-- 4. Reasoning Trace Steps (5-stage pipeline telemetry & citations)
CREATE TABLE IF NOT EXISTS trace_steps (
  id TEXT PRIMARY KEY DEFAULT ('step_' || encode(gen_random_bytes(8), 'hex')),
  session_id TEXT NOT NULL REFERENCES incident_sessions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  step_order INTEGER NOT NULL DEFAULT 1,
  stage TEXT NOT NULL
    CHECK (
      stage IN (
        'LOG_PARSING',
        'RUNBOOK_RETRIEVAL',
        'ROOT_CAUSE_HYPOTHESIS',
        'VERIFICATION_CHECK',
        'ACTIONABLE_MITIGATION'
      )
    ),
  summary TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trace_steps_session_owner
  ON trace_steps (session_id, owner_id, step_order ASC);

ALTER TABLE trace_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS trace_steps_owner_select ON trace_steps;
CREATE POLICY trace_steps_owner_select ON trace_steps
  FOR SELECT USING (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));

DROP POLICY IF EXISTS trace_steps_owner_insert ON trace_steps;
CREATE POLICY trace_steps_owner_insert ON trace_steps
  FOR INSERT WITH CHECK (owner_id = COALESCE(current_setting('request.jwt.claim.sub', true), current_user));
