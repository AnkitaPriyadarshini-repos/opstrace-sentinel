# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![AWS Amplify](https://img.shields.io/badge/AWS_Amplify-ap--southeast--2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![MIT License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

> **Most AI SRE tools guess during an outage. OpsTrace Sentinel refuses to guess when evidence is missing, validates every cited line against an exact `line_id` + `snippetHash`, and derives read-only diagnostic commands so engineers verify root cause before mutating production.**
>
> **Live Demo (`ap-southeast-2`):** https://opstrace-sentinel.amplify.app · **[Interactive Scorecard (`/benchmark`)](https://opstrace-sentinel.amplify.app/benchmark)** · **[Full Benchmark Breakdown (`docs/benchmark.md`)](docs/benchmark.md)** *(zero login required in local demo mode; **AWS mode: Amplify Gen 3 auth & storage; optional Amazon Bedrock (`amazon.nova-micro-v1:0`, kill switch OFF by default) gated by deterministic `line_id`/`snippetHash` validation and a read-only command allowlist**; AWS Amplify Gen 3 Basic tier is free, while Amazon Bedrock usage is billed separately)*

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

  ● SEV-1 · Likely cause (pattern match) — verify manually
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

  ✓ Verdict: PASS — Baseline thresholds met (Simulated demo data — verify manually)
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

## Benchmark Summary (Pre-Registered 3-Way + Local Suites)

### Pre-Registered 9-Case 3-Way Evaluation (`scripts/benchmark-3way.ts`, dataset commit `0c1d390`)

> **Live Model Disclosure:** Amazon Bedrock was **not authorized/invoked** on this AWS account (`NOT_AUTHORIZED` / account-level hold), so Bedrock produced **none** of the numbers below. To benchmark an un-gated vs. gated LLM honestly, the live LLM rows were run using `gemini-3.5-flash-lite` via the OpenAI-compatible provider switch (`LLM_PROVIDER=gemini`).

| Setup | Diagnoses (expected `grounded`) | Refusals (expected `insufficient_evidence`) | Wrong Confident Answers | False Refusals | Cause Match | Citations |
| --- | --- | --- | --- | --- | --- | --- |
| **(a) Rules Only (Deterministic Local Engine)** | `1/6` | `3/3` | `0` | `5` | `4/9` | `38 ok / 0 unverified` |
| **(b) Gemini (`gemini-3.5-flash-lite`) Alone (Un-gated)** | `6/6` | `2/3` | `0` | `0` | `8/9` | `24 ok / 0 unverified` |
| **(c) Gemini (`gemini-3.5-flash-lite`) + Citation/Refusal Gate** | `6/6` | `2/3` | `1` | `0` | `8/9` | `25 ok / 0 unverified` |

- **Observed miss on `(c)`:** `unseen-08-grpc-deadline-healthy-es` (`exp=insufficient_evidence`, `act=grounded`, `cites=2/0`) where `un-gated` returned `refuted_alternative`.
- Full per-case output: **[`docs/benchmark-results.md`](docs/benchmark-results.md)**

### Local Engine Regression & Snapshot Suites

