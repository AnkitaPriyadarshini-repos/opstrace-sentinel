# OpsTrace Sentinel: An AI Incident Copilot That Refuses to Guess at 3 AM

*Verify every root-cause claim against exact log lines, compute confidence strictly from surviving evidence, and halt honestly when logs are missing.*

**Live Demo:** https://opstrace-sentinel.amplify.app  
**GitHub Repo:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel  
**Demo Video:** [DEMO_VIDEO_URL]  
**Tags:** `#workplace-efficiency` `#aws-amplify` `#nextjs` `#sre`  

---

## The 3 AM Problem

It is 3:02 AM when Maya’s phone buzzes. Auth tokens are timing out with `504` errors, and half-asleep in front of four terminal windows, she spots a database pool warning near the top of the logs. Every on-call engineer knows the temptation: restart the database pool, roll back the last deploy, and hope the pager goes quiet.

Pasting raw logs into a typical AI chat box makes that gamble feel safer—not actually safer. Standard copilots sound completely certain, cite line numbers that do not exist, or mistake a symptom (`Task timed out`) for a root cause (`VPC NAT dropped packets`). At 3 AM, **confident guesswork is worse than `grep`**.

I built **OpsTrace Sentinel** in a distraction-free, pure-black workspace (`#000000`) so an on-call engineer never has to trust an unverified AI claim. Every root cause must match a real forensic rule and pass fail-closed line verification—or OpsTrace refuses to guess.

---

## Live Walkthrough

### 1. Pure-Black Triage Workspace (`https://opstrace-sentinel.amplify.app`)

![OpsTrace Sentinel pure-black welcome screen showing the centered auto-expanding composer and Auth 504 Refusal and Checkout 502 cards](PASTE_SCREENSHOT_1_URL)

Opening **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)** lands directly in a clean, pure-black conversational workspace (`What incident are we investigating?`):
- **Effortless input:** Attach `.md`, `.txt`, `.json`, or `.log` files via the **`+` / paperclip** button or drag-and-drop directly onto the composer—or **paste raw multi-line logs** directly into the prompt box to auto-index them as an artifact on send.
- **Refusal-first starter cards:** **`Auth 504 Refusal`** sits upfront alongside **`Checkout 502`**, followed by three one-click synthetic log samples (`K8s OOMKilled`, `Lambda Timeout`, `Envoy 502 UC`).

### 2. Refusal First (`auth-timeout-ambiguous` — `33%` Cap & Flat Baselines)

![Auth 504 Refusal response card showing Refused — Missing Evidence pill, What's Missing bullets, inline citation preview, and collapsed chip row](PASTE_SCREENSHOT_2_URL)

Clicking **Auth 504 Refusal** shows OpsTrace saying *"no"* to a tempting false lead. Instead of assuming DB or Redis failure from `JWKSFetchTimeout`, OpsTrace parses the numeric telemetry (`active_conns=12/50` at `24.0%`, `Redis p99=1.8ms`), refutes both hypotheses, and surfaces an immediately scannable hierarchy:
1. **Verdict Pill + Headline:** **`Refused — Missing Evidence`** (`33%` confidence cap).
2. **`What's Missing`:** Lists the exact missing artifacts (`vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs`) alongside the ruled-out DB/Redis checks.
3. **`What to Check First`:** Read-only diagnostic collection only—zero production-changing restart or rollback commands emitted.
4. **Inline Citation Preview & Collapsed Chips:** Click or hover any `[1]`, `[2]` pill to preview the exact cited line in place, or toggle **`Context & Dependency Path`**, **`Baseline Check`** (`BLOCKED — Missing Evidence`), **`Sources (7)`**, and **`Reasoning Trace`** on demand.

### 3. Grounded Root Cause (`checkout-502` — `98%` Confidence & Simulated Control Check)

![Checkout 502 completed response showing Verified Root Cause, Key Evidence bullets, Recommended Next Step commands, and Baseline Check table](PASTE_SCREENSHOT_3_URL)

When logs, runbooks, and telemetry corroborate each other in **`Checkout 502`**, OpsTrace renders **`Verified Root Cause`** (`98%` confidence: `0.40 diversity + 0.30 citations + 0.30 verification`):
- **Key Evidence:** Links PR `#4821`’s unindexed scan on `order_audit_events` (`18.4M` rows) to PgBouncer exhaustion (`148 waiting`), `/readyz` stalls, and Envoy `502`s while proving `payment-gateway` remained healthy (`64ms` p95).
- **Recommended Next Step:** Copyable ArgoCD rollback and PgBouncer/Aurora SQL mitigation commands.
- **Verify-Before-Promote (`Baseline Check`):** Compares post-fix control thresholds (`cl_waiting: 148 -> 0`, `5xx: 18.4% -> 0.14%`, `p99: 15004ms -> 44ms`)—explicitly labeled **`Simulated demo data`** in both the UI and exported COE Markdown so demo baselines are never mistaken for live production probes.

### 4. Interactive Audit Proof & Symptom-vs-Cause Guardrails

![Reasoning Trace panel showing Audit Proof rejecting synthetic line 999 fail-closed](PASTE_SCREENSHOT_4_URL)

Two engineering guardrails keep OpsTrace honest even on unfamiliar logs:
- **Live Fail-Closed Citation Proof:** Inside **Reasoning Trace**, clicking **`Audit Proof: Inject Bad Citation`** injects a synthetic out-of-bounds line (`999`) into a copy of the active result and runs [`validator.ts`](../src/lib/engine/validator.ts) + [`confidence.ts`](../src/lib/engine/confidence.ts) live—catching and stripping it (`1 citation rejected — fail-closed`).
- **Symptom Observed ≠ Root Cause Supported:** A bare AWS Lambda `Task timed out` (`REPORT Duration` / sub-50% `Init Duration`) without handler SDK errors or VPC Flow Logs, or a truncated Postgres `deadlock detected` / `too many clients` log without blocking SQL / `pg_stat_activity`, is classified as **`symptom_only`** and halted as **`insufficient_evidence`**—just like unmatched Nginx `upstream prematurely closed connection` or Node `ECONNRESET` logs. Even an unrelated log containing `order_audit_events` without PgBouncer saturation and proxy reset proof refuses cleanly instead of triggering the checkout diagnosis.

### 5. In-App COE Preview, Export & SSRF-Guarded Webhook Dispatch

Clicking **Export Report** opens an in-app **COE Preview** modal (**Copy Markdown** / **Download `.md`**) or **Send to Webhook** (`POST /api/dispatch`), enforcing `https://`-only validation and formatting Slack, Discord, Telegram, or generic JSON payloads.

---

## Architecture & What Broke in Production

```mermaid
flowchart LR
    USER["On-Call Engineer"] --> UI["Next.js 16 App Router (Pure-Black Structured Workspace + Inline Citations)"]
    UI --> API["/api/analyze (Forensics + Fail-Closed Validator + Evidence Confidence)"]
    UI --> SVC["OpsTraceBackendService"]
    SVC --> LOCAL["LocalMockBackendAdapter (Zero-Config Demo)"]
    SVC --> AWS["Amplify Gen 2 / Gen 3 (Cognito + Data + S3 + SSR Hosting)"]
```

When first deploying to **AWS Amplify Gen 3** (`ap-southeast-2`), build `o29ndd6txx` failed in `6 seconds` at `npm ci` with `Missing: @opentelemetry/core@2.0.0 from lock file` because `@aws-amplify/data-construct@1.17.10` bundled `@opentelemetry/core@2.8.0` alongside `@opentelemetry/resources@2.0.0`. Moving the shared schema to lightweight `@aws-amplify/data-schema` in [`src/lib/amplify/schema.ts`](../src/lib/amplify/schema.ts) and isolating `@aws-amplify/backend` + `@aws-amplify/backend-cli` inside `amplify/package.json` resolved `npm ci`, CI, and Amplify SSR deployment cleanly.

---

## Real vs. Simulated & Verification Summary

| Check | Result | Scope |
| --- | --- | --- |
| **`npm test` (Vitest)** | **35/35 passed** (5 files) | Fail-closed `line_id`/`snippetHash` validator, telemetry-computed refutations, LLM gate, bare Lambda & `order_audit_events` refusal guards, control checks, `400`/`401`/`403`/`413` routes |
| **`npm run eval`** | **3/3 passed** (4 golden scenarios) | `checkout-502` (`7/7` citations), `auth-timeout-ambiguous` (`7/7` citations, 100% refusal recall), `k8s-oomkilled-sample` (`5/5`), `injected-bad-citation` (`1/1` blocked) |
| **`npm run typecheck` / `lint` / `build`** | **Exit 0** | Zero TypeScript or ESLint errors; clean Next.js 16 SSR build |

| Capability | Zero-Config Live Demo (`opstrace-sentinel.amplify.app`) | Optional Cloud / Env Config |
| --- | --- | --- |
| **Parsing, Forensics, Validator & Confidence** | **Real** deterministic rules + `line_id`/`snippetHash` verification + `SIMULATED` fallback | **LIVE** CloudWatch `FilterLogEvents` (`CLOUDWATCH_LOG_GROUP` + AWS creds) + `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` |
| **Auth, Database, Storage & Baselines** | **Simulated** (`LocalMockBackendAdapter`, `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`, checkout recovery labeled `Simulated demo data`) | **Real** Cognito JWT guards (`401`/`403` on `/api/dispatch` & live ingest), DynamoDB, and S3 when `AMPLIFY_OUTPUTS_JSON` is set |
| **Estimated Cost** | **$0/mo** (no LLM API calls required) | **$0/mo** at hackathon scale under AWS Free Tier |

---

## What's Next

Next, I plan to pair **AWS Amplify Gen 3** persistent PostgreSQL storage with external public production incident logs (complete with source URLs and expected root-cause benchmarks) and live CloudWatch/X-Ray stream correlation so `LIVE` and `SIMULATED` runs share the same fail-closed provenance contract.
