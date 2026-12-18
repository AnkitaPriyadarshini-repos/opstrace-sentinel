# OpsTrace Sentinel: Building an AI Incident Copilot That Refuses to Guess at 3 AM

**Tags:** `#workplace-efficiency` `#aws-amplify` `#nextjs` `#typescript` `#sre`  
**Live App:** https://opstrace-sentinel.amplify.app  
**Demo Video:** [DEMO_VIDEO_URL]  
**GitHub Repository:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel  

> *"During a SEV-1 outage, an AI that confidently invents a log line is worse than `grep`. OpsTrace Sentinel forces every claim to prove itself against real line numbers—or stop at `insufficient_evidence`."*

---

## Why I Built This: The 3 AM Reflex

It is 3:02 AM when Maya Patel, an on-call Site Reliability Engineer, gets paged for a `sev2` outage on `auth-edge-prod`: 19.2% of `/oauth/token` requests are failing with `504 Gateway Timeout`. Half-asleep and juggling four terminal tabs, she spots a warning mentioning `auth-db-pool`. Every experienced SRE knows the most dangerous reflex in incident response: blindly restarting the database pool or rolling back a healthy service on a hunch.

When teams paste logs into a generic AI chat box, that reflex gets **amplified**. Standard LLM wrappers love to sound authoritative—fabricating plausible line numbers, overlooking healthy baseline telemetry, and spitting out high-risk restart commands with 95% fake confidence.

I built **OpsTrace Sentinel** for the AWS Builder Center *Amplify Your Ideas* challenge (`#workplace-efficiency`) to flip that model on its head: **an AI incident copilot that treats unverified claims as a build failure.**

---

## A Quick Tour of OpsTrace Sentinel

> `[SCREENSHOT 1: Landing view at https://opstrace-sentinel.amplify.app showing the Live Workspace Status Strip ("Fail-Closed Validator: ACTIVE") and the two Scenario Launch Cards]`

When you open **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)**, there is no empty marketing fluff—you land directly in an interactive SRE triage workbench with two built-in scenarios and drag-and-drop support for `.md`, `.txt`, `.json`, and `.log` files.

### 1. Grounded Triage: `Checkout 502 & PgBouncer` (`SEV-1`)

> `[SCREENSHOT 2: Completed checkout-502 run showing the 5-stage Reasoning Trace, inline 502 Error Rate sparkline with "v2.18.4 deploy" marker, and Cited Source Excerpts drawer]`

Clicking **Checkout 502 & PgBouncer** streams a 5-stage **Reasoning Trace** (`Parse → Retrieve → Hypothesize → Verify → Mitigate`) in real time:
- **Inline Telemetry Sparkline**: An inline SVG chart plots the sharp `502 Error Rate` surge (`0.0% → 28.4%`) right after the `v2.18.4 deploy` marker.
- **Click-to-Highlight Multi-Source Citations**: Clicking any citation chip opens the **Cited Source Excerpts** drawer, clears conflicting category filters, highlights the exact excerpt card, and scrolls straight to lines in `checkout-ingress-502.log`, `runbook-checkout-502-latency.md`, or `telemetry-snapshot.json`.
- **Transparent Confidence Math (`98%`)**: Instead of an arbitrary percentage, clicking **Formula** reveals the exact calculation: `0.40 diversity (3/3 types) + 0.30 citations (7/5) + 0.30 verification - 0.00 penalty = 98%`.

### 2. Epistemic Restraint: `Auth 504 · Refuted Hypothesis` + Live Audit Proof

> `[SCREENSHOT 3: auth-timeout-ambiguous showing flat green DB Pool (24%) and Redis (1.8ms) sparklines, REFUTED/INSUFFICIENT trace cards, and the "1 citation rejected — fail-closed" Audit Proof banner]`

The second scenario tests what happens when intuition is **wrong**:
- Logs show `504 JWKSFetchTimeout` alongside `auth-db-pool` at `24%` utilization (`4ms` wait) and `redis-session-cache` at `1.8ms` p99—shown visually as flat emerald baselines beneath the `85%` saturation threshold.
- Stage 3 flips to **`REFUTED`**, disproving both DB and Redis bottlenecks.
- Stages 4 & 5 halt at **`INSUFFICIENT`**, capping confidence at **`33%`** and listing the exact missing evidence (`vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs`) instead of guessing a restart.
- Clicking **Audit Proof: Inject Bad Citation** in the Reasoning Trace bar injects a synthetic out-of-bounds line-`999` citation into a copy of the result and runs the live validator—immediately flagging `1 citation rejected — fail-closed`.

