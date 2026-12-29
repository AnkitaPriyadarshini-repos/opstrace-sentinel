-- AWS Amplify Gen 3 Managed PostgreSQL Migration for OpsTrace Sentinel
-- Tables in public schema with owner_id defaulting to auth.uid(), RLS enabled,
-- (select auth.uid()) ownership policies, and authenticated role grants.

-- 1. Workspaces
CREATE TABLE public.workspaces (
  id TEXT PRIMARY KEY DEFAULT ('ws_' || replace(gen_random_uuid()::text, '-', '')),
  owner_id TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'production'
    CHECK (environment IN ('production', 'staging', 'development')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX workspaces_owner_idx ON public.workspaces (owner_id, updated_at DESC);

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspaces_select_own" ON public.workspaces
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

CREATE POLICY "workspaces_insert_own" ON public.workspaces
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "workspaces_update_own" ON public.workspaces
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "workspaces_delete_own" ON public.workspaces
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces TO authenticated;

-- 2. Documents (uploaded logs, runbooks, telemetry, followup-evidence-*.log)
CREATE TABLE public.documents (
  id TEXT PRIMARY KEY DEFAULT ('doc_' || replace(gen_random_uuid()::text, '-', '')),
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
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

CREATE INDEX documents_owner_idx ON public.documents (owner_id, workspace_id, created_at DESC);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "documents_select_own" ON public.documents
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

CREATE POLICY "documents_insert_own" ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "documents_update_own" ON public.documents
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "documents_delete_own" ON public.documents
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;

-- 3. Incident Sessions
CREATE TABLE public.incident_sessions (
  id TEXT PRIMARY KEY DEFAULT ('sess_' || replace(gen_random_uuid()::text, '-', '')),
  workspace_id TEXT NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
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

CREATE INDEX incident_sessions_owner_idx
  ON public.incident_sessions (owner_id, workspace_id, updated_at DESC);

ALTER TABLE public.incident_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "incident_sessions_select_own" ON public.incident_sessions
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

CREATE POLICY "incident_sessions_insert_own" ON public.incident_sessions
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "incident_sessions_update_own" ON public.incident_sessions
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "incident_sessions_delete_own" ON public.incident_sessions
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.incident_sessions TO authenticated;

-- 4. Reasoning Trace Steps
CREATE TABLE public.trace_steps (
  id TEXT PRIMARY KEY DEFAULT ('step_' || replace(gen_random_uuid()::text, '-', '')),
  session_id TEXT NOT NULL REFERENCES public.incident_sessions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE,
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

CREATE INDEX trace_steps_owner_idx
  ON public.trace_steps (owner_id, session_id, step_order ASC);

ALTER TABLE public.trace_steps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trace_steps_select_own" ON public.trace_steps
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = owner_id);

CREATE POLICY "trace_steps_insert_own" ON public.trace_steps
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "trace_steps_update_own" ON public.trace_steps
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

CREATE POLICY "trace_steps_delete_own" ON public.trace_steps
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trace_steps TO authenticated;
