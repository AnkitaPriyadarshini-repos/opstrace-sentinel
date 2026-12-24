# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![AWS Amplify](https://img.shields.io/badge/AWS_Amplify-ap--southeast--2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![MIT License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

> **Most AI SRE tools guess during an outage. OpsTrace Sentinel refuses to guess when the evidence isn't there.**
>
> **Live Demo (`ap-southeast-2`):** https://opstrace-sentinel.amplify.app *(zero login required in demo mode)*

Every claim is checked against exact 1-based line ranges and `snippetHash` digests (`src/lib/engine/validator.ts` + `src/lib/incident/guardrail.ts`). If telemetry is missing or citations fail verification, OpsTrace halts at `insufficient_evidence` and blocks promotion rather than guessing a fix.

- **Also included:** 5-stage collapsible Reasoning Trace (`Parse → Retrieve → Hypothesize → Verify → Mitigate`), one-click COE Markdown preview/export, SSRF-guarded Slack/Discord/Telegram dispatch (`POST /api/dispatch`), and 3 custom log sample chips.

---

## A Recorded Run (Refusal-First)

### 1. Refused Hypothesis & Blocked Promotion (`auth-timeout-ambiguous`)

When an edge service throws `504` timeouts, on-call engineers are tempted to restart the database pool. OpsTrace rules out healthy components and refuses to declare a root cause without the missing network/upstream logs:

```text
> Investigate the token-service 504 Gateway Timeout surge in auth-edge-prod.
  workspace: auth-edge-prod (3 artifacts · SIMULATED mode)

  ● Insufficient Evidence — Initial Hypotheses Refuted               33% confidence (capped)
  ──────────────────────────────────────────────────────────────────────────────────────────
  Dependency Path:
    auth-edge (degraded) -> vpc-dns (missing logs) -> db-pool (healthy) -> redis (healthy)

  Refuted Hypotheses:
    ✕ Auth DB pool exhaustion — active_conns=12/50 (24.0% < 85% threshold)
    ✕ Redis session cache failure — p99=1.8ms, 0.00% error rate

  > Run Baseline Check (Verify-Before-Promote)
    metric             | current | post-fix control | target               | status
    -------------------+---------+------------------+----------------------+--------
    vpc/dns telemetry  | missing | unavailable      | present & correlated | BLOCKED

  ! Verdict: BLOCKED — Missing Evidence
    Required before confirmation: vpc-flow-logs, coredns-metrics, idp-jwks-server-logs

  > Audit Proof: Inject Bad Citation (Live Guardrail Test)
    Stripped audit_bad_cit_999 (L999-L999 out of bounds) — 1 citation rejected — fail-closed
```

### 2. Grounded Incident & Safe Promotion (`checkout-502`)

When logs, runbooks, and telemetry corroborate each other, OpsTrace surfaces the causal path and verifies post-fix recovery metrics before promotion:

```text
> Analyze the 502 Bad Gateway spike and p99 latency surge in checkout-api over the last 15 minutes.
  workspace: checkout-core-prod (4 artifacts · 73 indexed lines · SIMULATED mode)

  ● SEV-1 · Verified Root Cause                                        98% confidence
  ───────────────────────────────────────────────────────────────────────────────────
  Dependency Path:
    envoy-ingress (degraded) -> checkout-api v2.18.4 (degraded)
      -> pgbouncer (saturated) -> checkout_primary DB (degraded)

  Root Cause:
    Unindexed query in checkout-api v2.18.4 saturated PgBouncer and triggered 502 errors.
    External payment-gateway remained healthy (64ms p95, 0.02% errors).

  > Run Baseline Check (Verify-Before-Promote)
    metric       | current  | post-fix control | target  | status
    -------------+----------+------------------+---------+-------
    cl_waiting   | 148      | 0                | 0       | PASS
    5xx rate     | 18.4%    | 0.14%            | < 0.2%  | PASS
    p99 latency  | 15004ms  | 44ms             | ~42ms   | PASS

  ✓ Verdict: PASS — Safe to Promote
```

---

## Unseen Real-World Logs