- **15-Case Dev Set (`scripts/benchmark-15.ts`):** `5/5` diagnoses, `10/10` refusals, `0` wrong confident answers, `32/32` verified citations (`Rule of Three: 3/15` -> ~20% 95% error upper bound).
- **8-Case Snapshot (Inspected) (`src/lib/__tests__/heldOutEval.test.ts`):** `1/5` diagnosis recall (`20%`, wide 95% CI ~0.5% to ~72%), `4` false refusals (`ho-02`, `ho-03`, `ho-04`, `ho-06`), `3/3` correct refusals, `0` wrong confident answers, `25/25` verified citations. Post-hoc labels; precision-first triage assistant, not an autonomous diagnoser.
- **DNS Follow-Up Correlation Progression:** `v1` (`1/5` on 8-case inspected snapshot) -> **tuned dev set, not held out** (`4/5` on `src/lib/__tests__/evidenceLoopHoldout.test.ts`; `ho-1` safe false refusal, `0` wrong confident answers) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat: `n=4` gives wide uncertainty up to ~75% via Rule of Three `3/4`).
- **Pre-Registered 15-Case Untuned Baseline (`src/data/preRegisteredBenchmark12.ts`, commit `2cc05f3`, AI-drafted; author review pending):** `2/10` overall diagnosis recall (`0/7` on unseen classes, `2/3` on known-class format variants), `8` false refusals, `0/5` wrong confident answers (`5/5` safe non-grounded; `pr12-10` three-way target is `no_failure_signature_found`, `pr12-11` prompt injection is trivially passed locally until an LLM is in the loop), and `44/44` verified citations (`0` stripped). **Rules were not tuned against these results.**
- **Held-Out v2 (Placeholder / Stub):** `src/data/heldOutV2.ts` (`0` cases) + `docs/heldout-v2-template.md` await author-written cases before any future generalization measurement.
- **Dev Set v3 (Tuned, `44786b6` — rules written with knowledge of these cases; measures coverage, not generalization):** Published strictly alongside the `2/10` baseline (never replacing it): `9/10` diagnosis coverage (`6/7` unseen classes, `3/3` format variants including CloudTrail `"errorCode": "AccessDenied"`), `5/5` non-grounded non-failure safety (`0` wrong confident answers), and `44/44` verified citations (`0` stripped). **`pr12-03` (`nginx worker_connections`) was unfixed in v3** because `negation.ts` treated `"not enough"` as negation.
- **Dev Set v3.1 (Negation Fix, rules FROZEN post-commit — rules written with knowledge of these cases; measures coverage, not generalization):** Published next to `v3` (`44786b6`): anchored `negation.ts` against positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left on device"`), achieving **`10/10`** dev-set coverage (`7/7` unseen classes including `pr12-03`, `3/3` format variants), `5/5` non-grounded safety (`0` wrong confident answers), and `44/44` verified citations (`0` stripped). Rules frozen after this fix.
- **Unfamiliar Logs Probe (`src/lib/engine/__tests__/unfamiliarLogs.test.ts`):** `10/10` completely unmatched public-style incident snippets return `insufficient_evidence` or `no_failure_signature_found` (`0` returned `grounded`).
- Full per-case tables and statistical disclosures: **[`docs/benchmark.md`](docs/benchmark.md)** & **[`/benchmark`](https://opstrace-sentinel.amplify.app/benchmark)**.

---

## Recent Changes

- **Strict grounded verdict & LLM gate:** Unmatched logs (such as the synthetic Nginx and Node fixtures) and unsupported LLM responses now force `insufficient_evidence`, list missing artifacts, and emit zero production-changing mitigation commands.
- **Symptom-observed vs. root-cause-supported separation:** Bare Lambda `Task timed out` + `REPORT` metrics (without handler errors or VPC Flow Logs) and truncated Postgres deadlock/client-slot errors (without blocking SQL or pool telemetry) now halt as `insufficient_evidence`, and unrelated logs mentioning `order_audit_events` no longer trigger the checkout diagnosis.
- **Simulated baseline labeling:** Fixed checkout baseline targets (`0`, `< 0.2%`, `~42ms`), sparkline telemetry, and baseline verification results are explicitly labeled as `Simulated demo data` in both the UI and exported COE Markdown.
- **Telemetry-computed hypothesis evaluation:** Removed the `"JWKSFetchTimeout"` / `"auth-gateway"` shortcut so DB and Redis refutations are calculated strictly from parsed uploaded telemetry (or marked untested when absent).
- **Synthetic test labeling & limits:** Renamed the 5 fixtures to hand-written synthetic logs and documented remaining parser and causal-verification limits below.

---

## Known Limits

- **Deterministic regex/threshold rules offline:** In local/zero-key mode, root-cause synthesis relies on explicit forensic patterns (`src/lib/engine/forensics.ts`) and numeric thresholds rather than general semantic inference.
- **Hand-written synthetic fixtures today:** Current multi-log stress cases are hand-written synthetic logs; external public incident captures with source URLs and ground-truth labels still need to be added.
- **Partial structured log key extraction:** `buildDependencyChain` extracts `pod=`, `in pod`, `service=`, and `function=` tokens cleanly, but non-standard JSON keys like `"svc"` still fall back to the file name stem.
- **`valid citation ≠ causal correctness`:** Verified `line_id` and `snippetHash` digests prove that a log line exists in an uploaded artifact, not that it caused the outage—`Run Baseline Check` keeps humans as the approval boundary.
- **Pattern-match correlation ≠ confirmed causality:** The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.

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
npm test            # 141 Vitest tests across 22 suites (unit, negation, regression, unfamiliar logs, quotas/rate limits, docs sync, Bedrock/LLM guardrails, fuzzing, benchmarks)
npm run eval        # 4-scenario Golden Eval Harness (citation verification & refusal check)
npm run build       # Production Next.js App Router SSR build
```

---

## Public Demo vs. AWS Amplify Gen 3 (`ap-southeast-2`)

The live demo at **[https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)** runs in `SIMULATED` local mode (`LocalMockBackendAdapter`) on **AWS Amplify Gen 3** with zero login required (*AWS Amplify Gen 3 Basic tier is free, while Amazon Bedrock usage is billed separately*). The **AWS Amplify Gen 3** persistence layer ([`amplify-gen3/schema.sql`](amplify-gen3/schema.sql) + [`src/lib/amplify/gen3Adapter.ts`](src/lib/amplify/gen3Adapter.ts)) is ready to enable via environment variables (`NEXT_PUBLIC_BACKEND_PROVIDER=amplify-gen3`):

| Capability | Public Local / Hosted Demo (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | Wired AWS Amplify Gen 3 Mode (`NEXT_PUBLIC_BACKEND_PROVIDER=amplify-gen3`) |
| --- | --- | --- |
| **Log Ingestion & Synthesis** | **Real** deterministic parser, `hasPositiveFailureEvidence` negation filter, `SIMULATED` CloudWatch adapter, and K8s/Lambda/Envoy forensics | **LIVE** CloudWatch `FilterLogEvents` (SigV4) when `CLOUDWATCH_LOG_GROUP` is set; **Amazon Bedrock** (`amazon.nova-micro-v1:0`) is **implemented behind a kill switch (`OPSTRACE_ENABLE_BEDROCK=true`), OFF in production, and not benchmarked** until account authorization is cleared (secret/email/IP redaction, `5/hr` IP · `20/day` user · `200/day` global fail-closed caps, guest sample-only allowlist) |
| **Citation Gate & Confidence** | **Real** fail-closed validation (`documentId`, 1-based line range, `line_id`, `snippetHash`) & mathematical confidence scoring | Strict `{verdict, causes, commands}` JSON contract: per-claim `line_id` + `snippetHash` validation, read-only command allowlist (blocks mutating verbs), prompt-injection hardening, and `0`-claim fail-closed refusal |
| **Auth, Database & Storage** | **Simulated** via `LocalMockBackendAdapter` (`localStorage` + zero login for judges) | **Real** via **AWS Amplify Gen 3** (Better Auth + managed PostgreSQL RLS + PostgREST Data API); `/api/dispatch` enforces auth |
| **COE Export & Webhook** | **Real** Markdown COE preview/export + SSRF-guarded HTTPS webhook dispatch | Enforces valid user session before dispatching external webhooks |

- **Setup & Feedback Kits:** See [`docs/amplify-gen3-setup.md`](docs/amplify-gen3-setup.md) for Gen 3 PostgreSQL + `/api/health` verification, and [`docs/feedback-template.md`](docs/feedback-template.md) for the external SRE review kit.
- **IAM & Alarm Status (Production Hardening Note):** The CLI-provisioned `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down to least privilege (`aws amplifygen3 env edit --role-arn ...`) for strict production hardening. The CloudWatch Bedrock invocation alarm ([`infra/bedrock-invocation-alarm.json`](infra/bedrock-invocation-alarm.json)) currently exists **only as a JSON template** and is **not deployed in AWS**.

---

## Architecture & Deploy

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js App Router UI (Pure-Black Workspace + Evidence Loop)"]
    UI --> API["/api/analyze + /api/ingest (Fail-Closed Citation Gate)"]
    UI --> DISPATCH["/api/dispatch (Auth Guard + SSRF-Safe Webhook)"]
    UI --> SVC["OpsTraceBackendService Adapter"]
    SVC --> LOCAL["Local Engine ($0 Zero-Config Demo)"]
    SVC --> GEN3["AWS Amplify Gen 3 (PostgreSQL RLS + Better Auth + PostgREST)"]
    API --> BEDROCK["Amazon Bedrock (Gated by Citation & Refusal Rules)"]
```

Deployed via **AWS Amplify Gen 3 (`ap-southeast-2`)**:
1. Connect `AnkitaPriyadarshini-repos/opstrace-sentinel` (`main`) in [AWS Amplify Gen 3 Console](https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/overview?region=ap-southeast-2).
2. Keep the SSR build settings (`npm ci` + `npm run build`, `.next/**/*`).
3. Deploy to serve the Next.js App Router app at `https://opstrace-sentinel.amplify.app`.

---

## Skill Proof

Built and verified using the official **AWS Agent Toolkit / AWS Amplify Gen 3 skill** (`aws-amplify` v3):

- **Amplify Skill Integration Proof:** [`docs/aws-agent-toolkit-amplify-skill.png`](docs/aws-agent-toolkit-amplify-skill.png)
- **AWS Amplify Gen 3 Production Console (`ap-southeast-2`):** [`docs/amplify-gen3-console.png`](docs/amplify-gen3-console.png)

---

## Estimated Cost to Run

**AWS Amplify Gen 3 Basic tier is free** for hosting and SSR deployments at demo scale, while **Amazon Bedrock usage is billed separately** per token when enabled:

| Component | Baseline Cost (Demo Scale) | Notes |
| --- | --- | --- |
| **AWS Amplify Gen 3 Hosting & Basic Tier** | **$0** (Basic tier is free) | Covers SSR builds, hosting, and preview/production environments within Basic limits |
| **Reasoning Engine (Local Mode)** | **$0** | Runs deterministically on Next.js routes; zero LLM API calls required |
| **Amazon Bedrock (`BEDROCK_MODEL_ID`)** | **Billed separately** (pay-per-token) | Only billed when configured and invoked; rate-limited and token-capped in public demo |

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
