# OpsTrace Sentinel

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![AWS Amplify Gen 2](https://img.shields.io/badge/AWS_Amplify-Gen_2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)
[![CI](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml)

**OpsTrace Sentinel** is an AI Incident & Knowledge Copilot featuring a live 5-stage **Reasoning Trace** (`Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan`) with per-stage latency (`ms`), confidence rollup, multi-source grounded citations across logs/runbooks/telemetry, and one-click Markdown post-mortem export.

## Deploy / Live Demo

> **Live Demo URL:** `https://main.<app-id>.amplifyapp.com` _(paste your live AWS Amplify Hosting URL here once deployed)_

Deploy in 3 clicks via [AWS Amplify Console](https://console.aws.amazon.com/amplify/home):
1. Open **AWS Amplify Console** → **Deploy an app** → **GitHub** and select `AnkitaPriyadarshini-repos/opstrace-sentinel` (`main`).
2. Keep the auto-detected `amplify.yml` SSR build settings (attach or create an Amplify Service Role if deploying the Gen 2 backend).
3. Click **Save and deploy** — Amplify provisions Auth/Data/S3 (`ampx pipeline-deploy`), builds `.next`, and publishes `https://main.<app-id>.amplifyapp.com`.

---

## Submission Highlights

- **5-Stage Live Reasoning Trace**: Streams `Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan` sequentially with a live elapsed stopwatch (`ms`) and rolling confidence score.
- **Multi-Source Grounded Citations**: Correlates raw service error logs, operational runbooks, and telemetry/deployment diffs (`3+` distinct sources) with clickable citation chips that open the drawer, clear conflicting category filters, highlight the excerpt, and scroll it into view.
- **One-Click Markdown Post-Mortem Export**: Generates and downloads a structured incident report (`opstrace-postmortem-*.md`) containing executive summary, root cause & verification signals, trace timeline, cited evidence, action items, and LP notes.
- **Zero-Setup Local Demo Mode + Swappable AWS Amplify Gen 2 Backend**: Automatically boots in Local Demo Engine when AWS/LLM keys are absent, while isolating Cognito Auth, AppSync/DynamoDB Data, and S3 Storage behind a single `OpsTraceBackendService` interface (`src/lib/backend/interface.ts`).
- **Amazon Leadership Principles Alignment**: Built around **Customer Obsession** (faster SEV-1 MTTR with verified rollback commands), **Dive Deep** (line-level citations & rule-out checks before declaring root cause), and **Operational Excellence** (repeatable, observable 5-stage diagnostic runbooks).

---

## Architecture

```mermaid
flowchart LR
    USER["User (On-Call SRE)"]
    UI["Next.js App Router UI (Chat + 5-Stage Streaming Trace + Citation Drawer)"]
    API["/api/analyze & /api/health (LLM + Deterministic Fallback)"]
    SVC["OpsTraceBackendService Adapter"]
    LOCAL["Local Demo Engine (localStorage + Pre-loaded Checkout 502 Scenario)"]
    AWS["AWS Amplify Gen 2 (Cognito + DynamoDB/AppSync + S3 + Hosting)"]

    USER --> UI
    UI --> API
    UI --> SVC
    SVC --> LOCAL
    SVC --> AWS
```

### Core Data Models (`amplify/data/resource.ts`)
- **`Workspace`**: Multi-environment isolation (`production`, `staging`, `development`) with owner-based Cognito authorization.
- **`Document`**: Metadata for uploaded `.md`, `.txt`, `.json`, and `.log` artifacts linked to S3 storage keys.
- **`IncidentSession`**: Tracks incident severity (`sev1`–`sev3`), triage status (`investigating`, `mitigated`, `resolved`), total latency, and overall confidence.
- **`TraceStep`**: Stores each of the 5 structured reasoning stages, latency (`ms`), confidence score, findings, and serialized `citationsJson`.

---

## Local Setup (Zero-Config Demo Mode)

OpsTrace automatically detects whether `amplify_outputs.json` and LLM API keys (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`) are present. If neither is configured, it activates **Local Demo Engine** so the entire workflow runs immediately on `localhost`.

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy environment template if using an external LLM
cp .env.example .env.local

# 3. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Run Live Demo Incident** in the left sidebar to trace the pre-loaded `checkout-api` `502 Bad Gateway` & PgBouncer pool-saturation incident, or drag-and-drop your own `.md`, `.txt`, `.json`, or `.log` files.

### Verification Scripts
```bash
npm run typecheck   # Strict TypeScript check (noImplicitAny, strictNullChecks)
npm run lint        # ESLint verification
npm run build       # Production Next.js App Router SSR build
```

---

## AWS Amplify Gen 2 Deployment

### 1. Provision Cloud Sandbox (Local Development with AWS)
Ensure your AWS CLI profile is configured, then start an Amplify Gen 2 sandbox to deploy Cognito, AppSync/DynamoDB, and S3:

```bash
npx ampx sandbox
```

Once `amplify_outputs.json` is generated in the project root, refresh OpsTrace (`GET /api/health` detects `amplify_outputs.json` automatically) and toggle **AWS** in the top bar to authenticate via Amazon Cognito.

### 2. Extending to AWS Amplify (Gen 3)
To adopt Amplify Gen 3 managed PostgreSQL & Auth APIs without touching UI components, implement `OpsTraceBackendService` (`src/lib/backend/interface.ts`) in a new adapter and register it inside `src/lib/backend/index.ts`.
