# AWS Amplify Gen 3 Provisioning & Skill Proof Log

- **Repository:** `AnkitaPriyadarshini-repos/opstrace-sentinel` (branch `main`, base commit `5c82883`)
- **App Name:** `opstrace-sentinel` (`arn:aws:amplifygen3:ap-southeast-2:<REDACTED_ACCOUNT_ID>:app/opstrace-sentinel`)
- **Region:** `ap-southeast-2`
- **Skill Used:** `aws-amplify` (v3, `aws amplifygen3`)
- **Environment Deployed:** `preview` (`https://preview-k4lg--opstrace-sentinel.amplify.app`) — `production` (`https://opstrace-sentinel.amplify.app`) was intentionally left untouched pending user review.
- **Note:** All publishable keys / JWTs are redacted below; `.env.local`, `.secrets/`, and `/amplify.local.json` remain gitignored.

---

## 1. Verify AWS Identity & Inspect Amplify Gen 3 App

```powershell
aws sts get-caller-identity
```

```json
{
    "UserId": "<REDACTED_ACCOUNT_ID>",
    "Account": "<REDACTED_ACCOUNT_ID>",
    "Arn": "arn:aws:iam::<REDACTED_ACCOUNT_ID>:root"
}
```

```powershell
aws amplifygen3 app list --region ap-southeast-2
aws amplifygen3 app get --app opstrace-sentinel --region ap-southeast-2 --output json
```

Initial state before backend creation showed `"Backend": null` and `preview` environment with `FORK_PULL_REQUEST` enabled in `DeploymentTriggerEvents`.

---

## 2. Scaffold Amplify Gen 3 Project & Migration

Because Docker Desktop was not running locally, the cloud `preview` environment was used to provision Managed PostgreSQL 17 and Better Auth via `aws amplifygen3`:

```powershell
aws amplifygen3 local init --type fullstack --app opstrace-sentinel --skip-install
aws amplifygen3 local migration create --description "create opstrace tables"
```

Generated files:
- `amplify.jsonc` (configured Next.js adapter build `npx @aws-amplifygen3/adapter-nextjs`, `backend.auth.emailAndPassword`, and `trustedOrigins: ["http://localhost:3000"]` on root/preview while keeping `env.production.backend.auth` clean)
- `migrations/20261229044834_create_opstrace_tables.sql` (`public.workspaces`, `public.documents`, `public.incident_sessions`, `public.trace_steps` with `owner_id TEXT NOT NULL DEFAULT auth.uid() REFERENCES auth."user"(id) ON DELETE CASCADE`, `ENABLE ROW LEVEL SECURITY`, `(select auth.uid()) = owner_id` policies `TO authenticated`, and `GRANT SELECT, INSERT, UPDATE, DELETE ... TO authenticated`, with zero `anon` grants)

---

## 3. Disable Fork-PR Deploys on `preview` & Provision Gen 3 Backend

Per the `aws-amplify` skill (`backend-add.md`), fork-PR deploys must be disabled on `preview` before creating an Amplify Gen 3 backend on a Git-connected app:

```powershell
aws amplifygen3 env edit --app opstrace-sentinel --env preview --deploy-on-fork-pull-request disable --region ap-southeast-2
```

```text
OK Updated environment 'preview' in app 'opstrace-sentinel'
  • deploy-on-fork-pull-request: disable
```

Deploy to `preview` to create the Managed PostgreSQL database, apply migrations, and enable Better Auth:

```powershell
aws amplifygen3 deploy --app opstrace-sentinel --region ap-southeast-2
```

```text
Deploying to App "opstrace-sentinel"
-> App "opstrace-sentinel" has no backend; creating it from amplify.jsonc...
-> Uploading files
OK Files uploaded in 5.9s

DeploymentID p6pwopw51h created in Environment preview!
  Visit:    URL Pending
  Monitor:  https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/deployments/preview/p6pwopw51h
The deployment URL will be shown once the deployment completes.
  -> Queued...
  -> In progress...
  OK Migrations applied in 21s (1 applied)
  OK Built in 32s
  OK Deployed in 12s
  OK Deployment succeeded! (1m 08s)

DeploymentID p6pwopw51h created in Environment preview!
  Visit:    https://preview-k4lg--opstrace-sentinel.amplify.app
  Monitor:  https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/deployments/preview/p6pwopw51h
A new URL can take up to a minute to reach every edge location, so the first visitors may see intermittent errors. No action is needed.
OK Backend READY on branch source-upload: 1 migration applied (20261229044834_create_opstrace_tables); /health answers 200 after 1s
OK https://preview-k4lg--opstrace-sentinel.amplify.app answers 200 after 3s
```

*(Note: `aws amplifygen3 db lint` requires a local PostgreSQL 16+ container or `--psql` binary, which was not installed in the local Windows environment.)*

---

## 4. Verify Cloud Backend, Migrations, Security Grants & `/api/health`

### App & Backend Status (`app get`)

```powershell
aws amplifygen3 app get --app opstrace-sentinel --region ap-southeast-2 --output json
```

