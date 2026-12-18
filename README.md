# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![AWS Amplify Gen 2](https://img.shields.io/badge/AWS_Amplify-Gen_2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![MIT License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

**OpsTrace Sentinel** is an AI Incident & Knowledge Copilot featuring a live 5-stage **Reasoning Trace** (`Parse → Retrieve → Hypothesize → Verify → Mitigate`), deep key-free **Kubernetes / AWS CloudWatch / DynamoDB / Envoy log forensics**, a **fail-closed citation validator**, an **evidence-computed confidence model**, hypothesis refutation & `insufficient_evidence` gating, one-click **Correction of Errors (COE)** Markdown export, and **Webhook COE Dispatch** (`Slack` / `Discord` / `Telegram`).

## 60-Second Local Run

```bash
git clone https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git
cd opstrace-sentinel
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and select either built-in scenario in the left sidebar:
1. **Checkout 502 & PgBouncer (`checkout-502`)** — Grounded `SEV-1` rollout regression correlating logs, runbook mitigation, and telemetry.
2. **Auth 504 (`auth-timeout-ambiguous`)** — Refutes intuitive DB/Redis exhaustion (`24%` pool utilization, `1.8ms` Redis) and halts honestly at `insufficient_evidence` until missing `vpc-flow-logs`, `coredns-metrics`, and `idp-jwks-server-logs` are uploaded.

### Verification Scripts
```bash
npm run typecheck   # Strict TypeScript check (noImplicitAny, strictNullChecks)
npm run lint        # ESLint verification
npm test            # Vitest unit tests (11/11: validator, confidence, scenarios, K8s/CloudWatch forensics, webhook, COE export)
npm run build       # Production Next.js App Router SSR build
```

---

## Real vs. Simulated (Honesty & Scope)

| Capability | Runs Locally Today (Zero Config) | Requires Provisioned AWS / LLM Keys |
| --- | --- | --- |
| **Log/Runbook Parsing & Retrieval** | **Real** deterministic line parser, JSON/JSONL CloudWatch/K8s/Envoy/DB forensics (`src/lib/engine/forensics.ts`) over `.md`, `.txt`, `.json`, `.log` uploads + demo datasets | Optional `BEDROCK_MODEL_ID` / `OPENAI_API_KEY` enhances synthesis; deterministic engine runs as fallback |
| **Fail-Closed Citation Validator** | **Real** (`src/lib/engine/validator.ts`) checks every `documentId`, 1-based line range, and exact excerpt match before API response; forces `insufficient_evidence` if 0 citations survive | Same validator wraps live LLM outputs |
| **Evidence-Computed Confidence** | **Real** (`src/lib/engine/confidence.ts`) calculates diversity, validated citation count, verification checks, refutation penalties, and hard caps | — |
| **COE Markdown Export & Webhook Dispatch** | **Real** (`src/lib/exportPostMortem.ts` + `POST /api/dispatch`) downloads structured COE reports and dispatches summaries to Slack, Discord, Telegram, or HTTPS webhooks | — |
| **Auth, Database & Object Storage** | **Simulated** in Local Demo Mode via `LocalMockBackendAdapter` (`localStorage` + pre-seeded workspaces) | **Real** via `AmplifyGen2BackendAdapter` (Cognito, AppSync/DynamoDB, S3) once `AMPLIFY_OUTPUTS_JSON` or `amplify_outputs.json` is wired |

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
    USER["User (On-Call SRE)"]
    UI["Next.js App Router UI (Chat + 5-Stage Trace + Citation Drawer + COE Export)"]
    API["/api/analyze (Engine + Fail-Closed Validator + Evidence Confidence)"]
    SVC["OpsTraceBackendService Adapter"]
    LOCAL["Local Demo Engine (localStorage + Dual Scenarios)"]
    AWS["AWS Amplify Gen 2 (Cognito + DynamoDB/AppSync + S3 + Hosting)"]

    USER --> UI
    UI --> API
    UI --> SVC
    SVC --> LOCAL
    SVC --> AWS
```

### Engineering Rigor Highlights
- **Fail-Closed Citation Validator (`src/lib/engine/validator.ts`)**: Strips any citation with an unknown `documentId`, out-of-bounds line range, or mismatched excerpt text (`rejectedCitations`). If zero valid citations survive, overrides verdict to `insufficient_evidence`.
- **Transparent Evidence Confidence (`src/lib/engine/confidence.ts`)**: Computes score strictly from distinct validated source types (`0–3`), validated citation count (`0–5`), verification checks, and refutation/missing-evidence penalties, with a UI formula breakdown.
- **Hypothesis Refutation & Epistemic Restraint**: `auth-timeout-ambiguous` disproves DB pool and Redis bottlenecks via telemetry thresholds and blocks blind restarts when `vpc-flow-logs` and `idp-jwks-server-logs` are absent.
- **Authentic COE Export (`src/lib/exportPostMortem.ts`)**: Outputs Incident Summary, Root Cause / Insufficient Evidence status, Trace Timeline, Verified Citations, Refuted Hypotheses, and Five Whys + Action Items table.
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

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Ankita Priyadarshini Pallai.


