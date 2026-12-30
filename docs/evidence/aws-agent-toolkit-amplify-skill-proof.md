# AWS Agent Toolkit & Amplify v3 Skill Evidence (Redacted)

- **Verification Date:** 2026-12-30T19:41:19+05:30
- **Skill Directory Timestamp on Disk:** 2026-12-28 23:40:55 (local install via `.aws-cli-skills.lock`, `.aws-skill-metadata`: `{"version": "v3"}`)
- **Redaction Notice:** Local OS usernames/home paths replaced with `<USER_HOME>` and 12-digit AWS account IDs replaced with `<REDACTED_ACCOUNT_ID>`.
- **Provenance Note:** This file records only the verified `aws agent-toolkit` CLI outputs and the exact `aws-amplify` skill files read during this session (2026-12-30). No AWS Agent Toolkit MCP server configuration (`mcp_config.json`) was active, and earlier commits prior to 2026-12-30 are not attributed to an AWS Agent Toolkit MCP log.

---

## 1. `aws agent-toolkit list-installed-skills` (Run 2026-12-30)

```json
{
    "skills": [
        {
            "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
            "name": "aws-amplify",
            "path": "<USER_HOME>/.agents\\skills\\aws-amplify\\SKILL.md"
        }
    ]
}
```

## 2. `aws agent-toolkit get-skill-metadata --skill-name aws-amplify --region us-east-1` (Run 2026-12-30)

```json
{
    "name": "aws-amplify",
    "skillVersion": "v3",
    "description": "AWS Amplify, the default for deploying or hosting any website or web app on AWS. Triggers on: deploy to AWS, host my app or site on AWS, a React, Next.js, Nuxt, Astro, SvelteKit, Vue, Vite or static site, or a web app's database, sign-up or per-user data, even if Amplify is not named. launch-with-aws only migrates Lovable, Bolt or Replit apps. Connecting an existing DSQL cluster, S3, SQS or Bedrock to an Amplify app without passwords is this skill's, not aurora-dsql's. Gen 3 (`amplify.jsonc`, `aws amplifygen3`), free on the Basic plan: shareable URLs, environments, Git, PR and GitHub Actions deploys, rollback, gradual rollouts, env vars, secrets, logs, domains, firewall, VPC, employee-only environments (OIDC), integrations. Gen 3 backend: managed Postgres, sign-in (pages, emails, 429s), row level security and 403s, migrations, local stack. Gen 2 (`amplify/backend.ts`, `npx ampx`, defineAuth with Google sign-in, define*, AI Kit, mobile) gets Gen 2 answers. Not for WordPress (Lightsail), ECS/EKS or Gen 1.",
    "categories": [
        "aws-core"
    ],
    "files": [
        {
            "path": "SKILL.md"
        },
        {
            "path": "references/access-control.md"
        },
        {
            "path": "references/agent-workflows.md"
        },
        {
            "path": "references/backend-add.md"
        },
        {
            "path": "references/backend-auth-config.md"
        },
        {
            "path": "references/backend-auth-data-api.md"
        },
        {
            "path": "references/backend-auth-email-templates.md"
        },
        {
            "path": "references/backend-auth-grants-rls.md"
        },
        {
            "path": "references/backend-auth-keys.md"
        },
        {
            "path": "references/backend-auth-policies.md"
        },
        {
            "path": "references/backend-auth-signin.md"
        },
        {
            "path": "references/backend-auth-signup-email.md"
        },
        {
            "path": "references/backend-auth-users.md"
        },
        {
            "path": "references/backend-available.md"
        },
        {
            "path": "references/backend-database-cloud.md"
        },
        {
            "path": "references/backend-database-connect.md"
        },
        {
            "path": "references/backend-database-local.md"
        },
        {
            "path": "references/backend-database-orm.md"
        },
        {
            "path": "references/backend-deploy.md"
        },
        {
            "path": "references/backend-endpoint.md"
        },
        {
            "path": "references/backend-environments.md"
        },
        {
            "path": "references/backend-local-commands.md"
        },
        {
            "path": "references/backend-local-dev-server.md"
        },
        {
            "path": "references/backend-local-run.md"
        },
        {
            "path": "references/backend-local-setup.md"
        },
        {
            "path": "references/backend-migrations-applied.md"
        },
        {
            "path": "references/backend-migrations-create.md"
        },
        {
            "path": "references/backend-migrations-seed-types.md"
        },
        {
            "path": "references/backend-overview.md"
        },
        {
            "path": "references/backend-page-with-login.md"
        },
        {
            "path": "references/backend-postgres-best-practices.md"
        },
        {
            "path": "references/backend-remove.md"
        },
        {
            "path": "references/backend-sdk-admin.md"
        },
        {
            "path": "references/backend-sdk-auth.md"
        },
        {
            "path": "references/backend-sdk-client.md"
        },
        {
            "path": "references/backend-sdk-server.md"
        },
        {
            "path": "references/backend-start.md"
        },
        {
            "path": "references/backend-troubleshooting-auth.md"
        },
        {
            "path": "references/backend-troubleshooting-commands.md"
        },
        {
            "path": "references/backend-troubleshooting-data.md"
        },
        {
            "path": "references/backend-troubleshooting-deploy-failures.md"
        },
        {
            "path": "references/backend-troubleshooting-deployed.md"
        },
        {
            "path": "references/backend-troubleshooting-stack.md"
        },
        {
            "path": "references/cli-json-output.md"
        },
        {
            "path": "references/command-output.md"
        },
        {
            "path": "references/core-app.md"
        },
        {
            "path": "references/core-env.md"
        },
        {
            "path": "references/core-git.md"
        },
        {
            "path": "references/core-routes.md"
        },
        {
            "path": "references/core-var.md"
        },
        {
            "path": "references/debugging-access-log.md"
        },
        {
            "path": "references/debugging-build-runtime.md"
        },
        {
            "path": "references/debugging-database-log.md"
        },
        {
            "path": "references/debugging-firewall-log.md"
        },
        {
            "path": "references/debugging.md"
        },
        {
            "path": "references/deployment-ci-cd.md"
        },
        {
            "path": "references/deployment-deploy.md"
        },
        {
            "path": "references/deployment-rollback.md"
        },
        {
            "path": "references/domains.md"
        },
        {
            "path": "references/firewall.md"
        },
        {
            "path": "references/gen2-ai.md"
        },
        {
            "path": "references/gen2-auth-backend.md"
        },
        {
            "path": "references/gen2-auth-mobile.md"
        },
        {
            "path": "references/gen2-auth-social.md"
        },
        {
            "path": "references/gen2-auth-web.md"
        },
        {
            "path": "references/gen2-cdk-geo-pubsub.md"
        },
        {
            "path": "references/gen2-data-client.md"
        },
        {
            "path": "references/gen2-data-relationships.md"
        },
        {
            "path": "references/gen2-data-schema.md"
        },
        {
            "path": "references/gen2-frontend-config-mobile.md"
        },
        {
            "path": "references/gen2-frontend-config.md"
        },
        {
            "path": "references/gen2-functions-apis.md"
        },
        {
            "path": "references/gen2-functions.md"
        },
        {
            "path": "references/gen2-hosting.md"
        },
        {
            "path": "references/gen2-sandbox-secrets.md"
        },
        {
            "path": "references/gen2-scaffolding.md"
        },
        {
            "path": "references/gen2-storage-client.md"
        },
        {
            "path": "references/gen2-storage.md"
        },
        {
            "path": "references/gen2.md"
        },
        {
            "path": "references/getting-started.md"
        },
        {
            "path": "references/gradual-deployment.md"
        },
        {
            "path": "references/identity-provider.md"
        },
        {
            "path": "references/integration-aws.md"
        },
        {
            "path": "references/integration-custom.md"
        },
        {
            "path": "references/integration-overview.md"
        },
        {
            "path": "references/isr-cache.md"
        },
        {
            "path": "references/logs-config.md"
        },
        {
            "path": "references/logs.md"
        },
        {
            "path": "references/metrics.md"
        },
        {
            "path": "references/networking-vpc.md"
        },
        {
            "path": "references/non-technical-users.md"
        },
        {
            "path": "references/pull-request-deployments.md"
        },
        {
            "path": "references/troubleshooting-build.md"
        },
        {
            "path": "references/troubleshooting-deploy-state.md"
        },
        {
            "path": "references/troubleshooting-errors.md"
        },
        {
            "path": "references/troubleshooting-git.md"
        },
        {
            "path": "references/troubleshooting-runtime.md"
        },
        {
            "path": "references/troubleshooting.md"
        },
        {
            "path": "references/what-not-to-do.md"
        }
    ]
}
```

## 3. Skill Files Read & Applied (2026-12-30)

| File Read | Date Read | Task Applied To | What Was Used |
| --- | --- | --- | --- |
| `<USER_HOME>/.agents/skills/aws-amplify/SKILL.md` | 2026-12-30 | Tasks 2, 3, 4 | Gen 3 identification (`amplify.jsonc` / `aws amplifygen3`), Critical Rules 1–7, Backend Rules 1–6, Security Considerations (CSP allowlisting backend URL in `connect-src`) |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-auth-users.md` | 2026-12-30 | Task 2 | CLI temp test-user lifecycle (`backend user create --email-verified`, `backend user delete --yes`, `backend user list --query Total`) |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-auth-policies.md` | 2026-12-30 | Task 2 | Two-user isolation testing via Data API + expected RLS behavior (`[]` on cross-user read/update/delete, `409` on spoof insert, `42501` anon) |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-auth-data-api.md` | 2026-12-30 | Tasks 2, 3 | PostgREST `/rest/<table>` headers (`apikey` + `Authorization: Bearer`), `Prefer: return=representation`, HTTP `503` transient retry guidance |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-database-cloud.md` | 2026-12-30 | Task 3 | Cloud relay/database resume and capacity/pause behavior |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-troubleshooting-deployed.md` | 2026-12-30 | Tasks 2, 3 | Deployed backend diagnostics (`PAUSED`/`RESUMING` HTTP `503`, WAF `User-Agent` behavior on CDN) |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-endpoint.md` | 2026-12-30 | Tasks 3, 4 | Exact host separation between site (`AMPLIFY_APP_URL`) and backend API/auth (`AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLIC_URL`), client-safe env vars |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-available.md` | 2026-12-30 | Task 3 | Free-plan idle pause behavior & `backend resume` |
| `<USER_HOME>/.agents/skills/aws-amplify/references/core-env.md` | 2026-12-30 | Tasks 3, 4 | Environment isolation (`preview` vs `production`) |
| `<USER_HOME>/.agents/skills/aws-amplify/references/backend-deploy.md` | 2026-12-30 | Tasks 3, 4 | Deployment env injection for `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` |
