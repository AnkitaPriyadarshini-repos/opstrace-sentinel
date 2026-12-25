# AWS Amplify Gen 3 & Agent Toolkit Setup Guide

This guide walks through provisioning **AWS Amplify Gen 3** managed persistence (PostgreSQL + Better Auth + PostgREST Data API) for **OpsTrace Sentinel** and capturing **AWS Agent Toolkit** verification proof before recording your demo video.

> **Default Public Demo Mode:** Today, `https://opstrace-sentinel.amplify.app` runs at **$0/month** in `SIMULATED` local mode (`LocalMockBackendAdapter`, `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`). Both **Amplify Gen 2** (`amplify/`) and **Amplify Gen 3** (`amplify-gen3/schema.sql` + `src/lib/amplify/gen3Adapter.ts`) are ready to turn on cleanly via environment variables without code edits.

---

## 1. Provision Amplify Gen 3 Persistence (`ap-southeast-2`)

1. Open your **opstrace-sentinel** app in the **AWS Amplify Gen 3 Console** (`ap-southeast-2`):
   `https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/overview?region=ap-southeast-2`
2. In the left navigation, choose **Add data and auth** to enable:
   - **Managed PostgreSQL** + **PostgREST Data API**
   - **Better Auth** (Email + Password)
3. Apply [`amplify-gen3/schema.sql`](../amplify-gen3/schema.sql) against your provisioned PostgreSQL database (via the Amplify Data SQL console or `psql`):

```bash
psql "$DATABASE_URL" -f amplify-gen3/schema.sql
```

This creates four owner-scoped RLS tables:
- `workspaces`
- `documents` (persists uploaded logs and `followup-evidence-*.log` artifacts)
- `incident_sessions` (verdict, confidence math, `messages_json`, `refuted_hypotheses_json`, `missing_evidence_json`, `rejected_citations_json`)
- `trace_steps` (5-stage pipeline telemetry & citations)

---

## 2. Configure Amplify Console Environment Variables

In **Amplify Console → Hosting → Environment variables** (branch `main`), add:

| Key | Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_BACKEND_PROVIDER` | `amplify-gen3` | Routes `OpsTraceBackendService` to `AmplifyGen3BackendAdapter` |
| `AMPLIFY_GEN3_API_URL` | `https://<your-gen3-data-endpoint>/rest/v1` | PostgREST Data API base URL |
| `AMPLIFY_GEN3_API_KEY` | `<your-service-or-anon-key>` | Stored server-side; never logged or exposed by `/api/health` |
| `AMPLIFY_GEN3_AUTH_URL` | `https://<your-app-domain>/api/auth` | Better Auth endpoint for sign-in / sign-up / session checks |
| `NEXT_PUBLIC_ALLOW_DEMO_MODE` | `true` | Optional: keeps public evaluation accessible without mandatory login |

Trigger a redeploy on `main` (or push an empty/docs commit) so the SSR runtime picks up the new variables.

---

## 3. Verify `/api/health` Cutover

Probe the live health endpoint after deploy:

```bash
curl -sS https://opstrace-sentinel.amplify.app/api/health
```

Expected response when Gen 3 is wired (secrets are never returned):

```json
{
  "amplifyConfigured": false,
  "gen3Configured": true,
  "backendProvider": "amplify-gen3",
  "llmConfigured": false,
  "llmProvider": "local-engine",
  "cloudwatchConfigured": false,
  "ingestionMode": "SIMULATED",
  "allowDemoMode": true,
  "forceLocalMode": false,
  "recommendedMode": "aws"
}
```

Switching `TopBar` to **AWS** (and signing in via Better Auth) persists new workspaces, uploaded logs, `followup-evidence-*.log` artifacts, and re-evaluated sessions directly to PostgreSQL.

---

## 4. AWS Agent Toolkit Skill Proof Checklist (Pre-Recording)

Before recording your `2:35` submission video, capture quick proof of Amplify skill usage inside the **AWS Agent Toolkit** / **Amplify Gen 3 Console**:

- [ ] Open **AWS Agent Toolkit** in the Amplify Gen 3 Console (or connected coding agent session).
- [ ] Run an Amplify skill prompt (e.g., inspecting deployment status, applying `amplify-gen3/schema.sql`, or verifying environment variables / `/api/health`).
- [ ] Capture **1–2 crisp screenshots** (and/or export the tool-call summary without exposing API keys or Account IDs).
- [ ] Store sanitized screenshots locally for your hackathon form upload / Builder Center article (`docs/submission-article.md`).
