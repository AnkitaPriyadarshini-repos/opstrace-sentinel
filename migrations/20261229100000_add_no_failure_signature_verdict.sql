-- Extend incident_sessions.verdict CHECK constraint for the three-way verdict taxonomy
-- (grounded | refuted_alternative | insufficient_evidence | no_failure_signature_found)

ALTER TABLE public.incident_sessions
  DROP CONSTRAINT IF EXISTS incident_sessions_verdict_check;

ALTER TABLE public.incident_sessions
  ADD CONSTRAINT incident_sessions_verdict_check
  CHECK (verdict IN ('grounded', 'refuted_alternative', 'insufficient_evidence', 'no_failure_signature_found'));