### 3. One-Click Correction of Errors (COE) Export
Clicking **Export COE (.md)** downloads a structured Correction of Errors report containing Impact, Root Cause (or `Status: Insufficient Evidence`), Trace Timeline, Verified Line-Range Citations, Refuted Hypotheses, and a Five Whys Action Items table.

---

## Under the Hood: Architecture & Real Code

```mermaid
flowchart LR
    USER["On-Call SRE"]
    UI["Next.js 16 App Router (Split Chat + 5-Stage Trace + SVG Sparklines)"]
    API["/api/analyze (Engine + Fail-Closed Validator + Evidence Confidence)"]
    SVC["OpsTraceBackendService Interface"]
    LOCAL["LocalMockBackendAdapter (Zero-Config Demo)"]
    AWS["Amplify Gen 2 / Gen 3 Backend (Cognito + Data + S3 + SSR Hosting)"]

    USER --> UI
    UI --> API
    UI --> SVC
    SVC --> LOCAL
    SVC --> AWS
```

Every analysis payload passes through `validateSingleCitation` (`src/lib/engine/validator.ts`) before `POST /api/analyze` returns:

```ts
const lines = doc.content.split(/\r?\n/);
if (
  !Number.isInteger(citation.startLine) ||
  !Number.isInteger(citation.endLine) ||
  citation.startLine < 1 ||
  citation.startLine > citation.endLine ||
  citation.endLine > lines.length
) {
  return {
    valid: false,
    rejection: {
      id: citation.id,
      documentId: citation.documentId,
      fileName: doc.fileName,
      startLine: citation.startLine,
      endLine: citation.endLine,
      reason: `Invalid line range L${citation.startLine}-L${citation.endLine} for ${doc.fileName} (${lines.length} total lines).`,
    },
  };
}
```

If zero citations pass exact line-range and excerpt verification, the pipeline **fails closed** by forcing `verdict: "insufficient_evidence"` and suppressing ungrounded claims.

---

## Challenges I Ran Into (And How I Solved Them)

1. **The Amplify Gen 3 `npm ci` Failure (`o29ndd6txx`)**: When I first pushed to **AWS Amplify Gen 3**, deployment `o29ndd6txx` failed in `6 seconds` during `npm ci` with `Missing: @opentelemetry/core@2.0.0 from lock file`. Digging into the dependency tree revealed an upstream tarball mismatch in `@aws-amplify/data-construct@1.17.10` (pulled by `@aws-amplify/backend` in root `devDependencies`), which bundled `@opentelemetry/core@2.8.0` alongside `@opentelemetry/resources@2.0.0`.
   - **The Fix**: I extracted the shared `a.schema(...)` definition into `src/lib/amplify/schema.ts` using lightweight `@aws-amplify/data-schema` (zero CDK or OpenTelemetry bundles) and isolated `@aws-amplify/backend` + `@aws-amplify/backend-cli` into `amplify/package.json`. Root dependencies dropped from **1,544 packages (47 vulnerabilities)** to **489 packages (0 vulnerabilities)**—and `npm ci`, GitHub Actions CI, and AWS Amplify Gen 3 SSR hosting all turned green.
2. **React 19 Cascading Render Lint Errors**: `eslint-config-next` caught synchronous `setState` calls inside `useEffect` in the Citation Drawer filter reset and trace timer. Refactoring the filter reset into pure derived state keyed on `citationFocusSeq` eliminated the cascading render cleanly.

---

## Real vs. Simulated & Cost Breakdown

- **What Runs for Real Today**: Deterministic `.log`/`.md`/`.json`/`.txt` parsing, fail-closed citation validation, evidence-computed confidence math, both scenarios, interactive Audit Proof, COE export, and 8 Vitest unit tests (`npm test`) running in GitHub Actions CI on every push.
- **What Is Simulated vs. Cloud-Wired**: In Local Demo Mode, workspaces and sessions persist in-browser via `LocalMockBackendAdapter`. Switching to **AWS** activates `AmplifyGen2BackendAdapter` (Cognito + AppSync/DynamoDB + S3) once `amplify_outputs.json` is provisioned, and an optional `OPENAI_API_KEY` enables LLM synthesis wrapped by the same fail-closed validator.
- **Estimated Cost**: **$0/month** at hackathon/demo scale—Local Deterministic Mode uses zero external LLM APIs, and Next.js SSR on AWS Amplify Hosting, Cognito, DynamoDB, and S3 all fit comfortably within AWS Free Tier limits.

---

## What's Next

Next, I want to pair **AWS Amplify Gen 3** managed PostgreSQL + SQL migrations with an automated CloudWatch/S3 log ingestion pipeline so incident workspaces are pre-populated the moment a PagerDuty alert fires at 3 AM.

**Try it live:** https://opstrace-sentinel.amplify.app  
**Inspect the code & tests:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel
