# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![AWS Amplify](https://img.shields.io/badge/AWS_Amplify-ap--southeast--2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![MIT License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

> **Most AI SRE tools guess during an outage. OpsTrace Sentinel refuses to guess when the evidence isn't there.**
>
> **Live Demo (`ap-southeast-2`):** https://opstrace-sentinel.amplify.app *(zero login required in demo mode)*

> **For Hackathon Judges:** Explore the [Live App](https://opstrace-sentinel.amplify.app) · [Local Engine Benchmark Scorecard (`/benchmark`)](https://opstrace-sentinel.amplify.app/benchmark) (`15-case dev set`: `5/5` diagnoses, `10/10` refusals, `0` wrong confident answers; `8-case snapshot (inspected)`: `1/5` diagnosis recall, `4` false refusals, `3/3` correct refusals, `0` wrong confident answers; `25/25` + `32/32` verified citations; `Live AWS model path is not benchmarked by this suite`) · `$0/mo Local Demo` (*Live AWS mode bills per Amplify/managed DB usage*) · Dual [Amplify Gen 2 (`amplify/`)](amplify/backend.ts) & [Amplify Gen 3 (`amplify-gen3/schema.sql`)](amplify-gen3/schema.sql) architecture. AWS Agent Toolkit skill verification logs/screenshots will be linked alongside the final submission video.

Every citation is checked against exact 1-based line ranges and `snippetHash` digests (`src/lib/engine/validator.ts` + `src/lib/incident/guardrail.ts`)—confirming excerpt provenance while relying on forensic rules and human review for causal correctness. If telemetry is missing or citations fail verification, OpsTrace halts at `insufficient_evidence` and blocks promotion rather than guessing a fix.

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

  ✓ Verdict: PASS — Safe to Promote (Simulated demo data)
```

---

## Hand-Written Synthetic Logs

We tested 5 hand-written synthetic logs (`scripts/synthetic-logs-eval.ts`) directly through `analyzeIncident` + `enforceGroundedOutput` + `runControlVerification` with zero bypasses:

| Synthetic Log Case | Citations Verified | Verdict & Confidence | Control Check | Observed Behavior |
| --- | --- | --- | --- | --- |
| **Kubernetes `CrashLoopBackOff` / `OOMKilled`** | `5/5` | `grounded` (`58%`) | `HOLD — Verify Manually` | Termination mechanism matched (`OOMKilled` / exit 137): extracted `catalog-sync-6b9d8f4c7-x9m2k (saturated) -> memory-cgroup (saturated)`; explicitly notes Pod YAML limits & heap cause are unverified |
| **PostgreSQL `deadlock detected` / `too many clients`** | `5/5` | `insufficient_evidence` (`19%`) | `BLOCKED — Missing Evidence` | Extracted `postgres-db (degraded)`; treated lock/slot errors as **symptom observed only** without blocking SQL or `pg_stat_activity` telemetry |
| **Nginx `upstream prematurely closed connection`** | `3/3` | `insufficient_evidence` (`15%`) | `BLOCKED — Missing Evidence` | Extracted `nginx-ingress (degraded)`; refused without guessing because no matching causal forensic rule exists |
| **Node.js `UnhandledPromiseRejection` / `ECONNRESET`** | `6/6` | `insufficient_evidence` (`27%`) | `BLOCKED — Missing Evidence` | Refused without guessing (no matching causal forensic rule); JSON `"svc"` key fell back to filename (`webhook-relay-stderr`) |
| **AWS Lambda `Task timed out after 30.00 seconds`** | `5/5` | `insufficient_evidence` (`19%`) | `BLOCKED — Missing Evidence` | Extracted `aws-lambda (degraded)`; treated bare timeout + `REPORT` as **symptom observed only** (VPC NAT & handler blocking cause missing) |

*Reproduce via `npx vitest run src/lib/__tests__/syntheticLogs.test.ts`.*

---

## 15-Log Benchmark Scorecard (Local Engine — Deterministic Path)

Curated by the author during development to test negation traps, zero-count logs, and missing-evidence scenarios (`scripts/benchmark-15.ts`), covering 5 diagnosable failure logs, 5 ambiguous/symptom-only logs, and 5 healthy/negated/zero-count logs modeled on common public incident patterns (Kubernetes, Postgres, Envoy/Nginx, Node.js, AWS Lambda, DynamoDB, IAM), run end-to-end through `analyzeIncident` → `enforceGroundedOutput` → `buildDependencyChain` → `runControlVerification`:

| Metric | Observed Score |
| --- | --- |
| **Correct Diagnoses** (`grounded` expected `grounded`) | **5 / 5** (`0` false refusals) |
| **Correct Refusals** (`insufficient_evidence` expected `insufficient_evidence`) | **10 / 10** (5/5 ambiguous, 5/5 healthy/negated) |
| **Wrong Confident Answers (15-case set)** | **0** |
| **Unverified Citations Stripped** | **0** (`32` verified) |

*Scope note:* Author-written 15-case local regression set — verifies the deterministic local engine path, not a live LLM or production outage distribution. 0/15 failures only bounds risk within this set. With 0 failures in 15 cases, the approximate 95% upper bound on the true failure rate is ~20% (Rule of Three: 3/15). With 1/5 diagnoses on the inspected snapshot, the 95% confidence interval for recall is wide (~0.5% to ~72%). Live AWS model path is not benchmarked by this suite.

*8-Case Snapshot (Inspected) (`src/lib/__tests__/heldOutEval.test.ts`, observed snapshot — not a pass/fail gate):* **1/5** diagnosis recall (`20%`, **4** false refusals: `ho-02`, `ho-03`, `ho-04`, `ho-06`; **3/3** correct refusals: `ho-01`, `ho-05`, `ho-08`), **0** wrong confident answers, and **25/25** verified citations (`0` stripped). Expected labels assigned by the author after inspection. For any future held-out evaluation, expected labels will be committed before running the engine. The deterministic local engine is intentionally **precision-first**: high abstention (`7/8` on this snapshot) with zero guessed root causes. On unfamiliar logs, the tool declines most of the time (`4/5` false refusals on this snapshot). It is a triage assistant, not an autonomous diagnoser, acting in production as a fail-closed safety gate over a live AWS model. (*If tuned against later, these 8 cases become dev set v2 and must not be reported as held out.*)

| Benchmark Case | Group | Expected | Actual | Confidence | Control |
| --- | --- | --- | --- | --- | --- |
| `bm-k8s-oomkilled` | failure | `grounded` | `grounded` | `46%` | `HOLD — Verify Manually` |
| `bm-k8s-imagepull` | failure | `grounded` | `grounded` | `46%` | `HOLD — Verify Manually` |
| `bm-aws-dynamodb-throttle` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-aws-iam-denied` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-envoy-keepalive-502` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-envoy-bare-502` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `17%` | `BLOCKED — Missing Evidence` |
| `bm-lambda-bare-timeout` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `7%` | `BLOCKED — Missing Evidence` |
| `bm-pg-bare-deadlock` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `7%` | `BLOCKED — Missing Evidence` |
| `bm-nginx-upstream-closed` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `9%` | `BLOCKED — Missing Evidence` |
| `bm-node-unhandled-econnreset` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `9%` | `BLOCKED — Missing Evidence` |
| `bm-health-oom-negated` | healthy | `insufficient_evidence` | `insufficient_evidence` | `11%` | `BLOCKED — Missing Evidence` |
| `bm-health-pgbouncer-ok` | healthy | `insufficient_evidence` | `insufficient_evidence` | `9%` | `BLOCKED — Missing Evidence` |
| `bm-health-lambda-fast` | healthy | `insufficient_evidence` | `insufficient_evidence` | `17%` | `BLOCKED — Missing Evidence` |
| `bm-health-envoy-zero` | healthy | `insufficient_evidence` | `insufficient_evidence` | `5%` | `BLOCKED — Missing Evidence` |
| `bm-health-k8s-iam-ok` | healthy | `insufficient_evidence` | `insufficient_evidence` | `17%` | `BLOCKED — Missing Evidence` |

*Reproduce via `npx vitest run src/lib/__tests__/benchmark15.test.ts`.*

---

## Recent Changes

- **Strict grounded verdict & LLM gate:** Unmatched logs (such as the synthetic Nginx and Node fixtures) and unsupported LLM responses now force `insufficient_evidence`, list missing artifacts, and emit zero production-changing mitigation commands.
- **Symptom-observed vs. root-cause-supported separation:** Bare Lambda `Task timed out` + `REPORT` metrics (without handler errors or VPC Flow Logs) and truncated Postgres deadlock/client-slot errors (without blocking SQL or pool telemetry) now halt as `insufficient_evidence`, and unrelated logs mentioning `order_audit_events` no longer trigger the checkout diagnosis.
- **Simulated baseline labeling:** Fixed checkout baseline targets (`0`, `< 0.2%`, `~42ms`), sparkline telemetry, and `PASS — Safe to Promote` are explicitly labeled as `Simulated demo data` in both the UI and exported COE Markdown.
- **Telemetry-computed hypothesis evaluation:** Removed the `"JWKSFetchTimeout"` / `"auth-gateway"` shortcut so DB and Redis refutations are calculated strictly from parsed uploaded telemetry (or marked untested when absent).
- **Synthetic test labeling & limits:** Renamed the 5 fixtures to hand-written synthetic logs and documented remaining parser and causal-verification limits below.

---

## Known Limits

- **Deterministic regex/threshold rules offline:** In local/zero-key mode, root-cause synthesis relies on explicit forensic patterns (`src/lib/engine/forensics.ts`) and numeric thresholds rather than general semantic inference.
- **Hand-written synthetic fixtures today:** Current multi-log stress cases are hand-written synthetic logs; external public incident captures with source URLs and ground-truth labels still need to be added.
- **Partial structured log key extraction:** `buildDependencyChain` extracts `pod=`, `in pod`, `service=`, and `function=` tokens cleanly, but non-standard JSON keys like `"svc"` still fall back to the file name stem.
- **`valid citation ≠ causal correctness`:** Verified `line_id` and `snippetHash` digests prove that a log line exists in an uploaded artifact, not that it caused the outage—`Run Baseline Check` keeps humans as the approval boundary.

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
npm test            # 57/57 Vitest tests across 9 suites (unit, negation, evidence loop, 15-log benchmark, Gen 3 adapter)
npm run eval        # 4-scenario Golden Eval Harness (100% precision & refusal recall)
npm run build       # Production Next.js App Router SSR build
```

---

## Public Demo vs. AWS Amplify (`ap-southeast-2`)

The live demo at **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)** runs at **$0/month** in `SIMULATED` local mode (`LocalMockBackendAdapter`) with zero login required (*Live AWS mode bills per Amplify Hosting, Cognito, managed PostgreSQL/DynamoDB, S3, and any enabled Bedrock usage*). Both **AWS Amplify Gen 2** ([`amplify/`](amplify/backend.ts)) and **AWS Amplify Gen 3** ([`amplify-gen3/schema.sql`](amplify-gen3/schema.sql) + [`src/lib/amplify/gen3Adapter.ts`](src/lib/amplify/gen3Adapter.ts)) persistence layers are built and ready to enable via environment variables (`NEXT_PUBLIC_BACKEND_PROVIDER=amplify-gen3` or `AMPLIFY_OUTPUTS_JSON`):

| Capability | Public Local / Hosted Demo (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | Wired AWS Amplify Mode (Gen 2 `AMPLIFY_OUTPUTS_JSON` or Gen 3 Env Vars) |
| --- | --- | --- |
| **Log Ingestion & Synthesis** | **Real** deterministic parser, `hasPositiveFailureEvidence` negation filter, `SIMULATED` CloudWatch adapter, and K8s/Lambda/Envoy forensics | **LIVE** CloudWatch `FilterLogEvents` (SigV4) when `CLOUDWATCH_LOG_GROUP` is set; optional `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` |
| **Citation Gate & Confidence** | **Real** fail-closed validation (`documentId`, 1-based line range, `line_id`, `snippetHash`) & mathematical confidence scoring | Identical guardrail wraps live LLM responses |
| **Auth, Database & Storage** | **Simulated** via `LocalMockBackendAdapter` (`localStorage` + zero login for judges) | **Real** via **Gen 2** (Cognito + AppSync/DynamoDB `allow.owner()` + S3) or **Gen 3** (Better Auth + managed PostgreSQL RLS + PostgREST Data API); `/api/dispatch` enforces auth |
| **COE Export & Webhook** | **Real** Markdown COE preview/export + SSRF-guarded HTTPS webhook dispatch | Enforces valid user JWT before dispatching external webhooks |

- **Setup & Feedback Kits:** See [`docs/amplify-gen3-setup.md`](docs/amplify-gen3-setup.md) for Gen 3 PostgreSQL + `/api/health` verification, and [`docs/feedback-template.md`](docs/feedback-template.md) for the external SRE review kit.

---

## Architecture & Deploy

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js App Router UI (Pure-Black Workspace + Evidence Loop)"]
    UI --> API["/api/analyze + /api/ingest (Fail-Closed Citation Gate)"]
    UI --> DISPATCH["/api/dispatch (Auth Guard + SSRF-Safe Webhook)"]
    UI --> SVC["OpsTraceBackendService Adapter"]
    SVC --> LOCAL["Local Engine ($0/mo Zero-Config Demo)"]
    SVC --> GEN2["Amplify Gen 2 (Cognito + DynamoDB + S3)"]
    SVC --> GEN3["Amplify Gen 3 (PostgreSQL RLS + Better Auth + PostgREST)"]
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
5. **Continuous Golden Eval + Synthetic Stress Harness:** Gate releases in CI using `npm run eval` and `syntheticLogs.test.ts` to track citation precision, refusal recall, and parser blind spots.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Ankita Priyadarshini Pallai.
