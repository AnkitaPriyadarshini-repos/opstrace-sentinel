# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![AWS Amplify Gen 2](https://img.shields.io/badge/AWS_Amplify-Gen_2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![MIT License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

**OpsTrace Sentinel** is an AI Incident & Knowledge Copilot featuring a live 5-stage **Reasoning Trace** (`Parse → Retrieve → Hypothesize → Verify → Mitigate`), **Dependency Path & Matched Runbook/Change Recall**, a **Verify-Before-Promote Baseline Control Check**, deep key-free **Kubernetes / AWS CloudWatch / DynamoDB / Envoy log forensics** with **3 one-click sample log chips** (`K8s OOMKilled`, `Lambda Timeout`, `Envoy 502 UC`), a **fail-closed citation validator**, an **evidence-computed confidence model**, hypothesis refutation & `insufficient_evidence` gating, an **In-App COE Preview Modal** (`Copy Markdown` / `Download .md`), and **SSRF-guarded Webhook COE Dispatch** (`POST /api/dispatch` for Slack / Discord / Telegram).

## A Recorded Run

Every finding is tied to exact 1-based line citations, workspace context, and a deterministic **Verify-Before-Promote** control check before resolving an incident.

### 1. Grounded Incident & Safe Promotion (`checkout-502`)

```text
> Analyze the 502 Bad Gateway spike and p99 latency surge in checkout-api over the last 15 minutes.
  workspace: checkout-core-prod (4 artifacts · 73 indexed lines · SIMULATED mode)

  ● SEV-1 · Verified Root Cause                                        98% confidence
  ───────────────────────────────────────────────────────────────────────────────────
  Dependency Path:
    envoy-ingress (degraded) -> checkout-api v2.18.4 (degraded)
      -> pgbouncer (saturated) -> checkout_primary DB (degraded)

  Matched Runbook & Change Context:
    · runbook-checkout-502-latency.md — Envoy 502 triage & ArgoCD rollback SOP
    · recent-deploy-changelog.txt — v2.18.4 PR #4821 query + skipped index migration

  Root Cause:
    Unindexed query in checkout-api v2.18.4 saturated PgBouncer and triggered 502 errors.
    External payment-gateway remained healthy (64ms p95, 0.02% errors).

  Recommended Fix:
    $ kubectl argo rollouts undo checkout-api -n prod-checkout
    SQL> SET default_pool_size = 40; RELOAD;
    SQL> ALTER DATABASE checkout_primary SET statement_timeout = '1500ms';

  > Run Baseline Check (Verify-Before-Promote)
    metric       | current  | post-fix control | target  | status
    -------------+----------+------------------+---------+-------
    cl_waiting   | 148      | 0                | 0       | PASS
    5xx rate     | 18.4%    | 0.14%            | < 0.2%  | PASS
    p99 latency  | 15004ms  | 44ms             | ~42ms   | PASS

  ✓ Verdict: PASS — Safe to Promote
```

### 2. Refuted Hypothesis & Blocked Promotion (`auth-timeout-ambiguous`)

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

## 60-Second Local Run

