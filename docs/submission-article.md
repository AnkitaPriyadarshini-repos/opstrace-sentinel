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

To test OpsTrace fairly without overfitting regex rules, I locked a **9-case unseen benchmark dataset** (`src/data/preRegisteredBenchmark.ts`, committed first at **`0c1d390`**) spanning 3 single-cause failures, 3 multi-hop dependency cascades, and 3 ambiguous/healthy cases, then ran all three configurations end-to-end (`docs/benchmark-results.md`). **Transparency note:** Because AWS Bedrock access on account `008378743517` remained pending under an account-level hold, the live LLM runs below used **`gemini-3.5-flash-lite`** via OpsTrace's OpenAI-compatible provider switch (`LLM_PROVIDER=gemini`):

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

*Honesty note:* The 15-case set is an author-written local regression suite (0/15 failures gives ~20% 95% upper bound via `Rule of Three: 3/15`), and the separate **8-case inspected local-only snapshot** (`src/lib/__tests__/heldOutEval.test.ts`, post-hoc labels) achieved **1/5** diagnosis recall (`20%`, wide 95% CI ~0.5% to ~72%, **4** false refusals, **3/3** correct refusals, **0** wrong confident answers, **25/25** verified citations). Likewise, the **5-case Auth 504 DNS correlation holdout** (`src/lib/__tests__/evidenceLoopHoldout.test.ts`, measured once on the **previous engine version** prior to the `6a/6c` recovery fix without tuning `analyzer.ts`) scored **4/5 passed, 1 safe false refusal, 0 wrong confident answers** (`ho-1` with uncodified `"aborted"` / `"did not answer"` wording stayed at `insufficient_evidence` as a known safe false refusal, never reported as `5/5`, while `ho-2` wrong host, `ho-3` `+05:30` timezone, `ho-4` missing timestamp, and `ho-5` recovered DNS all behaved as intended). On the updated host-scoped, timestamp-ordered recovery engine, a fresh 4-case follow-up set (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`) passed **4/4** on its unedited first run. Full automated checks: **4/4 golden evals** passing (`npm run eval`).

---

## What It Costs to Run & Real vs. Simulated Scope (Amplify Gen 3 Basic Tier Free · Bedrock Billed Separately)

| Layer | Current Live Demo (`https://opstrace-sentinel.amplify.app`) | Cost |
| --- | --- | --- |
| **Hosting** | AWS Amplify Gen 3 (`ap-southeast-2`, Next.js 16 SSR) | **Free** (Amplify Gen 3 Basic tier is free) |
| **Inference & Guardrails** | Deterministic local forensics, `hasPositiveFailureEvidence`, and fail-closed `validator.ts` (`SIMULATED` CloudWatch fallback) | **$0** in local mode (**Amazon Bedrock usage is billed separately** when enabled) |
| **Auth, Data & Storage** | Browser `LocalMockBackendAdapter` live today (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`, `/api/health` reports `gen3Configured: false`, `backendProvider: "local"`); Amplify Gen 3 PostgreSQL RLS + Better Auth + PostgREST schema (`amplify-gen3/schema.sql`, `gen3Adapter.ts`) ready to provision | **Free** on Amplify Gen 3 Basic tier |

When **Amazon Bedrock** is enabled behind `enforceGroundedOutput`, requests are rate-limited per IP/session, token-capped, and secret-redacted so costs stay bounded, while Amazon Bedrock token usage is billed separately to the AWS account. Every LLM draft remains gated by the same fail-closed citation validator and `"verify manually"` causality warning.

*Known Limits:* The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.

---

## External Feedback

> [OPTIONAL_SRE_FEEDBACK: Add 2 concise sentences from a peer engineer or SRE after testing `Auth 504 Refusal` -> `Paste output to re-check` at `https://opstrace-sentinel.amplify.app`.]