We stress-tested 5 messy, unauthored production logs (`scripts/unseen-logs-eval.ts`) directly through `analyzeIncident` + `enforceGroundedOutput` + `runControlVerification` with zero bypasses:

| Log Case | Citations Verified | Confidence (Verdict) | Control Check | Observed Behavior & Honest Limits |
| --- | --- | --- | --- | --- |
| **Kubernetes `CrashLoopBackOff` / `OOMKilled`** | `5/5` (100%) | `58%` (`grounded`) | `HOLD — Verify Manually` | Extracted `catalog-sync-6b9d8f4c7-x9m2k (saturated) -> memory-cgroup (saturated)`; capped at `58%` without pod YAML limits or runbook |
| **PostgreSQL `deadlock detected` / `too many clients`** | `5/5` (100%) | `58%` (`grounded`) | `HOLD — Verify Manually` | Extracted `postgres-db (degraded)` from truncated trace; single-source cap (`58%`) and `HOLD` without deploy changelog |
| **Nginx `upstream prematurely closed connection`** | `3/3` (100%) | `46%` (`grounded`) | `HOLD — Verify Manually` | Extracted `nginx-ingress (degraded)` (fixed false-healthy bug); no dedicated Nginx rule yet so fell back to generic keyword summary |
| **Node.js `UnhandledPromiseRejection` / `ECONNRESET`** | `6/6` (100%) | `58%` (`grounded`) | `HOLD — Verify Manually` | **Limit exposed:** JSON `"svc"` key wasn't matched as service name (`webhook-relay-stderr` filename fallback); fell back to generic summary without downstream logs |
| **AWS Lambda `Task timed out after 30.00 seconds`** | `5/5` (100%) | `58%` (`grounded`) | `HOLD — Verify Manually` | Matched Lambda timeout (`30000ms`) + extracted `aws-lambda (degraded)`; stays on `HOLD` because VPC Flow Logs are missing |

*Reproduce anytime via `npx vitest run src/lib/__tests__/unseenLogs.test.ts`.*

---

## What Changed After Judge Feedback

- **Refusal-first product framing:** Centered the product on refusing to guess when outage evidence is missing (`BLOCKED — Missing Evidence`) and stripping unverified citations fail-closed.
- **Unseen messy log stress-testing:** Added 5 noisy real-world logs outside the authored demos, fixed a real `nginx-ingress (healthy)` status bug exposed by the test, and documented remaining parser fallbacks openly.
- **Human-in-the-loop boundary (`valid citation ≠ causal correctness`):** Verified line citations only prove a log event happened—not that it caused the outage—so operators stay in control via `Run Baseline Check` (`HOLD` / `BLOCKED` / `Safe to Promote`).

---

## 60-Second Local Run