```bash
git clone https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git
cd opstrace-sentinel
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and select either built-in scenario or click one of the **3 sample log chips** (`K8s OOMKilled`, `Lambda Timeout`, `Envoy 502 UC`) above the composer:
1. **Checkout 502 & PgBouncer (`checkout-502`)** — Grounded `SEV-1` rollout regression correlating logs, runbook mitigation, and telemetry.
2. **Auth 504 (`auth-timeout-ambiguous`)** — Refutes intuitive DB/Redis exhaustion (`24%` pool utilization, `1.8ms` Redis) and halts honestly at `insufficient_evidence` until missing `vpc-flow-logs`, `coredns-metrics`, and `idp-jwks-server-logs` are uploaded.
3. **Custom Sample Chips (`K8s OOMKilled` / `Lambda Timeout` / `Envoy 502 UC`)** — Loads realistic raw `.log`/`.json` artifacts into a staging workspace and runs live `POST /api/analyze` + fail-closed verification with one click.

### Demo Account (AWS Mode)
- **Local Demo Mode (Default on Visit):** Requires **zero login** — judges can immediately launch scenarios, upload logs, run **Audit Proof**, preview/download COE Markdown, and dispatch webhooks.
- **AWS Amplify Mode (Cognito + DynamoDB + S3):** Activated automatically when `AMPLIFY_OUTPUTS_JSON` is configured in Amplify Environment Variables.
  - **Cognito Demo Email:** `<DEMO_COGNITO_EMAIL>` *(or create an account directly via **Sign In → Sign Up**)*
  - **Cognito Demo Password:** `<DEMO_COGNITO_PASSWORD>`

### Verification Scripts
```bash
npm run typecheck   # Strict TypeScript check (noImplicitAny, strictNullChecks)
npm run lint        # ESLint verification
npm test            # Vitest unit/integration tests (validator, parser, CloudWatch, auth, guardrail, eval harness)
npm run eval        # Golden eval suite (4 scenarios: precision, refusal recall, custom logs, adversarial guardrail)
npm run build       # Production Next.js App Router SSR build
```

---

## Real vs. Simulated (Honesty & Scope)

| Capability | Runs Locally Today (Zero Config) | Requires Provisioned AWS / LLM Keys |
| --- | --- | --- |
| **Log/Runbook Parsing & Retrieval** | **Real** deterministic line parser, `LIVE`/`SIMULATED` CloudWatch ingestion adapter (`src/lib/ingestion/cloudwatch.ts`), JSON/JSONL CloudWatch/K8s/Envoy/DB forensics (`src/lib/engine/forensics.ts`) over `.md`, `.txt`, `.json`, `.log` uploads + demo datasets | **LIVE** CloudWatch pull when `CLOUDWATCH_LOG_GROUP` + AWS credentials are configured; optional `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` enhances synthesis |
| **Fail-Closed Citation Validator** | **Real** (`src/lib/engine/validator.ts`) verifies `documentId`, 1-based line range, `line_id`, `snippetHash`, and exact excerpt match before API response; forces `insufficient_evidence` if 0 citations survive | Same validator wraps live LLM outputs |
| **Evidence-Computed Confidence** | **Real** (`src/lib/engine/confidence.ts`) calculates diversity, validated citation count, verification checks, refutation penalties, and hard caps | — |
| **COE Markdown Preview, Export & Webhook Dispatch** | **Real** (`src/lib/exportPostMortem.ts` + In-App **Preview COE** modal with `Copy Markdown` / `Download .md` + SSRF-guarded `POST /api/dispatch`) sends formatted COE reports to Slack, Discord, Telegram, or HTTPS webhooks | **Fail-closed Cognito auth guard** (`401`/`403`) enforced on `/api/dispatch` & live CloudWatch ingestion when `AMPLIFY_OUTPUTS_JSON` is active |
| **Auth, Database & Object Storage** | **Simulated** in Local Demo Mode via `LocalMockBackendAdapter` (`localStorage` + pre-seeded workspaces; open when `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | **Real** via `AmplifyGen2BackendAdapter` (Cognito, AppSync/DynamoDB `allow.owner()`, S3) once `AMPLIFY_OUTPUTS_JSON` or `amplify_outputs.json` is wired |

---

## Deploy / Live Demo

> **Live Demo URL:** https://opstrace-sentinel.amplify.app

