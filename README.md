# OpsTrace Sentinel

> **Live Demo:** _[Paste your AWS Amplify Hosting URL here after deployment]_

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-09090B?style=flat-square&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![AWS Amplify Gen 2](https://img.shields.io/badge/AWS_Amplify-Gen_2-FF9900?style=flat-square&logo=awsamplify&logoColor=white)

**OpsTrace Sentinel** is an AI Incident & Knowledge Copilot featuring a live 5-stage **Reasoning Trace** (`Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan`) with per-stage latency (`ms`) and confidence scoring. It correlates multi-source grounded citations across raw logs, operational runbooks, and telemetry diffs, and exports structured incident reports via **one-click Markdown post-mortem export**.

---

## Architecture

OpsTrace decouples UI and reasoning pipelines from persistence behind a single `OpsTraceBackendService` interface (`src/lib/backend/interface.ts`), enabling seamless switching between **Local Demo Mode** (zero-config `localhost` execution) and **AWS Amplify Gen 2** (or future **Amplify Gen 3** managed PostgreSQL/Auth adapters).

```mermaid
flowchart LR
    UI["OpsTrace Dashboard (Next.js App Router)"]
    SVC["OpsTraceBackendService (Unified Interface)"]
    LOCAL["LocalMockBackendAdapter (localStorage + Demo Seed)"]
    GEN2["AmplifyGen2BackendAdapter (Cognito + Data + S3)"]
    GEN3["Amplify Gen 3 Adapter (Managed PostgreSQL + Auth)"]
    API["/api/analyze (5-Stage Reasoning Engine)"]
    LLM["Optional OpenAI / Anthropic LLM"]
    DET["Deterministic Log & Runbook Analyzer"]

    UI --> SVC
    SVC --> LOCAL
    SVC --> GEN2
    SVC -.-> GEN3
    UI --> API
    API --> LLM
    API --> DET
```

### Core Data Models (`amplify/data/resource.ts`)
- **`Workspace`**: Multi-environment isolation (`production`, `staging`, `development`) with owner-based Cognito authorization.
- **`Document`**: Metadata for uploaded `.md`, `.txt`, `.json`, and `.log` artifacts linked to S3 storage keys.
- **`IncidentSession`**: Tracks incident severity (`sev1`–`sev3`), triage status (`investigating`, `mitigated`, `resolved`), total latency, and overall confidence.
- **`TraceStep`**: Stores each of the 5 structured reasoning stages, latency (`ms`), confidence score, findings, and serialized `citationsJson`.

---

## Local Setup (Zero-Config Demo Mode)

OpsTrace automatically detects whether `amplify_outputs.json` and LLM API keys (`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`) are present. If neither is configured, it activates **Local Mode** and the **Local Deterministic Analyzer** so the entire workflow runs immediately on `localhost`.

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy environment template if using an external LLM
cp .env.example .env.local

# 3. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Run Live Demo Incident** in the left sidebar to trace a pre-loaded `checkout-api` `502 Bad Gateway` & PgBouncer pool-saturation incident, or drag-and-drop your own `.md`, `.txt`, `.json`, or `.log` files.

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

Once `amplify_outputs.json` is generated in the project root, refresh OpsTrace (`GET /api/health` detects `amplify_outputs.json` automatically) and toggle **AWS Amplify** in the top bar to authenticate via Amazon Cognito.

### 2. Deploy to AWS Amplify Hosting (CI/CD SSR)
1. Push this repository to GitHub, GitLab, or AWS CodeCommit.
2. Open the **AWS Amplify Console** → **Create new app** → **Host web app** and connect your repository.
3. Amplify automatically detects `amplify.yml`, which runs:
   - `npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID` for backend Auth, Data, and S3 provisioning.
   - `npm run build` with `.next/**/*` SSR artifacts for Next.js App Router hosting.
4. (Optional) Add `OPENAI_API_KEY` in **Hosting → Environment variables** to enable live LLM synthesis alongside the deterministic fallback engine.

### Extending to AWS Amplify (Gen 3)
To adopt Amplify Gen 3 managed PostgreSQL & Auth APIs without touching UI components, implement `OpsTraceBackendService` (`src/lib/backend/interface.ts`) in a new adapter and register it inside `src/lib/backend/index.ts`.

---

## Amazon Leadership Principles Alignment

- **Operational Excellence**: Standardizes incident triage into a repeatable 5-stage diagnostic pipeline (`Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan`) with measurable per-stage latency (`ms`) and explicit runbook adherence.
- **Customer Obsession**: Cuts Mean Time to Resolution (MTTR) during customer-facing `502`/latency outages by surfacing exact rollback commands and verified root causes rather than forcing engineers to grep across fragmented logs during high-stress SEV-1 pages.
- **Dive Deep**: Rejects opaque AI black-box answers—every hypothesis and mitigation step is backed by confidence scoring, rule-out verification checks (e.g., isolating PgBouncer saturation from healthy downstream payment gateways), and line-numbered citations in the **Cited Source Excerpts** drawer.
