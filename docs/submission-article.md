# OpsTrace Sentinel: An Incident Copilot That Refuses to Guess—and Tells You What to Check Next

*An incident triage copilot built on Next.js 16 and AWS Amplify Gen 3 that stops at `insufficient_evidence` when logs lack causal proof, validates every claimed line against an exact `line_id` and `snippetHash`, and derives read-only commands so engineers verify root cause before changing production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)  
**GitHub Repo:** [https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel)  
**Demo Video:** [DEMO_VIDEO_URL]  
**Category Tag:** `#workplace-efficiency`  

---

## Overview & Why It Matters

At 3:02 a.m., login requests return `504 Gateway Timeout` while upstream identity logs are missing. Under time pressure, an un-gated copilot often spots an early Postgres metric in the bundle and recommends restarting the database pool—even when Postgres connections sit at 24% capacity. Restarting a healthy pool turns a localized network fault into a broader write outage.

**OpsTrace Sentinel** reverses that workflow inside a zero-login web workspace:
1. Evaluate healthy pools numerically and rule them out (`db-pool` at `24.0%`, `redis` at `p99=1.8ms`).
2. Refuse at `insufficient_evidence` when causal telemetry is absent, blocking mutating fixes such as `Restart DB pool`.
3. Output read-only diagnostic commands, let engineers paste output inline, and re-run the same fail-closed verification gate.

![OpsTrace Sentinel welcome screen showing the 3 a.m. incident prompt](PASTE_SCREENSHOT_1_URL)

---

## 1. Technical Innovation & Originality

Instead of appending unverified links after synthesis, OpsTrace Sentinel forces outputs through deterministic verification (`src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`):

- **Three-Way Verdict Contract:** Outcomes classify into `grounded` (shown strictly as **`Likely cause (pattern match) — verify manually`**), `insufficient_evidence` (lists missing signals and refuted hypotheses), or `no_failure_signature_found` (reports `"N lines scanned"` rather than claiming the system is healthy).
- **Exact `line_id` + `snippetHash` Gate:** Every claim cites 1-based line ranges and digests. Clicking **`Audit Proof: Inject Bad Citation`** injects a synthetic line `999` live so evaluators can watch `validator.ts` strip it fail-closed.
- **Context-Anchored Negation Guard (`src/lib/engine/negation.ts`):** Filters zero-count or negated telemetry (`cl_waiting=0`, `SERVFAIL count=0`) without suppressing positive error idioms that contain negation words (`"worker_connections are not enough"`, `"no space left on device"`).
- **Host- and Time-Scoped Correlation:** Upgrading the `Auth 504` refusal requires an explicit-timestamp DNS failure tied to the failing host (`idp-jwks.internal`) within ±15 minutes, ignoring unrelated hosts or earlier recovered alerts (`dnsRecoveryUnseen.test.ts`).
- **Read-Only Command Allowlist:** Suggested follow-up diagnostics pass an allowlist rejecting mutating verbs (`restart`, `delete`, `drop`, `apply`, `undo`).

### The "Aha" Moment

> [AUTHOR TO WRITE: Describe the specific moment during building or testing when the core idea clicked. Answer concretely:
> - Which misleading log line or false positive made you prioritize refusal + read-only follow-ups over free-form chat?
> - What happened when a negation edge case (`"not enough"` or `cl_waiting=40` alone) challenged your assumptions?
> - How did separating *symptom observed* from *root cause supported* shape the workspace (`Start the 3 a.m. incident` and `Restart DB pool`)?
> - Which guard (`line_id` + `snippetHash` stripping or host/time-window DNS correlation) captures that lesson?]

---

## 2. Craft & Execution

![Auth 504 Refusal card showing refuted DB and Redis checks, missing telemetry, read-only commands, and Paste output to re-check](PASTE_SCREENSHOT_2_URL)

### AWS Amplify Gen 3 & Security Posture

