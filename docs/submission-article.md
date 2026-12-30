# OpsTrace Sentinel: A Rule-Based Incident Assistant That Refuses to Guess

*A rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) with no LLM configured in production—giving engineers verified log citations or an explicit `insufficient_evidence` refusal before changing production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **Tag:** `#workplace-efficiency`

> **Scope Disclosure:** Live production runs deterministically with **no active LLM (`llmConfigured: false`, `llmProvider: "local-engine"`)** on **simulated incidents (`ingestionMode: "SIMULATED"`)**. Because the engine is precision-first, unfamiliar-log recall on our 8-case inspected snapshot is **`1/5` (`20%`)** (and `2/10` untuned pre-registered; `0/4` Held-Out v2) with **`0` wrong confident answers**.

![OpsTrace Sentinel live landing story screen](assets/live-story-step1-hero.png)

## The Problem & Who It Helps

At 3 a.m., an on-call SRE or platform engineer faces HTTP `504` login timeouts (`JWKSFetchTimeout`) without upstream DNS or VPC logs. Generic copilots often see Postgres mentioned and advise restarting the pool—even when `auth-db-pool` sits at `24.0%` (`active_conns=12/50`). Restarting healthy Postgres turns a DNS stall into a write outage. OpsTrace Sentinel flips that flow without login: rule out healthy pools numerically, stop at `insufficient_evidence`, block **`Restart DB pool`**, output read-only checks, and re-verify follow-up logs.

![Step 2 refusal blocking Restart DB pool with cited Postgres metrics](assets/live-story-step2-refusal.png)

## How It Works

Requests pass through deterministic verification (`src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`, `src/lib/engine/signaturePack.ts`):

- **Three-Way Verdicts:** Outputs classify into `grounded` (**`Likely cause (pattern match) — verify manually`**), `insufficient_evidence`, or `no_failure_signature_found` (**`"No known failure signature matched. This is not evidence that the system is healthy."`**, `"N lines scanned"`). Rules stayed frozen at `8704d0e`; later commits removed unused third-party LLM branches and restyled the UI, leaving Amazon Bedrock (`amazon.nova-micro-v1:0`) behind `OPSTRACE_ENABLE_BEDROCK=true` (OFF in production).
- **Exact Citations & `AnswerTrail`:** Claims bind to 1-based line ranges and `snippetHash` digests. Step 4 and the centered workspace render a 6-step **`How this answer was reached`** trail (`AnswerTrail`), keeping raw **`Citations`** and **`Reasoning details`** collapsed—where **`Audit Proof: Inject Bad Citation`** injects line `999` live so evaluators watch it stripped fail-closed.
- **Negation, Scope & Allowlist:** `src/lib/engine/negation.ts` filters zero-count noise (`cl_waiting=0`) without dropping failure idioms (`"worker_connections are not enough"`, `"no space left on device"`). Upgrading `Auth 504` requires a host- and ±15m-matched DNS timeout (`dnsRecoveryUnseen.test.ts`), and follow-up commands pass a read-only allowlist.

| Story Step 4 (`AnswerTrail`) | Workspace View (`Skip story`) |
| --- | --- |
| ![Step 4 showing Likely cause, verify manually and AnswerTrail](assets/live-story-step4-verdict-trail.png) | ![Empty workspace with New investigation sidebar and two example chips](assets/live-workspace-empty.png) |

## The "Aha" Moment: Wrong Billing Diagnosis

During an AI code review of early analyzer behavior, a subtle bug stood out—and fixing and testing it myself shaped the entire architecture (`src/lib/__tests__/analyzerRegression.test.ts`). When given a custom `billing-gateway.log` / `billing-worker` bundle mentioning `PgBouncer`, `order_audit_events`, and `502` (or `cl_waiting=40` without slow-SQL or `blocking_pid` proof), pattern heuristics leaked the canned `checkout-api` / `v2.18.4` / `PR #4821` rollback diagnosis. Seeing an unrelated `billing` outage attributed to `checkout-api` proved surface keyword matching is dangerous, driving our strict split between *symptom observed* and *causal mechanism supported* alongside entity- and hash-bound citations.

## How AWS Amplify Gen 3 Is Used

OpsTrace Sentinel hosts Next.js 16 on **AWS Amplify Gen 3 (`ap-southeast-2`)** using [`amplify.jsonc`](../amplify.jsonc), `@aws-amplifygen3/adapter-nextjs`, and five migrations in [`migrations/`](../migrations/):

![Redacted AWS Amplify Gen 3 Console showing opstrace-sentinel live](assets/amplify-gen3-console-redacted.png)

