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

## 15-Log Benchmark Scorecard (Local Engine — Deterministic Path)

Curated by the author during development to test negation traps, zero-count logs, and missing-evidence scenarios, I evaluated OpsTrace across a **15-case local regression set** (`scripts/benchmark-15.ts`, also interactive in the app at [/benchmark](https://opstrace-sentinel.amplify.app/benchmark)) covering **5 diagnosable failure logs**, **5 ambiguous/symptom-only logs** (bare Envoy `502 UC`, bare Lambda 30s timeout, bare Postgres deadlock, bare Nginx close, Node `ECONNRESET`), and **5 healthy/negated logs** (`no OOMKilled`, `cl_waiting=0`, fast `REPORT 145ms`, `502=0`, `0 AccessDeniedException`), run end-to-end through `analyzeIncident` → `enforceGroundedOutput` → `buildDependencyChain` → `runControlVerification`:

| Benchmark Metric | Observed Result |
| --- | --- |
| **Correct Diagnoses** (`grounded` expected `grounded`) | **5 / 5** (`0` false refusals) |
| **Correct Refusals** (`insufficient_evidence` expected `insufficient_evidence`) | **10 / 10** (`5` ambiguous + `5` healthy/negated) |
| **Wrong Confident Answers (15-case set)** | **0** |
| **Verified Citations** | **32 / 32** (`0` stripped) |

*Honesty note:* Author-written 15-case local regression set — verifies the deterministic local engine path, not a live LLM or production outage distribution. 0/15 failures only bounds risk within this set. With 0 failures in 15 cases, the approximate 95% upper bound on the true failure rate is ~20% (Rule of Three: 3/15). With 1/5 diagnoses on the inspected snapshot, the 95% confidence interval for recall is wide (~0.5% to ~72%). Live AWS model path is not benchmarked by this suite. On an additional **8-case snapshot (inspected)** (`src/lib/__tests__/heldOutEval.test.ts`, observed snapshot — not a pass/fail gate), the untuned local engine achieved **1/5** diagnosis recall (`20%`, **4** false refusals on uncodified TLS cert, Redis OOM, DNS SERVFAIL, and HTTP 429; **3/3** correct refusals; **0** wrong confident answers; and **25/25** verified citations with `0` stripped). Expected labels assigned by the author after inspection. For any future held-out evaluation, expected labels will be committed before running the engine. The deterministic local engine is intentionally precision-first—high abstention (`7/8` on this snapshot), `0` wrong confident answers. On unfamiliar logs, the tool declines most of the time (`4/5` false refusals on this snapshot). It is a triage assistant, not an autonomous diagnoser, serving in production as a fail-closed safety gate requiring every live AWS model claim to cite a verified log line. (*If tuned against later, these 8 cases promote into dev set v2.*) Full automated checks: **71/71 Vitest tests** and **4/4 golden evals** passing (`npm run eval`).

---

## What It Costs to Run & Real vs. Simulated Scope (Amplify Gen 3 Basic Tier Free · Bedrock Billed Separately)

| Layer | Current Live Demo (`https://opstrace-sentinel.amplify.app`) | Cost |
| --- | --- | --- |
| **Hosting** | AWS Amplify Gen 3 (`ap-southeast-2`, Next.js 16 SSR) | **Free** (Amplify Gen 3 Basic tier is free) |
| **Inference & Guardrails** | Deterministic local forensics, `hasPositiveFailureEvidence`, and fail-closed `validator.ts` (`SIMULATED` CloudWatch fallback) | **$0** in local mode (**Amazon Bedrock usage is billed separately** when enabled) |
| **Auth, Data & Storage** | Browser `LocalMockBackendAdapter` (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`); AWS Amplify Gen 3 managed PostgreSQL RLS + Better Auth + PostgREST schema (`amplify-gen3/schema.sql`, `gen3Adapter.ts`) | **Free** on Amplify Gen 3 Basic tier |

When **Amazon Bedrock** is enabled behind `enforceGroundedOutput`, requests are rate-limited per IP/session, token-capped, and secret-redacted so costs stay bounded, while Amazon Bedrock token usage is billed separately to the AWS account. Every LLM draft remains gated by the same fail-closed citation validator and `"verify manually"` causality warning.

*Known Limits:* The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.

---

## External Feedback

> [OPTIONAL_SRE_FEEDBACK: Add 2 concise sentences from a peer engineer or SRE after testing `Auth 504 Refusal` -> `Paste output to re-check` at `https://opstrace-sentinel.amplify.app`.]
