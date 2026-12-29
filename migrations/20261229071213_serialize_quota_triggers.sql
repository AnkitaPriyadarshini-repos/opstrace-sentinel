-- Serialize per-user quota triggers with transaction-scoped advisory locks
-- Prevents READ COMMITTED MVCC race conditions when parallel inserts race at the quota ceiling.

CREATE OR REPLACE FUNCTION private.enforce_workspace_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  effective_owner TEXT;
  ws_count INTEGER;
BEGIN
  effective_owner := COALESCE(NEW.owner_id, (SELECT auth.uid()));
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('opstrace_ws_quota:' || COALESCE(effective_owner, 'anon'))
  );

  IF EXISTS (
    SELECT 1 FROM public.workspaces
    WHERE id = NEW.id AND owner_id = effective_owner
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO ws_count
  FROM public.workspaces
  WHERE owner_id = effective_owner;

  IF ws_count >= 10 THEN
    RAISE EXCEPTION 'Quota exceeded: max 10 workspaces per user.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.enforce_document_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  effective_owner TEXT;
  user_doc_count INTEGER;
  ws_doc_count INTEGER;
  total_bytes BIGINT;
BEGIN
  effective_owner := COALESCE(NEW.owner_id, (SELECT auth.uid()));
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('opstrace_doc_quota:' || COALESCE(effective_owner, 'anon'))
  );

  IF TG_OP = 'INSERT' THEN
    SELECT COUNT(*) INTO user_doc_count
    FROM public.documents
    WHERE owner_id = effective_owner;

    IF user_doc_count >= 50 THEN
      RAISE EXCEPTION 'Quota exceeded: max 50 documents per user.'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT COUNT(*) INTO ws_doc_count
    FROM public.documents
    WHERE owner_id = effective_owner
      AND workspace_id = NEW.workspace_id;

    IF ws_doc_count >= 20 THEN
      RAISE EXCEPTION 'Quota exceeded: max 20 documents per workspace.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  SELECT COALESCE(SUM(octet_length(content)), 0) INTO total_bytes
  FROM public.documents
  WHERE owner_id = effective_owner
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF total_bytes + octet_length(NEW.content) > 2097152 THEN
    RAISE EXCEPTION 'Quota exceeded: max 2 MB total stored log bytes per user.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.enforce_session_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  effective_owner TEXT;
  sess_count INTEGER;
BEGIN
  effective_owner := COALESCE(NEW.owner_id, (SELECT auth.uid()));
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('opstrace_sess_quota:' || COALESCE(effective_owner, 'anon'))
  );

  IF EXISTS (
    SELECT 1 FROM public.incident_sessions
    WHERE id = NEW.id AND owner_id = effective_owner
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO sess_count
  FROM public.incident_sessions
  WHERE owner_id = effective_owner;

  IF sess_count >= 30 THEN
    RAISE EXCEPTION 'Quota exceeded: max 30 incident sessions per user.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;