```json
{
    "App": {
        "AppName": "opstrace-sentinel",
        "AppArn": "arn:aws:amplifygen3:ap-southeast-2:<REDACTED_ACCOUNT_ID>:app/opstrace-sentinel",
        "Web": {
            "BuildConfig": {
                "InstallCommand": "npm ci",
                "BuildCommand": "npx @aws-amplifygen3/adapter-nextjs",
                "RootDirectory": "./",
                "OutputDirectory": ".amplify"
            }
        },
        "Backend": {
            "MigrationsDirectory": "migrations",
            "Status": "READY"
        }
    },
    "Security": {
        "Firewall": "Secured by default"
    },
    "Environments": [
        {
            "name": "preview",
            "type": "PREVIEW",
            "url": "https://preview-k4lg--opstrace-sentinel.amplify.app",
            "applied_backend_config": {
                "BranchName": "source-upload",
                "Database": null,
                "Auth": "{\"appName\":\"opstrace-sentinel\",\"emailAndPassword\":{\"enabled\":true},\"trustedOrigins\":[\"http://localhost:3000\"]}"
            }
        },
        {
            "name": "production",
            "type": "PRODUCTION",
            "url": "https://opstrace-sentinel.amplify.app",
            "applied_backend_config": null
        }
    ]
}
```

### Applied Migrations (`migration list`)

```powershell
aws amplifygen3 migration list --app opstrace-sentinel -e preview --region ap-southeast-2
```

```text
Migrations for environment 'preview' of app 'opstrace-sentinel': 1 applied, 0 pending
  Latest migration run: SUCCEEDED (deployment p6pwopw51h)

  MIGRATION                              STATUS   APPLIED AT                  DEPLOYMENT
  20261229044834_create_opstrace_tables  applied  2026-12-29 10:24 UTC+05:30  p6pwopw51h
```

### Backend Endpoints & Least-Privilege Verification (`backend info`)

```powershell
# Keys/tokens redacted
BackendUrl=https://source-upload-918e94--opstrace-sentinel.backend.amplify.app
PublishableKey=[REDACTED]
```

- `GET https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/health` -> **HTTP 200**
- `GET https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/auth/get-session` (with `apikey` header) -> **HTTP 200** (`null`)
- Unauthenticated `GET https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/rest/workspaces` (with `apikey` header only, no user JWT) -> **PostgreSQL `42501` (`permission denied for table workspaces`)**, confirming `anon` has zero access and `public.workspaces` is registered in PostgREST behind `authenticated` grants + RLS.

### Live `preview` & Local `/api/health` Verification

`GET https://preview-k4lg--opstrace-sentinel.amplify.app/api/health` (and local `next start` with gitignored `.env.local` populated from `backend info`):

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

---

## 5. Deploy Commit `2b8baf6` to `preview` Only & Live Verification

### Deploy Command (`preview`)

```powershell
aws amplifygen3 deploy --app opstrace-sentinel --region ap-southeast-2
```

```text
Deploying to App "opstrace-sentinel"
-> Uploading files
OK Files uploaded in 3.0s

DeploymentID w7brbrp400 created in Environment preview!
  Visit:    https://preview-k4lg--opstrace-sentinel.amplify.app
  Monitor:  https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/deployments/preview/w7brbrp400
  -> Queued...
  -> In progress...
  OK Migrations applied in 21s (0 applied, 1 skipped)
  OK Built in 17s
  OK Deployed in 8.3s
  OK Deployment succeeded! (50s)
OK Backend READY on branch source-upload: no new migrations, 1 already applied; /health answers 200 after 1s
OK https://preview-k4lg--opstrace-sentinel.amplify.app answers 200 after 2s
```

### Active `preview` Deployment & `/api/health`

```powershell
aws amplifygen3 deployment list -e preview --app opstrace-sentinel --region ap-southeast-2 --output json
```

- Active deployment on `preview`: **`w7brbrp400`** (`Status: SUCCEEDED`, `Active: true`, `BranchName: source-upload`, `DomainName: https://w7brbrp400--opstrace-sentinel.amplify.app`, alias `https://preview-k4lg--opstrace-sentinel.amplify.app`; prior deployment `p6pwopw51h` marked `Active: false`).
- `GET https://preview-k4lg--opstrace-sentinel.amplify.app/api/health`:

```json
{"amplifyConfigured":false,"gen3Configured":true,"backendProvider":"amplify-gen3","llmConfigured":false,"llmProvider":"local-engine","cloudwatchConfigured":false,"ingestionMode":"SIMULATED","allowDemoMode":true,"forceLocalMode":false,"recommendedMode":"aws"}
```

### Live `preview` RLS Policy Verification (`anon` + Cross-User Isolation)

- Cross-user isolation (`SELECT`, `PATCH`, `DELETE` by ID across User A & User B on `workspaces`, `documents`, `incident_sessions`, `trace_steps`) returned `HTTP 200 []` in all directions; cross-owner `owner_id` spoof `INSERT` returned `HTTP 409 WRITE_CONFLICT`.
- Signed-out (`anon`) `GET`, `POST`, `PATCH`, `DELETE` with valid columns returned `HTTP 401 {"code":"42501",...}` (`permission denied for table ...`) across all four tables.
- All temporary test rows and test users were deleted after verification.

