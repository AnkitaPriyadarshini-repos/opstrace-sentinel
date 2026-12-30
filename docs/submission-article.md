# OpsTrace Sentinel: A Rule-Based Incident Assistant That Refuses to Guess

*A rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) with no active LLM in production—built so engineers get verified log citations or an explicit `not enough evidence` refusal before touching production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)  
**GitHub Repo:** [https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel)  
**Category Tag:** `#workplace-efficiency`  

> **Scope & Honesty Disclosure:** At the live URL, **no LLM is configured (`llmConfigured: false`, `llmProvider: "local-engine"`)** and the built-in scenarios use **simulated incident logs and telemetry (`ingestionMode: "SIMULATED"`)**. Diagnosis recall is **`1/5` (`20%`)** on the 8-case inspected snapshot (and `2/10` on the untuned pre-registered baseline; `0/4` on frozen Held-Out v2) with **`0` wrong confident answers**.

![OpsTrace Sentinel live story landing screen](assets/live-story-step1-hero.png)

---

## The Problem & Who It Is For

OpsTrace Sentinel is built for **on-call SREs and platform engineers** triaging 3 a.m. outages when logs are incomplete. At 3:02 a.m., login endpoints fail with HTTP `504` (`JWKSFetchTimeout`) while upstream CoreDNS and VPC logs are missing. A generic AI assistant often scans an early healthy database pool metric in the bundle and suggests restarting Postgres—even when `auth-db-pool` sits at `24.0%` capacity (`active_conns=12/50`). Restarting a healthy database during an unrelated network fault drops active connections and turns a partial login degradation into a write outage.

**OpsTrace Sentinel** reverses that workflow inside a zero-login web workspace:
1. Evaluate healthy pools numerically and rule them out (`db-pool` at `24.0%`, `redis` at `p99=1.8ms`).
2. Stop at `insufficient_evidence` (`Refused — Missing Evidence`) and block unverified mutating actions such as **`Restart DB pool`**.
3. Surface copyable read-only diagnostic commands, let engineers paste or attach follow-up output, and re-run the same deterministic verification gate.

![Auth 504 refusal blocking Restart DB pool because Postgres metrics are healthy](assets/live-story-step2-refusal.png)

---

## How It Works (Deterministic Rules & Citation Gates)

Instead of appending links after free-form chat, OpsTrace Sentinel enforces structured verification across `src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`, and `src/lib/engine/signaturePack.ts`:

- **Three-Way Verdict Contract:** Every run ends in `grounded` (displayed strictly as **`Likely cause (pattern match) — verify manually`**), `insufficient_evidence` (lists missing telemetry and ruled-out components), or `no_failure_signature_found` (rendered verbatim as **`"No known failure signature matched. This is not evidence that the system is healthy."`**, reporting `"N lines scanned"`). Rule/verdict code was frozen at `8704d0e`; later commits only removed unused third-party LLM branches and restyled the workspace UI/e2e locators, leaving Amazon Bedrock (`amazon.nova-micro-v1:0`) behind `OPSTRACE_ENABLE_BEDROCK=true` (OFF in production).
- **Exact `line_id` + `snippetHash` Gate & Interactive Proof:** Every claim must bind to real 1-based line ranges and matching snippet hashes. Inside the workspace (**`Reasoning details`** -> **`Open Trace`**), clicking **`Audit Proof: Inject Bad Citation`** injects a synthetic line `999` citation so judges can watch `validator.ts` strip it fail-closed.
- **Context-Anchored Negation Guard (`src/lib/engine/negation.ts`):** Filters zero-count/negated telemetry (`cl_waiting=0`, `SERVFAIL count=0`) without suppressing real error idioms that include negation words (`"worker_connections are not enough"`, `"no space left on device"`).
- **Host- and Time-Scoped Evidence Correlation:** Upgrading the `Auth 504` refusal requires a DNS timeout tied to `idp-jwks.internal` within ±15 minutes (`dnsRecoveryUnseen.test.ts`), ignoring unrelated hosts and earlier recovered lookups.
- **Numbered `AnswerTrail` (`How this answer was reached`):** Both Step 4 of the guided story and the centered workspace result view show a 6-step plain-English audit trail detailing files read, first-pass gaps, cited lines matched, ruled-out causes, stripped citations, and next verification steps—while keeping raw **`Citations`** and **`Reasoning details`** collapsed by default.

