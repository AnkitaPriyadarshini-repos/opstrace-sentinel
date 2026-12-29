-- Durable cross-instance rate-limit counters stored in AWS Amplify Gen 3 Managed PostgreSQL
-- Prevents rate-limit & Bedrock budget resets across serverless cold starts and concurrent instances.
-- No grants to anon or authenticated: only server-side SigV4 service_role may read/execute.

CREATE TABLE public.rate_limit_counters (
  bucket_key TEXT PRIMARY KEY,
  window_ms BIGINT NOT NULL CHECK (window_ms > 0),
  count INTEGER NOT NULL CHECK (count >= 0),
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX rate_limit_counters_reset_idx ON public.rate_limit_counters (reset_at);

ALTER TABLE public.rate_limit_counters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.rate_limit_counters FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_limit_counters TO service_role;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_bucket_key TEXT,
  p_window_ms BIGINT,
  p_max_requests INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  reset_at_ms BIGINT,
  retry_after_sec INTEGER
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
  v_window INTERVAL := (GREATEST(p_window_ms, 1000)::TEXT || ' milliseconds')::INTERVAL;
  v_count INTEGER;
  v_reset_at TIMESTAMPTZ;
  v_allowed BOOLEAN;
  v_remaining INTEGER;
  v_retry_sec INTEGER;
BEGIN
  IF p_max_requests <= 0 THEN
    RETURN QUERY SELECT
      FALSE,
      0,
      (pg_catalog.floor(pg_catalog.extract(epoch FROM (v_now + v_window)) * 1000))::BIGINT,
      GREATEST(1, pg_catalog.ceil(GREATEST(p_window_ms, 1000)::DOUBLE PRECISION / 1000.0)::INTEGER);
    RETURN;
  END IF;

  INSERT INTO public.rate_limit_counters AS rlc (
    bucket_key,
    window_ms,
    count,
    reset_at,
    updated_at
  )
  VALUES (
    p_bucket_key,
    GREATEST(p_window_ms, 1000),
    1,
    v_now + v_window,
    v_now
  )
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    window_ms = EXCLUDED.window_ms,
    count = CASE
      WHEN rlc.reset_at <= v_now THEN 1
      ELSE LEAST(rlc.count + 1, p_max_requests + 1)
    END,
    reset_at = CASE
      WHEN rlc.reset_at <= v_now THEN v_now + v_window
      ELSE rlc.reset_at
    END,
    updated_at = v_now
  RETURNING rlc.count, rlc.reset_at INTO v_count, v_reset_at;

  v_allowed := v_count <= p_max_requests;
  v_remaining := GREATEST(0, p_max_requests - v_count);
  v_retry_sec := GREATEST(
    1,
    pg_catalog.ceil(pg_catalog.extract(epoch FROM (v_reset_at - v_now)))::INTEGER
  );

  -- Bounded expiry garbage collection on new windows so expired buckets never grow unbounded
  IF v_count = 1 THEN
    DELETE FROM public.rate_limit_counters
    WHERE bucket_key IN (
      SELECT stale.bucket_key
      FROM public.rate_limit_counters stale
      WHERE stale.reset_at <= (v_now - INTERVAL '1 hour')
      LIMIT 50
    );
  END IF;

  RETURN QUERY SELECT
    v_allowed,
    v_remaining,
    (pg_catalog.floor(pg_catalog.extract(epoch FROM v_reset_at) * 1000))::BIGINT,
    v_retry_sec;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(TEXT, BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.consume_rate_limit(TEXT, BIGINT, INTEGER) TO service_role;
  END IF;
END
$$;
