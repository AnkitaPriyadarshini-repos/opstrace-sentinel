# OpsTrace Sentinel: An Incident Copilot That Refuses to Guess—and Tells You What to Check Next

*An incident copilot built on Next.js and AWS Amplify that refuses to guess, gives you the exact read-only command to collect missing evidence, lets you paste the output inline, and only upgrades its verdict when the evidence proves it.*

**Live Demo:** https://opstrace-sentinel.amplify.app  
**GitHub Repo:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel  
**Demo Video:** [DEMO_VIDEO_URL]  
**Tags:** `#workplace-efficiency` `#aws-amplify` `#nextjs` `#sre`  

---

## Why Typical AI Copilots Fail at 3 AM

At 3:02 AM, auth tokens are timing out with `504` errors and half-asleep engineers face a familiar trap: a database pool metric appears near the top of the logs, so a generic AI chat box confidently suggests restarting Postgres—often citing an invented line number or mistaking a symptom (`Task timed out`) for a root cause.

I built **OpsTrace Sentinel** in a distraction-free, pure-black (`#000000`) workspace around one simple loop: **refuse to guess → show the exact read-only diagnostic command → paste the real output inline → re-evaluate fail-closed.**

---

## Closing the Evidence Loop in Practice

![OpsTrace Sentinel pure-black welcome screen showing the centered composer and Auth 504 Refusal and Checkout 502 starter cards](PASTE_SCREENSHOT_1_URL)

### 1. Refuse First & Collect Missing Signals (`Auth 504 Refusal`)

Clicking **`Auth 504 Refusal`** on **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)** evaluates uploaded telemetry numerically (`active_conns=12/50` at `24.0%`, Redis `p99=1.8ms`), rules out both DB and Redis saturation, and stops honestly at **`Refused — Missing Evidence`** (`BLOCKED — Missing Evidence`).

Directly inside the refusal card, OpsTrace derives **Read-Only Diagnostic Commands** from `missingEvidence` (`dig +time=2 idp-jwks.internal`, `aws logs filter-log-events ... "REJECT"`, `curl -sS` TLS probe)—zero `delete`, `drop`, `restart`, or `undo` mutations.