| Guided Story Step 4 (`AnswerTrail`) | Restyled Empty Workspace & Results |
| --- | --- |
| ![Step 4 showing Likely cause, verify manually, Simulated sample data, and How this answer was reached](assets/live-story-step4-verdict-trail.png) | ![Empty workspace with New investigation sidebar and two example chips](assets/live-workspace-empty.png) |

---

## The "Aha" Moment: Catching a Wrong Billing Diagnosis

The turning point came from an unexpected wrong diagnosis recorded as a permanent regression guard in `src/lib/__tests__/analyzerRegression.test.ts`. When testing a custom `billing-gateway.log` / `billing-worker` incident mentioning `PgBouncer`, `order_audit_events`, and HTTP `502`—but lacking blocking PID or slow-SQL evidence—early pattern matching injected the canned `checkout-api` / `v2.18.4` / `PR #4821` diagnosis and suggested a checkout rollback for an unrelated `billing` service (and similarly treated `cl_waiting=40` alone as sufficient root cause).

Seeing OpsTrace attribute a `billing` outage to `checkout-api` proved that matching surface error strings is unsafe. That forced the core design: strictly separate *symptom observed* (`502`, `cl_waiting=40`) from *causal mechanism supported*, enforce entity- and line-bound `line_id` + `snippetHash` validation, and fail closed at `insufficient_evidence` whenever causal proof is missing.

---

## How AWS Amplify Gen 3 Is Used

OpsTrace Sentinel deploys Next.js 16 App Router on **AWS Amplify Gen 3 (`ap-southeast-2`)** using [`amplify.jsonc`](../amplify.jsonc), `@aws-amplifygen3/adapter-nextjs`, and five additive SQL migrations in [`migrations/`](../migrations/):

![Redacted AWS Amplify Gen 3 Console showing opstrace-sentinel live](assets/amplify-gen3-console-redacted.png)

- **Managed PostgreSQL 16 + Row Level Security:** Four tables (`workspaces`, `documents`, `incident_sessions`, `trace_steps`) enforce `(select auth.uid()) = owner_id` RLS policies for `authenticated` users with zero `anon` grants (`42501` confirmed by direct API checks). Database triggers enforce per-user workspace/document/session/byte quotas, and cascade deletes (`Delete session`, `Delete workspace`) clear stored excerpts cleanly.
- **Better Auth, `HttpOnly` Cookies & Cold-Start Handling:** Sign-in enforces verified emails (`requireEmailVerification: true`). PostgREST JWTs stay in memory (`0` Web Storage token leaks), while `/api/gen3/auth` sets `HttpOnly`, `Secure`, `SameSite=Lax` cookies and rejects foreign `Origin` headers (`403`). When the free-tier database sleeps after inactivity, `OpsTraceDashboard` runs bounded waking retries (`"Waking the database, a few seconds"`) and exposes an explicit Retry error rather than silently dropping to `localStorage`.
- **Automated Verification:** **148/148** Vitest tests across **24** suites (`npm test`), **4/4** golden evals (`npm run eval`), `npm run typecheck`, `npm run lint`, `10/10` unfamiliar unmatched public-log refusals (`unfamiliarLogs.test.ts`), and Playwright + `axe-core` E2E checks against live production (including two-user UI + Data API RLS isolation and `0` critical / `0` serious accessibility violations). Note that the CLI-created `AmplifyGen3Execution` role defaults to `PowerUserAccess` and would be scoped via `aws amplifygen3 env edit --role-arn` for least privilege.

---

## How the AWS Agent Toolkit `aws-amplify` Skill Was Used

Only what is directly recorded in [`docs/evidence/aws-agent-toolkit-amplify-skill-proof.md`](evidence/aws-agent-toolkit-amplify-skill-proof.md) is claimed here:

- On `2026-12-30`, `aws agent-toolkit list-installed-skills` and `aws agent-toolkit get-skill-metadata --skill-name aws-amplify --region us-east-1` verified the local `aws-amplify` skill (`skillVersion: "v3"`).
- During the `2026-12-30` hardening pass, `SKILL.md` and `9` reference documents (`backend-auth-users.md`, `backend-auth-policies.md`, `backend-auth-data-api.md`, `backend-database-cloud.md`, `backend-troubleshooting-deployed.md`, `backend-endpoint.md`, `backend-available.md`, `core-env.md`, `backend-deploy.md`) were read to guide three specific tasks: implementing repeatable two-user RLS isolation tests, handling deployed backend `PAUSED`/`RESUMING` `503` cold starts cleanly, and replacing CSP wildcards with exact backend origins.
- As [`docs/evidence/aws-agent-toolkit-amplify-skill-proof.md`](evidence/aws-agent-toolkit-amplify-skill-proof.md) explicitly notes, no `mcp_config.json` MCP server was active, and earlier provisioning commits prior to `2026-12-30` (logged manually in [`docs/amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md)) have no AWS Agent Toolkit MCP log.

---

## Practical Tip for Amplify Gen 3 Builders

Keep `connect-src` in `next.config.ts` locked to the **exact** host parsed from `AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLIC_URL` instead of using `*.amplify.app` or `*.amazonaws.com` wildcards, and fail a Playwright E2E test on any `securitypolicyviolation` event during live sign-in (`e2e/story-flow.spec.ts`). Better Auth session calls and PostgREST requests hit a separate backend subdomain from the Next.js hosting domain, so asserting `securitypolicyviolation === []` in CI catches CSP/environment drift before users hit silent save failures.

---

## Benchmarks & Evaluation Discipline

We separate untuned baselines from rule sets expanded after inspecting misses:

1. **8-Case Inspected Snapshot (`src/lib/__tests__/heldOutEval.test.ts`):** **`1/5` (`20%`)** diagnosis recall (`4` false refusals on unseen TLS cert expiry, Redis OOM, DNS SERVFAIL, HTTP 429), `3/3` correct refusals, **`0` wrong confident answers**, `25/25` citations.
2. **Untuned Pre-Registered 15-Case Baseline (`src/data/preRegisteredBenchmark12.ts`, `2cc05f3`, AI-drafted; author review pending):** **`2/10`** overall recall (`0/7` unseen classes, `2/3` format variants), `8` false refusals, `5/5` non-failure safety (`0` wrong confident), `44/44` citations.
3. **Held-Out Benchmark v2 (`df90898`, frozen vs `8704d0e`):** **`2/8` (`25%`)** exact 3-way verdict match (`hv2-03`, `hv2-04`), **`0/4`** diagnosis recall (`4` conservative false refusals), **`0/4` wrong confident answers**, `42/42` citations, and **`1/6` false reassurance** (`hv2-02`; [`docs/evidence/heldout-v2-raw-output-df90898.txt`](evidence/heldout-v2-raw-output-df90898.txt)). All 8 `hv2` cases were AI-drafted and frozen prior to one-shot evaluation.
4. **Dev Set v3 (`44786b6`) & Dev Set v3.1 (*rules written with knowledge of these cases; measures coverage, not generalization*):** `dev set v3` reached `9/10` (`6/7` unseen, `3/3` variants, `0` wrong confident); `dev set v3.1` anchored `negation.ts` against positive failure idioms (`"not enough"`, `"no space left"`) to reach **`10/10`** coverage (`7/7` unseen, `3/3` variants, `5/5` safety, `44/44` citations), after which engine rules were **frozen**.
5. **Companion Regression, DNS Progression & 9-Case 3-Way Run:** `scripts/benchmark-15.ts` (`5/5` diagnoses, `10/10` refusals, `0` wrong confident, `Rule of Three: 3/15`); DNS correlation progressed from `1/5` -> **tuned dev set, not held out** (`4/5` in `evidenceLoopHoldout.test.ts`, `ho-1` safe refusal) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat `Rule of Three: 3/4` up to ~75%); and the historical `0c1d390` 3-way run (`docs/benchmark-results.md`) used `gemini-3.5-flash-lite` via `LLM_PROVIDER=gemini` because Amazon Bedrock returned `NOT_AUTHORIZED`:

| Setup (`0c1d390`, 9 unseen cases) | Diagnoses | Refusals | Wrong Confident | False Refusals | Citations |
| --- | --- | --- | --- | --- | --- |
| **(a) Rules Only (Deterministic Local Engine)** | `1 / 6` | `3 / 3` | `0` | `5` | `38 ok / 0 unverified` |
| **(b) Gemini (`gemini-3.5-flash-lite`) Alone (Un-gated)** | `6 / 6` | `2 / 3` | `0` | `0` | `24 ok / 0 unverified` |
| **(c) Gemini (`gemini-3.5-flash-lite`) + Citation/Refusal Gate** | `6 / 6` | `2 / 3` | `1` (`unseen-08`) | `0` | `25 ok / 0 unverified` |

---

## What It Costs to Run

Verified via read-only AWS CLI checks (`2026-12-01` through `2026-12-31` Cost Explorer, `aws budgets describe-budgets`, and `aws amplifygen3 branch get --name production -e production` sampled `2026-12-30T23:15+05:30`):

| Service / Component | Measured Usage / Cost | Basic Allowance & Controls |
| --- | --- | --- |
| **AWS Cost Explorer (`2026-12-01`–`2026-12-31`, `Estimated: true`)** | **`$0.00 USD`** net (`-0.0000000108 USD`) | `$0/mo` Amplify Gen 3 Basic tier (`5` vCPU-hrs, `400` GB-hrs hosting) |
| **AWS Budgets (`opstrace-sentinel-monthly-5usd`)** | `$0.00` actual / `$5.00` limit | Alerts at `$1` & `$3` actual, `$5` forecast |
| **Amplify Gen 3 Postgres (`production`)** | **`9,831,667` bytes (~`9.38 MiB`)** · **`2.79` BCU-hrs** (`2` connections) | `1 GB` storage · `100` BCU-hrs/backend/month (sleeps when idle; pauses at limits) |
| **Deterministic Rules Engine** | `$0.00` | Runs in-process inside Next.js API routes; zero LLM calls |
| **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | **Off in production (`$0.00`)** | Billed separately per token when enabled; caps (`5/hr` IP, `20/day` user, `200/day` global), PII redaction, and [`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json) (JSON template only, not deployed) |

---

## Known Limits, Field Notes & What I'd Do Differently

- **Known Limits:**
  - **No active LLM in production:** Unfamiliar failure signatures return conservative refusals (`1/5` snapshot recall; `2/10` pre-registered recall; `0/4` Held-Out v2 recall).
  - **Provenance ≠ causal truth:** Verified `line_id` + `snippetHash` proves excerpt accuracy only. Co-occurring unrelated DB queries (`ClientRead` or small-table `seq_scan`) can still match a PgBouncer/pool pattern; engineers must verify before acting.
  - **Persistence & deletion scope:** Signed-in PostgreSQL sessions keep cited excerpts and diagnosis text with no auto-expiry (`Delete session` / `Delete workspace` cascades); guest logs stay in browser `window.localStorage` (`opstrace:local:*`) while evaluation hits `/api/analyze` over HTTPS.
  - **Hardening roadmap:** Scope `AmplifyGen3Execution` (`PowerUserAccess`) to least privilege and adopt nonce-based CSP.
- **Unedited Peer / Stranger Notes:**

[STRANGER TEST NOTES]

- **What I Would Do Differently Next Time:**
  1. Write human-authored held-out incident captures **before** writing any forensic signature rule, avoiding post-hoc dev-set iteration on unfamiliar classes.
  2. Verify AWS account Bedrock model authorization on Day 1 rather than after building the full Bedrock synthesis guardrail path.
  3. Set up the AWS Agent Toolkit skill workflow from the first commit instead of adding it partway through hardening, and design the single centered workspace + `AnswerTrail` before building auxiliary panels.