- **Managed Postgres 16 + RLS:** `workspaces`, `documents`, `incident_sessions`, and `trace_steps` enforce `(select auth.uid()) = owner_id` policies (`42501` on `anon`), per-user byte/row quotas, and cascade deletes (`Delete session`, `Delete workspace`).
- **Auth, Cold-Start Retries & Tests:** Better Auth requires verified email (`HttpOnly`, `Secure`, `SameSite=Lax` cookies; foreign-`Origin` `403`), keeps PostgREST JWTs in memory only, retries paused free-tier wakeups visibly without falling back to `localStorage`, and blocks SSRF on `POST /api/dispatch`. **148/148** tests across **24** suites, **4/4** golden evals, `10/10` unmatched-log refusals, and Playwright + `axe-core` checks (including live two-user UI/Data API isolation and `0` critical/serious violations) pass cleanly. `AmplifyGen3Execution` (`PowerUserAccess`) would be scoped via `aws amplifygen3 env edit --role-arn`.

## AWS Agent Toolkit `aws-amplify` Skill Proof

Only what [`docs/evidence/aws-agent-toolkit-amplify-skill-proof.md`](evidence/aws-agent-toolkit-amplify-skill-proof.md) shows is claimed: on `2026-12-30`, `aws agent-toolkit list-installed-skills` and `get-skill-metadata --skill-name aws-amplify` confirmed `skillVersion: "v3"`, and `SKILL.md` plus `9` reference files (`backend-auth-users.md`, `backend-auth-policies.md`, `backend-auth-data-api.md`, `backend-database-cloud.md`, `backend-troubleshooting-deployed.md`, `backend-endpoint.md`, `backend-available.md`, `core-env.md`, `backend-deploy.md`) guided two-user RLS isolation tests, cold-start retries, and exact CSP origins. No `mcp_config.json` server was active, and earlier provisioning before `2026-12-30` ([`amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md)) has no Agent Toolkit MCP log.

**Practical Tip:** Derive CSP `connect-src` in `next.config.ts` from `AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLIC_URL` instead of wildcards, and assert `securitypolicyviolation === []` in Playwright during live sign-in.

## Recall Benchmarks & Cost

- **8-case inspected snapshot (`heldOutEval.test.ts`):** **`1/5` (`20%`)** recall (`4` false refusals), `3/3` refusals, `0` wrong confident, `25/25` citations.
- **Untuned pre-registered 15-case baseline (`2cc05f3`):** **`2/10`** recall (`0/7` unseen, `2/3` format variants), `5/5` safety, `0` wrong confident, `44/44` citations.
- **Held-Out v2 (`df90898`, frozen vs `8704d0e`):** **`2/8` (`25%`)** exact match (`0/4` recall, `0/4` wrong confident, **`1/6` false reassurance** on `hv2-02`, `42/42` citations, [`heldout-v2-raw-output-df90898.txt`](evidence/heldout-v2-raw-output-df90898.txt)).
- **Dev Set v3 (`44786b6`) & v3.1 (*rules written with knowledge of these cases; measures coverage, not generalization*):** `9/10` -> **`10/10`** (`7/7` unseen, `3/3` variants, `5/5` safety, `44/44` citations; rules frozen post-commit). Companion sets: `scripts/benchmark-15.ts` (`5/5` & `10/10`, `Rule of Three: 3/15`); DNS correlation `1/5` -> `4/5` (**tuned dev set, not held out**) -> **`4/4`** (`dnsRecoveryUnseen.test.ts`, `Rule of Three: 3/4`); `10/10` unfamiliar refusals; historical `0c1d390` 3-way (`docs/benchmark-results.md`): rules `1/6` & `3/3` (`0` wrong confident) vs removed `gemini-3.5-flash-lite` `6/6` & `2/3` (`1` wrong confident with gate; Bedrock `NOT_AUTHORIZED`).
- **Running Cost (`2026-12-01`–`2026-12-31`):** Cost Explorer **`$0.00 USD`** (`-0.0000000108 USD`, `Estimated: true`) on Amplify Gen 3 Basic (`$0/mo`), Budget `opstrace-sentinel-monthly-5usd` at `$0.00 / $5.00`, production Postgres at **`9,831,667` bytes (~`9.38 MiB`)** of `1 GB` and **`2.79` BCU-hrs** of `100` BCU-hrs (`2026-12-30`). Bedrock is OFF (`$0.00`; un-deployed [`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json)).

## Known Limits, Field Notes & Next Steps

- **Limits:** No LLM in production (`1/5` snapshot recall); verified `line_id` + `snippetHash` proves excerpt accuracy, not causal truth (`ClientRead` or small-table scans still need human verification); signed-in Postgres sessions keep excerpts until **Delete session** / **Delete workspace** (`guest` uses `window.localStorage` + HTTPS `/api/analyze`); nonce CSP and least-privilege IAM remain roadmap items.
- **Unedited Peer / Stranger Notes:**

[STRANGER TEST NOTES]

- **What I Would Do Differently:** Write human-authored held-out incidents *before* any rule, check Bedrock eligibility on Day 1, enable the AWS Agent Toolkit workflow upfront, and build the focused workspace + `AnswerTrail` first.