OpsTrace Sentinel deploys Next.js 16 App Router on **AWS Amplify Gen 3 (`ap-southeast-2`)**, built using the `aws-amplify` v3 CLI workflow documented in [`docs/amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md):

- **Managed PostgreSQL 16 + RLS (`migrations/` & `amplify-gen3/schema.sql`):** Four tables (`workspaces`, `documents`, `incident_sessions`, `trace_steps`) enforce `(select auth.uid()) = owner_id` policies for `authenticated` users with zero `anon` grants (`42501` confirmed by direct API tests).
- **Session & Header Hardening:** Better Auth requires email verification (`requireEmailVerification: true`), short-lived PostgREST JWTs stay in JS memory only (`0` Web Storage leaks), `/api/gen3/auth` sets `HttpOnly`, `Secure`, `SameSite=Lax` cookies while rejecting foreign `Origin` headers (`403`), `POST /api/dispatch` blocks SSRF targets, and `next.config.ts` sets CSP/HSTS/`X-Frame-Options: DENY` (nonce-based CSP is a planned hardening step).
- **Verification & IAM Note:** Automated checks stand at **141/141** Vitest tests across **22** suites (`npm test`), **4/4** golden evals (`npm run eval`), `npm run typecheck`, `npm run lint`, `10/10` unfamiliar unmatched public-log refusals (`unfamiliarLogs.test.ts`), and Playwright + `axe-core` accessibility checks (`0` critical / `0` serious violations). The CLI-created `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down via `aws amplifygen3 env edit --role-arn` for least privilege.

### Evaluation Ordering & Benchmarks

We report untuned failure baselines separately from rules refined after inspecting misses:

1. **Untuned Pre-Registered 15-Case Baseline (`src/data/preRegisteredBenchmark12.ts`, commit `2cc05f3`, AI-drafted; author review pending):** **`2/10`** overall recall (**`0/7`** unseen classes, **`2/3`** format variants), **`8`** false refusals, **`5/5`** non-failure safety (**`0` wrong confident answers**), and **`44/44`** verified citations, with zero post-hoc tuning.
2. **Held-Out v2 (Empty Stub):** `src/data/heldOutV2.ts` (`0` cases) and `docs/heldout-v2-template.md` await author-written captures before any generalization claim.
3. **Dev Set v3 (`44786b6`) & Dev Set v3.1 (*rules written with knowledge of these cases; measures coverage, not generalization*):** Published beside the `2/10` baseline: `dev set v3` reached `9/10` coverage (`6/7` unseen, `3/3` variants, `0` wrong confident answers; `pr12-03` missed safely via `"not enough"` in `negation.ts`); `dev set v3.1` anchored `negation.ts` against positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left"`) to reach **`10/10`** coverage (`7/7` unseen, `3/3` variants, `5/5` non-grounded safety, `44/44` citations), after which engine rules were **frozen**.
4. **Companion Suites & 3-Way Run:** **15-case local regression** (`scripts/benchmark-15.ts`: `5/5` diagnoses, `10/10` refusals, `0` wrong confident, `32/32` citations, `Rule of Three: 3/15` -> ~20% upper bound); **8-case inspected snapshot** (`heldOutEval.test.ts`: `1/5` recall, 95% CI ~0.5% to ~72%, `4` false refusals, `3/3` correct refusals, `0` wrong confident); **DNS follow-up correlation** progressed from `v1` (`1/5` snapshot) -> **tuned dev set, not held out** (`4/5` in `evidenceLoopHoldout.test.ts`, `ho-1` safe refusal) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat via `Rule of Three: 3/4` up to ~75%); and **9-case 3-way run (`0c1d390`, `docs/benchmark-results.md`)**: Amazon Bedrock was **not authorized/invoked** on this AWS account (`NOT_AUTHORIZED`), so Bedrock produced **none** of the figures below—live LLM rows ran `gemini-3.5-flash-lite` via `LLM_PROVIDER=gemini`:

| Setup (`0c1d390`, 9 unseen cases) | Diagnoses | Refusals | Wrong Confident | False Refusals | Citations |
| --- | --- | --- | --- | --- | --- |
| **(a) Rules Only (Deterministic Local Engine)** | `1 / 6` | `3 / 3` | `0` | `5` | `38 ok / 0 unverified` |
| **(b) Gemini (`gemini-3.5-flash-lite`) Alone (Un-gated)** | `6 / 6` | `2 / 3` | `0` | `0` | `24 ok / 0 unverified` |
| **(c) Gemini (`gemini-3.5-flash-lite`) + Citation/Refusal Gate** | `6 / 6` | `2 / 3` | `1` (`unseen-08`) | `0` | `25 ok / 0 unverified` |

---

## 3. Usefulness, Impact & What It Costs to Run

![Auth 504 trace upgraded to Grounded with New Evidence citing the CoreDNS timeout artifact](PASTE_SCREENSHOT_3_URL)

Engineers run the complete loop at `https://opstrace-sentinel.amplify.app` without account setup: inspecting why `Restart DB pool` is blocked, loading `Simulated sample data` (noisy logs stay refused; matching CoreDNS timeouts upgrade with exact citations), or uploading custom logs, while fixed demo thresholds remain labeled **`Simulated demo data`**.

### What It Costs to Run

Measured strictly via read-only AWS CLI commands across `2026-12-01` through `2026-12-30` (`aws ce get-cost-and-usage`, `aws budgets describe-budgets`, and `aws amplifygen3 app get` / `branch get`):

| Component / Service | Measured MTD Usage / Cost | Basic Allowance / Controls |
| --- | --- | --- |
| **AWS Cost Explorer (`AWS Amplify` + DynamoDB + S3 + 12 AWS services)** | **`$0.00 USD`** net (`Estimated: true`) | `$0/mo` Basic tier (`5` vCPU-hrs, `400` GB-hrs hosting) |
| **AWS Budgets (`opstrace-sentinel-monthly-5usd`)** | `$0.00` actual / `$5.00` limit | Alerts set at `$1` / `$3` actual, `$5` forecast |
| **Amplify Gen 3 Postgres (`production`, `2026-12-29T18:25+05:30`)** | `0.48485` BCU-hrs (`1.7447` app total); `9,651,443` bytes (~`9.20 MiB`); `3` connections | `100` BCU-hrs/backend · `1 GB` storage/backend (sleeps idle; pauses at limits) |
| **Deterministic Rules & Citation Gate** | `$0.00` | In-process Next.js routes, zero LLM calls |
| **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | **Not invoked (`$0.00`)** | Billed separately per token when enabled; `OPSTRACE_ENABLE_BEDROCK=false` by default, `5/hr` IP · `20/day` user · `200/day` global caps, PII redaction, and [`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json) (JSON template only, not deployed) |

*Known Limits:* The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.

### Tip or Community Resource That Helped Me

> [AUTHOR TO WRITE: Name one concrete AWS doc, CLI flag, or debugging tip that unblocked you. Answer concretely:
> - Which specific resource, skill workflow, or Postgres RLS / cookie debugging step saved the most time?
> - What bug or blocker were you stuck on beforehand?
> - How did you apply it directly in this repo (`migrations/`, `next.config.ts`, or Vitest suites)?
> - What single practical takeaway would you share with another Amplify builder?]

---

## 4. Creativity, Storytelling & Lessons Learned

Framing the home workflow as a 5-stage 3 a.m. incident (`Alert -> Investigate -> Add evidence -> Verdict -> Report`) demonstrates causal restraint interactively without hiding technical depth, while `Skip story` opens direct log analysis immediately.

### What I Learned & What I Would Do Differently

> [AUTHOR TO WRITE: Share honest engineering lessons from this build. Answer concretely:
> - What surprised you about phrasing variance, negation bugs, or untuned benchmark recall (`2/10`)?
> - What would you change if starting Day 1 over (e.g., author-written held-out cases first, Postgres provisioning earlier, or checking Bedrock account eligibility upfront)?
> - Which next step (`Held-Out v2`, least-privilege IAM role scoping, or live Bedrock evaluation once authorized) matters most next?]
