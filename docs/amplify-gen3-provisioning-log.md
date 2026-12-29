# AWS Amplify Gen 3 Provisioning & Skill Proof Log

- **Repository:** `AnkitaPriyadarshini-repos/opstrace-sentinel` (branch `main`, base commit `5c82883`)
- **App Name:** `opstrace-sentinel` (`arn:aws:amplifygen3:ap-southeast-2:008378743517:app/opstrace-sentinel`)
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
    "UserId": "008378743517",
    "Account": "008378743517",
    "Arn": "arn:aws:iam::008378743517:root"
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
        "AppArn": "arn:aws:amplifygen3:ap-southeast-2:008378743517:app/opstrace-sentinel",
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
KeyPrefix=eyJ0eXAiOiJK...[REDACTED]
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