![Auth 504 Refusal card showing Refused — Missing Evidence, What's Missing bullets, read-only commands, and Paste output to re-check](PASTE_SCREENSHOT_2_URL)

### 2. Inline Re-Check: Rejecting Noise, Upgrading Only on Proof

Right below the card sits **`Paste output to re-check`**:
- Paste noisy or healthy output (e.g., `SERVFAIL count=0`, `load_avg=0.42`) → OpsTrace appends `followup-evidence-*.log`, runs `analyzeIncident` → `enforceGroundedOutput`, filters negated/zero-count lines (`hasPositiveFailureEvidence`), and stays at **`Still Insufficient Evidence`**.
- Paste real CoreDNS `i/o timeout` / `SERVFAIL` output → OpsTrace isolates the upstream DNS fault, upgrades visibly to **`Grounded with New Evidence`**, and cites the exact lines (`followup-evidence-*.log`, formatted cleanly as `L2`, `L3`) while keeping DB/Redis ruled out.

![Auth 504 trace upgraded to Grounded with New Evidence citing the newly pasted CoreDNS timeout artifact](PASTE_SCREENSHOT_3_URL)

When logs, runbooks, and telemetry corroborate each other—as in **`Checkout 502`**—OpsTrace reports **`Likely cause (pattern match) — verify manually`** and explicitly tags fixed demo recovery metrics (`0`, `< 0.2%`, `~42ms`) as **`Simulated demo data`**. Clicking **`Audit Proof: Inject Bad Citation`** inside **Reasoning Trace** injects a synthetic line `999` live so judges can watch `validator.ts` strip it fail-closed.

---

## Pre-Registered 3-Way Evaluation & 15-Log Benchmark Scorecard

To test OpsTrace fairly without overfitting regex rules, I locked a **9-case unseen benchmark dataset** (`src/data/preRegisteredBenchmark.ts`, committed first at **`0c1d390`**) spanning 3 single-cause failures, 3 multi-hop dependency cascades, and 3 ambiguous/healthy cases, then ran all three configurations end-to-end (`docs/benchmark-results.md`). **Transparency note:** Amazon Bedrock was **not authorized/invoked** on this AWS account (`NOT_AUTHORIZED` / account-level hold), so Bedrock produced **none** of these figures; the live LLM runs below used **`gemini-3.5-flash-lite`** via OpsTrace's OpenAI-compatible provider switch (`LLM_PROVIDER=gemini`):

| Setup (`0c1d390`, 9 unseen cases) | Diagnoses | Refusals | Wrong Confident | False Refusals | Cause Match | Citations |
| --- | --- | --- | --- | --- | --- | --- |
| **(a) Rules Only (Deterministic Local Engine)** | `1 / 6` | `3 / 3` | `0` | `5` | `4 / 9` | `38 ok / 0 unverified` |
| **(b) Gemini (`gemini-3.5-flash-lite`) Alone (Un-gated)** | `6 / 6` | `2 / 3` | `0` | `0` | `8 / 9` | `24 ok / 0 unverified` |
| **(c) Gemini (`gemini-3.5-flash-lite`) + Citation/Refusal Gate** | `6 / 6` | `2 / 3` | `1` | `0` | `8 / 9` | `25 ok / 0 unverified` |

On the gated run **`(c)`**, combining LLM synthesis with the fail-closed citation gate lifted unseen failure recall from **`1/6`** to **`6/6`** with **`0` false refusals**, **`9/9` required-line coverage**, and **`25/25` verified citations (`0` unverified)**. Its only miss was **`unseen-08-grpc-deadline-healthy-es`** (`expected=insufficient_evidence`, `actual=grounded` on `(c)`, whereas un-gated `(b)` returned `refuted_alternative`) — proving why pre-registered evaluation matters for surfacing subtle refusal edge cases cleanly.

Across the companion **15-case local regression set** (`scripts/benchmark-15.ts`, also interactive at [/benchmark](https://opstrace-sentinel.amplify.app/benchmark)) covering 5 diagnosable failures, 5 ambiguous symptom logs, and 5 healthy/negated traps on the deterministic path:

| 15-Case Local Regression Metric | Observed Result |
| --- | --- |
| **Correct Diagnoses** (`grounded` expected `grounded`) | **5 / 5** (`0` false refusals) |
| **Correct Refusals** (`insufficient_evidence` expected `insufficient_evidence`) | **10 / 10** (`5` ambiguous + `5` healthy/negated) |
| **Wrong Confident Answers (15-case set)** | **0** |
| **Verified Citations** | **32 / 32** (`0` stripped) |

*Honesty note:* The 15-case set is an author-written local regression suite (0/15 failures gives ~20% 95% upper bound via `Rule of Three: 3/15`), and the separate **8-case inspected local-only snapshot** (`src/lib/__tests__/heldOutEval.test.ts`, post-hoc labels) achieved **1/5** diagnosis recall (`20%`, wide 95% CI ~0.5% to ~72%, **4** false refusals, **3/3** correct refusals, **0** wrong confident answers, **25/25** verified citations). For Auth 504 DNS follow-up correlation, progression across iterations is: **v1** (`1/5` on the 8-case inspected snapshot) -> **tuned dev set, not held out** (`4/5` passed, `1` safe false refusal on `ho-1`, `0` wrong confident answers in `src/lib/__tests__/evidenceLoopHoldout.test.ts` measured prior to the `6a/6c` recovery fix) -> **fresh 4/4** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`, small-sample caveat: `n=4` gives wide uncertainty up to ~75% via Rule of Three `3/4`). Full automated checks: **141/141** Vitest tests across **22** suites (`npm test`), **4/4** golden evals (`npm run eval`), **10/10** unfamiliar-log refusals, and Playwright + axe end-to-end checks (`0` critical, `0` serious violations). On the untuned 15-case pre-registered local baseline locked at **`2cc05f3`** (AI-drafted; author review pending), the local engine recorded **`0/7`** recall on new unseen classes and **`2/3`** on known-class format variants (**`8`** false refusals, **`0/5`** wrong confident answers, **`44/44`** verified citations, zero tuning afterward). Published directly alongside that baseline (never replacing it): **`dev set v3 (tuned)`** at **`44786b6`** (*rules written with knowledge of these cases; measures coverage, not generalization*) recorded **`9/10`** coverage (`6/7` unseen, `3/3` format variants, `5/5` non-grounded safety, `44/44` verified citations, with `pr12-03` suppressed by `"not enough"` in `negation.ts`), and **`dev set v3.1`** (anchoring `negation.ts` against positive failure idioms and freezing rules) reached **`10/10`** dev-set coverage (**`7/7`** unseen, **`3/3`** format variants, **`5/5`** non-grounded safety, **`0`** wrong confident answers, **`44/44`** citations), while `src/data/heldOutV2.ts` remains an empty stub awaiting author-written cases.

---

## What It Costs to Run & Real vs. Simulated Scope (Amplify Gen 3 Basic Tier Free · Bedrock Billed Separately)

| Layer | Current Live Demo (`https://opstrace-sentinel.amplify.app`) | Cost |
| --- | --- | --- |
| **Hosting** | AWS Amplify Gen 3 (`ap-southeast-2`, Next.js 16 SSR) | **Free** (Amplify Gen 3 Basic tier is free) |
| **Inference & Guardrails** | Deterministic local forensics, `hasPositiveFailureEvidence`, and fail-closed `validator.ts` (`SIMULATED` CloudWatch fallback) | **$0** in local mode (**Amazon Bedrock usage is billed separately** when enabled) |
| **Auth, Data & Storage** | Browser `LocalMockBackendAdapter` live today (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`, `/api/health` reports `gen3Configured: false`, `backendProvider: "local"`); Amplify Gen 3 PostgreSQL RLS + Better Auth + PostgREST schema (`amplify-gen3/schema.sql`, `gen3Adapter.ts`) ready to provision | **Free** on Amplify Gen 3 Basic tier |

**Amazon Bedrock** (`amazon.nova-micro-v1:0` in `ap-southeast-2`) is **implemented behind a kill switch (`OPSTRACE_ENABLE_BEDROCK=true`), OFF in production, and not benchmarked** while AWS account Bedrock authorization remains pending. When enabled, every request is bounded at `5/hr` per IP, `20/day` per signed-in user, `200/day` globally (`16 KB` input / `600` output tokens, fail-closed via shared PostgreSQL rate-limit counters), and secret/email/IP redacted before inference. Unauthenticated guests stay restricted to bundled sample logs, responses require the strict `{verdict, causes, commands}` contract (`line_id` + `snippetHash` per claim + read-only command allowlist), surfacing **`Model-assisted (Bedrock) + verified by deterministic gate`**, and AWS Amplify Gen 3 Basic tier is free while Bedrock tokens bill separately. *(Production hardening note: the CLI-created `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down to least privilege via `env edit --role-arn`, and `infra/bedrock-invocation-alarm.json` is currently a JSON template only — not yet deployed in AWS CloudWatch.)*

*Known Limits:* The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.

---

## External Feedback

> [OPTIONAL_SRE_FEEDBACK: Add 2 concise sentences from a peer engineer or SRE after testing `Auth 504 Refusal` -> `Paste output to re-check` at `https://opstrace-sentinel.amplify.app`.]