Deploy in 3 clicks via [AWS Amplify Console](https://console.aws.amazon.com/amplify/home):
1. Open **AWS Amplify Console** → **Deploy an app** → **GitHub** and select `AnkitaPriyadarshini-repos/opstrace-sentinel` (`main`).
2. Keep the auto-detected `amplify.yml` SSR build settings (`npm ci` + `npm run build` with `.next/**/*` artifacts).
3. Click **Save and deploy** — Amplify builds `.next` and serves the SSR Next.js App Router app at `https://opstrace-sentinel.amplify.app`.

---

## Architecture

```mermaid
flowchart LR
    USER["User (On-Call SRE)"] --> UI["Next.js App Router UI (ErrorBoundary + 5-Stage Trace + LIVE/SIMULATED Badge)"]
    UI --> API["/api/analyze + /api/ingest (Schema/Size Bounds + CloudWatch Adapter + Fail-Closed Validator)"]
    UI --> DISPATCH["/api/dispatch (Cognito Auth Guard + SSRF-Safe Webhook)"]
    UI --> SVC["OpsTraceBackendService Adapter"]
    SVC --> LOCAL["Local Demo Engine (localStorage + Dual Scenarios)"]
    SVC --> AWS["AWS Amplify Gen 2 (Cognito + DynamoDB/AppSync + S3 + Hosting)"]
```

### Engineering Rigor Highlights
- **Fail-Closed Citation Validator (`src/lib/engine/validator.ts`)**: Verifies every citation's `documentId`, 1-based line range, `line_id`, `snippetHash`, and normalized excerpt text (`rejectedCitations`). If zero valid citations survive, overrides verdict to `insufficient_evidence`.
- **Service Dependency Path, Episodic Recall & Baseline Control Check (`src/lib/incident/verification.ts`)**: Extracts ordered service blast-radius topology (`envoy-ingress -> checkout-api -> pgbouncer -> checkout_primary DB`), surfaces matched workspace runbook/changelog context, and executes deterministic verify-before-promote SLO checks (`PASS — Safe to Promote` vs `BLOCKED — Missing Evidence`) included in COE exports.
- **CloudWatch `LIVE` vs. `SIMULATED` Ingestion (`src/lib/ingestion/cloudwatch.ts`)**: Pulls CloudWatch `FilterLogEvents` via SigV4 when `CLOUDWATCH_LOG_GROUP` + AWS credentials exist and falls back cleanly to `SIMULATED` mode with an explicit TopBar badge when unconfigured.
- **Request Bounds & Fail-Closed Auth (`src/lib/security/`)**: Enforces JSON schema/size bounds (`400`/`413`) on `/api/analyze`, wraps the UI in `DashboardErrorBoundary`, and locks `/api/dispatch` and live CloudWatch ingestion behind Cognito JWT checks (`401`/`403`) in live Amplify mode while keeping `SIMULATED` triage accessible when `NEXT_PUBLIC_ALLOW_DEMO_MODE=true`.
- **Transparent Evidence Confidence (`src/lib/engine/confidence.ts`)**: Computes score strictly from distinct validated source types (`0–3`), validated citation count (`0–5`), verification checks, and refutation/missing-evidence penalties, with a UI formula breakdown.
- **Hypothesis Refutation & Epistemic Restraint**: `auth-timeout-ambiguous` disproves DB pool and Redis bottlenecks via telemetry thresholds and blocks blind restarts when `vpc-flow-logs` and `idp-jwks-server-logs` are absent.
- **Authentic COE Preview, Export & SSRF-Guarded Dispatch (`src/lib/exportPostMortem.ts`, `src/app/api/dispatch/route.ts`)**: Includes an in-app **Preview COE** modal (`Copy Markdown`, `Download .md`, `Esc` to close), structured Five Whys + Action Items export, and `https://`-only, private-IP-blocked webhook dispatch (`POST /api/dispatch`).
- **Swappable Backend Boundary (`src/lib/backend/interface.ts`)**: Single `OpsTraceBackendService` interface cleanly decouples Local Demo Mode, AWS Amplify Gen 2 (`Cognito` + `AppSync/DynamoDB` + `S3`), and future Amplify Gen 3 adapters.

---

## Estimated Cost to Run

At hackathon and low-traffic demo scale, **OpsTrace Sentinel** runs at **$0/month** on AWS Free Tier + Local Deterministic Mode:

| Component | Baseline Cost (Demo / Hackathon Scale) | Notes |
| --- | --- | --- |
| **Reasoning Engine (Local Mode)** | **$0** | Runs deterministically on Next.js server routes; zero external LLM API calls required |
| **Optional LLM Mode (`BEDROCK_MODEL_ID` / `OPENAI_API_KEY`)** | Pay-per-token (only if env vars are set) | Disabled by default; falls back to Local Deterministic Engine if omitted |
| **AWS Amplify Hosting (SSR)** | **$0** within AWS Free Tier | 12-month free tier covers 1,000 build minutes/month & 15 GB served |
| **Amazon Cognito + AppSync/DynamoDB + S3** | **$0** within AWS Free Tier | Cognito MAUs (up to 50k), DynamoDB 25 GB / 25 WCU+RCU always-free tier, S3 5 GB |

---

## Production Roadmap

Beyond the v1 deterministic + Amplify Gen 2 copilot, scaling **OpsTrace Sentinel** for multi-team production fleets centers on five pillars:

1. **Event-Driven Ingestion:** Replace manual/on-demand log pulls with an OpenTelemetry Collector / AWS CloudWatch Logs Subscription → SQS deduplication pipeline so alerts automatically assemble workspace bundles within seconds of page firing.
2. **Dynamic Baseline Queries:** Upgrade `runControlVerification` from static SLO fixtures to live Prometheus PromQL / CloudWatch Metric Math queries comparing canary vs. control time windows automatically.
3. **Real Service Dependency Graph:** Hydrate `buildDependencyChain` dynamically from OpenTelemetry / AWS X-Ray distributed trace spans and Kubernetes service manifests instead of text extraction alone.
4. **Execution-Boundary Guardrails:** Expand `enforceGroundedOutput` (`src/lib/incident/guardrail.ts`) with Cognito group RBAC, audit logging, and human approval gates before mutating remediation commands execute.
5. **Continuous Golden Eval Harness:** Run the 4-scenario CI gate (`npm run eval`) against every prompt, parser, and model upgrade to enforce 100% citation precision, refusal recall, and root-cause accuracy before release.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Ankita Priyadarshini Pallai.