```bash
git clone https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git
cd opstrace-sentinel
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **`Auth 504 Refusal`** or **`Checkout 502`**.

### Verification Scripts
```bash
npm run typecheck   # Strict TypeScript check (noImplicitAny, strictNullChecks)
npm run lint        # ESLint verification
npm test            # All Vitest unit, unseen-log, guardrail, and eval tests
npm run eval        # 4-scenario Golden Eval Harness (precision & refusal recall)
npm run build       # Production Next.js App Router SSR build
```

---

## Public Demo vs. AWS Amplify (`ap-southeast-2`)

| Capability | Public Local / Hosted Demo (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | Wired AWS Amplify Mode (`AMPLIFY_OUTPUTS_JSON` + Credentials) |
| --- | --- | --- |
| **Log Ingestion & Synthesis** | **Real** deterministic line parser, `SIMULATED` CloudWatch adapter (`src/lib/ingestion/cloudwatch.ts`), K8s/Lambda/Envoy forensics over `.md`/`.txt`/`.json`/`.log` uploads | **LIVE** CloudWatch `FilterLogEvents` (SigV4) when `CLOUDWATCH_LOG_GROUP` is configured; optional `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` |
| **Citation Gate & Confidence** | **Real** fail-closed validation (`documentId`, 1-based line range, `line_id`, `snippetHash`) & mathematical confidence scoring | Identical guardrail wraps live LLM responses |
| **Auth, Database & Storage** | **Simulated** via `LocalMockBackendAdapter` (`localStorage` + zero login for judges) | **Real** via AWS Amplify Gen 2/3 backend config (`amplify/auth`, `amplify/data`, `amplify/storage` — Cognito, AppSync/DynamoDB `allow.owner()`, S3, fail-closed `401`/`403` on `/api/dispatch` & live CloudWatch) |
| **COE Export & Webhook** | **Real** Markdown COE preview/export + SSRF-guarded HTTPS webhook dispatch | Enforces valid Cognito JWT before dispatching external webhooks |

- **Cognito Demo Account (when `AMPLIFY_OUTPUTS_JSON` is configured):** `<DEMO_COGNITO_EMAIL>` / `<DEMO_COGNITO_PASSWORD>` (or self-register via **Sign In → Sign Up**).

---

## Architecture & Deploy

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js App Router UI (Solitude Layout + Collapsed Trace & Sources)"]
    UI --> API["/api/analyze + /api/ingest (Schema/Size Bounds + Fail-Closed Citation Gate)"]
    UI --> DISPATCH["/api/dispatch (Cognito Auth Guard + SSRF-Safe Webhook)"]
    UI --> SVC["OpsTraceBackendService Adapter"]
    SVC --> LOCAL["Local Engine (Zero-Setup Demo + LocalStorage)"]
    SVC --> AWS["AWS Amplify Gen 2/3 (ap-southeast-2: Cognito + DynamoDB + S3 + SSR)"]
```

Deployed via `amplify.yml` in **AWS Amplify Hosting (`ap-southeast-2`)**:
1. Connect `AnkitaPriyadarshini-repos/opstrace-sentinel` (`main`) in [AWS Amplify Console](https://console.aws.amazon.com/amplify/home).
2. Keep the auto-detected `amplify.yml` SSR build settings (`npm ci` + `npm run build`, `.next/**/*`).
3. Deploy to serve the Next.js App Router app at `https://opstrace-sentinel.amplify.app`.

---

## Estimated Cost to Run

At hackathon and low-traffic demo scale, **OpsTrace Sentinel** runs at **$0/month** on AWS Free Tier + Local Deterministic Mode:

| Component | Baseline Cost (Demo Scale) | Notes |
| --- | --- | --- |
| **Reasoning Engine (Local Mode)** | **$0** | Runs deterministically on Next.js routes; zero LLM API calls required |
| **Optional LLM (`BEDROCK_MODEL_ID` / `OPENAI_API_KEY`)** | Pay-per-token (only if set) | Disabled by default; falls back to Local Engine if omitted |
| **AWS Amplify Hosting + Cognito + DynamoDB + S3** | **$0** within AWS Free Tier | Covered by AWS Free Tier build/bandwidth, Cognito MAUs, DynamoDB & S3 quotas |

---

## Production Roadmap

Beyond v1, scaling **OpsTrace Sentinel** for multi-team production fleets centers on five pillars:

1. **Event-Driven Ingestion:** OpenTelemetry Collector / CloudWatch Logs Subscription → SQS deduplication to assemble workspace bundles automatically on alert firing.
2. **Dynamic Baseline Queries:** Replace static SLO fixtures in `runControlVerification` with live Prometheus PromQL / CloudWatch Metric Math canary-vs-control comparisons.
3. **Real Service Dependency Graph:** Hydrate `buildDependencyChain` from OpenTelemetry / AWS X-Ray distributed traces and Kubernetes manifests rather than log regex extraction alone.
4. **Execution-Boundary Guardrails:** Expand `enforceGroundedOutput` (`src/lib/incident/guardrail.ts`) with Cognito group RBAC, audit logs, and human approval gates before mutating actions.
5. **Continuous Golden Eval + Stress Harness:** Gate releases in CI using `npm run eval` and `unseenLogs.test.ts` to track citation precision, refusal recall, and parser blind spots.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Ankita Priyadarshini Pallai.
