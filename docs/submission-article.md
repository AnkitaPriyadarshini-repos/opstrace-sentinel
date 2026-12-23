# OpsTrace Sentinel: An AI Incident Copilot That Refuses to Guess at 3 AM

*Verify every root-cause claim against exact log lines, expose the confidence math, and halt honestly when evidence is missing.*

**Live Demo:** https://opstrace-sentinel.amplify.app  
**GitHub Repo:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel  
**Demo Video:** [DEMO_VIDEO_URL]  
**Tags:** `#workplace-efficiency` `#aws-amplify` `#nextjs` `#sre`  

---

## The 3 AM Problem

It is 3:02 AM when Maya’s phone buzzes. Customers cannot sign in, and half-asleep in front of four terminal windows, she sees a database pool warning near the top of the logs. Every on-call engineer knows the temptation in that moment: restart the database pool, roll back something quickly, and pray the alert clears.

Asking a standard AI chat box only makes that gamble feel safer. Paste a messy log snippet and the model will sound completely certain, invent a line number that does not exist, and tell you to restart a healthy component. At 3 AM, **confident guesswork is worse than `grep`**.

I built **OpsTrace Sentinel** so an on-call engineer never has to trust an unverified AI answer. Every claim must link to an exact line range in real workspace files—or the system refuses to guess.

---

## Live Walkthrough

### 1. Swiss-Grid Triage Landing View

![OpsTrace Sentinel Swiss-grid landing screen showing Deterministic Incident Forensics and the two hairline Scenario Grid cards](PASTE_SCREENSHOT_1_URL)

Opening **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)** drops you straight into the obsidian Swiss-grid workbench (`Deterministic Incident Forensics.`) with an explicit **`SIMULATED` / `LIVE`** top-bar status indicator, two one-click **Scenario Grid** cards (`01 / Checkout 502 · PgBouncer Saturation` and `02 / Auth 504 · Insufficient Evidence`), System Guarantees, drag-and-drop upload for `.md`, `.txt`, `.json`, and `.log` files, plus **3 one-click sample log chips** (`K8s OOMKilled`, `Lambda Timeout`, `Envoy 502 UC`) right above the composer—delivering key-free forensics with deterministic `line_id` + `snippetHash` provenance and a React render `DashboardErrorBoundary`.

### 2. Grounded `checkout-502` (`0.98` Confidence + `v2.18.4` Sparkline)

![Checkout 502 completed run showing 5-stage trace, inline 502 Error Rate sparkline with v2.18.4 deploy marker, Cited Source Excerpts drawer, and 98% confidence](PASTE_SCREENSHOT_2_URL)

Clicking **Checkout 502 & PgBouncer** streams a 5-stage **Reasoning Trace** (`Parse → Retrieve → Hypothesize → Verify → Mitigate`) with a live stopwatch. Inside the response card, an inline SVG sparkline shows `502 Error Rate` jumping from `0.0%` to `28.4%` immediately after the vertical dashed `v2.18.4 deploy` marker.

Clicking any citation chip opens the **Cited Source Excerpts** drawer, clears conflicting category filters, highlights the matching excerpt, and scrolls it into view. Clicking **Formula** reveals why confidence is **`0.98`** (`98%`): `0.40 diversity (3/3 types) + 0.30 citations (7/5) + 0.30 verification - 0.00 penalty`.

### 3. Hypothesis Refutation: `auth-timeout-ambiguous` (`0.33` Cap + Flat Baselines)

![Auth 504 scenario showing flat emerald DB Pool 24% and Redis 1.8ms baselines, REFUTED and INSUFFICIENT badges, and 33% capped confidence](PASTE_SCREENSHOT_3_URL)

Switching to **Auth 504 · Refuted Hypothesis** shows OpsTrace saying *"no"* to a false lead. Even though `token-service` is throwing `504` timeouts, the inline sparkline plots flat emerald baselines—**`DB Pool: 24%`** and **`Redis: 1.8ms`**—well below the `85%` saturation threshold.

Stage 3 flips to **`REFUTED`**, disproving both database and Redis saturation. Stages 4 and 5 stop at **`INSUFFICIENT`**, capping confidence at **`0.33`** (`33%`) and listing the exact missing logs (`vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs`) instead of prescribing a blind restart.

### 4. Interactive Audit Proof: Catching a Bad Citation Live

![Audit Proof banner showing 1 citation rejected — fail-closed for synthetic line 999](PASTE_SCREENSHOT_4_URL)

Clicking **Audit Proof: Inject Bad Citation** in the Reasoning Trace bar injects a synthetic line-`999` citation into a copy of the active result and runs `src/lib/engine/validator.ts` live—immediately displaying `1 citation rejected — fail-closed` with the exact out-of-bounds reason. If zero valid citations survive validation, OpsTrace forces `insufficient_evidence`.

### 5. In-App COE Preview Modal, Export & Live Webhook Dispatch

![Exported Correction of Errors Markdown report preview showing Incident Summary, Refuted Hypotheses, and Five Whys](PASTE_SCREENSHOT_5_URL)

Clicking **Preview COE** opens an obsidian in-app Markdown modal with one-click **Copy Markdown** and **Download .md** (`Esc` to close), **Export COE** downloads the file immediately (`Status: Insufficient Evidence` or Root Cause, Trace Timeline, Verified Citations, Refuted Hypotheses, and Five Whys Action Items), and **Send COE to Webhook** (`POST /api/dispatch`) enforces `https://`-only SSRF guards and posts directly to Slack, Discord, Telegram, or any HTTPS incident channel:

```markdown
## 5. Refuted Hypotheses
- **Auth DB connection pool exhaustion (auth_sessions)**: active_conns=12/50 (24.0% utilization), wait_ms=4.
- **Redis session cache latency or failure**: redis-session-cache health=OK, p99_latency_ms=1.8ms.
```

---

## Architecture & What Broke in Production

```mermaid
flowchart LR
    USER["On-Call Engineer"] --> UI["Next.js 16 App Router (Chat + 5-Stage Trace + SVG Sparklines)"]
    UI --> API["/api/analyze (Engine + Fail-Closed Validator + Confidence Math)"]
    UI --> SVC["OpsTraceBackendService"]
    SVC --> LOCAL["LocalMockBackendAdapter (Zero-Config Demo)"]
    SVC --> AWS["Amplify Gen 2 / Gen 3 (Cognito + Data + S3 + SSR Hosting)"]
```

When I first pushed to **AWS Amplify Gen 3**, deployment `o29ndd6txx` failed in `6 seconds` at `npm ci` with `Missing: @opentelemetry/core@2.0.0 from lock file`. Root cause: `@aws-amplify/backend` in root `devDependencies` pulled `@aws-amplify/data-construct@1.17.10`, whose published tarball bundles `@opentelemetry/core@2.8.0` alongside `@opentelemetry/resources@2.0.0`.

I fixed this cleanly by moving the shared schema into `src/lib/amplify/schema.ts` via lightweight `@aws-amplify/data-schema` and isolating `@aws-amplify/backend` + `@aws-amplify/backend-cli` into `amplify/package.json`. Root dependencies stayed lean (**489 packages with 0 vulnerabilities**), `npm ci` passed locally and in GitHub Actions (**19 Vitest unit & integration tests passing**), and Amplify deployed live.

---

## Real vs. Simulated & Estimated Cost to Run

| Capability | Today (Zero-Config Local / Live Demo) | Cloud / Optional Keys |
| --- | --- | --- |
| **Parsing, Forensics, Validator & Confidence** | **Real** deterministic parser + `line_id` / `snippetHash` verification, `SIMULATED` CloudWatch fallback, `400`/`413` bounds, and K8s/CloudWatch/Envoy forensics | **LIVE** CloudWatch `FilterLogEvents` pull (`CLOUDWATCH_LOG_GROUP` + AWS creds) + optional `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` |
| **Auth, Database & Storage** | **Simulated** via `LocalMockBackendAdapter` (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true` keeps triage open to judges) | **Real** Cognito JWT fail-closed guards (`401`/`403` on `/api/dispatch` & live ingest), AppSync/DynamoDB `allow.owner()`, and S3 when `AMPLIFY_OUTPUTS_JSON` is wired |

| Resource | Hackathon / Demo Cost | Notes |
| --- | --- | --- |
| **Local Deterministic Engine** | **$0/mo** | Zero external LLM API calls required |
| **AWS Amplify Hosting, Cognito, DynamoDB, S3** | **$0/mo** (AWS Free Tier) | Covered under standard free-tier quotas at demo scale |

---

## What's Next

Next, I plan to connect **AWS Amplify Gen 3** managed PostgreSQL and SQL migrations for persistent cross-incident search, paired with S3-triggered log ingestion so CloudWatch and Envoy telemetry land in OpsTrace automatically before the 3 AM page hits.