### Live `preview` Guided 5-Step Story & Auth UI Check

- **Guest walkthrough (Desktop `1280×860` & Phone `375×812`):** All 5 steps (`Alert` → `Investigate` → `Add evidence` → `Verdict` → `Report`) completed without login; `0` horizontal overflow on phone (`scrollWidth: 375, innerWidth: 375`); `0` console errors, `0` page errors, `0` failed requests.
- **Step 3 simulated samples:**
  - Healthy/noisy sample (`Load healthy/noisy sample`) stayed `insufficient_evidence` (`20% → 20%`, `+0 verified lines`, `Engine stayed refused — evidence still insufficient`).
  - DNS timeout sample (`Load DNS timeout sample`) upgraded to `grounded` (`20% → 63%`, `+1 verified line`, `"Likely cause, verify manually"`).
- **In-app Sign-Up / Persistence UI gap observed on `w7brbrp400`:** Clicking `AWS` in `TopBar` opened `AuthGateModal` showing the Gen 2 `amplify_outputs.json` missing-config notice because `src/app/page.tsx`, `src/lib/backend/index.ts`, `src/components/auth/AuthGateModal.tsx`, and `src/lib/amplify/gen3Adapter.ts` were still gated on `amplifyConfigured` / Cognito rather than hydrating the public Gen 3 runtime config and Better Auth JWT exchange (`/auth/token`) in the browser.

---

## 6. Gen 3 Browser Auth, Memory-Only JWT & Email Verification (`gen3-preview` → Deployment `p4slfbqfa7`)

Created branch `gen3-preview` from local work while keeping `main` cleanly at `origin/main` (`b2160f3`, untouched). Wired the browser Gen 3 auth & persistence fixes (`src/app/api/gen3/auth/route.ts`, `src/lib/amplify/gen3Adapter.ts`, `src/components/auth/AuthGateModal.tsx`, `src/components/layout/TopBar.tsx`, `src/app/page.tsx`, `amplify.jsonc`):
- Enabled `"requireEmailVerification": true` under `backend.auth.emailAndPassword` (`env.production` + root/`preview`).
- Kept the 15-minute PostgREST JWT strictly in JS memory (never `localStorage` or `sessionStorage`) backed by a same-origin `HttpOnly` session cookie on `/api/gen3/auth`, enforcing strict same-origin checks (`403` on foreign `Origin`, zero wildcard CORS headers).
- Relabeled the AWS mode toggle as auth & persistence only (`AWS · Auth/DB`, `"AWS mode: Amplify auth and storage; diagnosis runs on the deterministic engine"`) and removed all `"npx ampx sandbox"` fallback copy.

### Preview Deployments (`oihw0cc7m2` → `p4slfbqfa7`)

```powershell
aws amplifygen3 deploy --app opstrace-sentinel --region ap-southeast-2
```

- Deployment **`p4slfbqfa7`** succeeded on `preview` (`https://preview-k4lg--opstrace-sentinel.amplify.app`, `AppliedBackendConfig.Auth` verified with `"requireEmailVerification":true`).

### Acceptance, Negative RLS, CORS & Client Bundle Scan Results

- **Desktop (`1280×860`) & Phone (`375×812`) Acceptance (`https://preview-k4lg--opstrace-sentinel.amplify.app`):**
  - **Passed** both viewports: `sign-up` → `Verify your email before signing in` → unverified sign-in blocked (`HTTP 403`) → email verified → `sign-in` → per-user PostgreSQL workspace seeded (`checkout-core-prod` + 4 docs) → created incident (`Likely cause (pattern match) — verify manually`) → reload persisted signed-in state & saved incident → `sign-out` cleared session and returned to guest mode (`overflowCreate: false`, `overflowReload: false`, `0` Web Storage / `document.cookie` JWT leaks).
- **Negative RLS Checks (Direct API Calls on `preview`):**
  - **Passed:** Two verified test accounts isolated across `workspaces`, `documents`, `incident_sessions`, and `trace_steps` (`SELECT`/`PATCH`/`DELETE` returned `200 []`, `owner_id` spoof `INSERT` returned `409 WRITE_CONFLICT`); signed-out `anon` `GET`/`POST`/`PATCH`/`DELETE` with valid columns returned `HTTP 401` (`42501 permission denied`). Both test users and seeded rows deleted after verification.
- **CORS Origin Check:**
  - **Passed:** `POST /api/gen3/auth` with `Origin: https://evil.example.com` returned `403 Forbidden` (`{"error":"Origin not allowed."}`) with zero `Access-Control-Allow-Origin` header.
- **Built `.next/static` Client Bundle Secret Scan (15 files, counts only):**
  - `AKIA`: `0`, `ASIA`: `0`, private keys: `0`, `service_role`: `0`, LLM/AWS secret literals: `0`, `sk-`: `0`, publishable-format string (`hpk_`/`eyJ`): `1` (zero service/secret keys exposed).

