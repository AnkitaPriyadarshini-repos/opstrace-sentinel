# OpsTrace Sentinel

**A deterministic incident triage workspace and verifier on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) with no LLM configured in production.**

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Verify Mode:** [/verify](https://opstrace-sentinel.amplify.app/verify) · **Scorecard:** [/benchmark](https://opstrace-sentinel.amplify.app/benchmark) · **Architecture & Limits:** [/about](https://opstrace-sentinel.amplify.app/about) · **Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **License:** [MIT](LICENSE)

> **Live Scope:** Production runs deterministically (`llmConfigured: false`, `llmProvider: "local-engine"`) on **simulated incidents (`ingestionMode: "SIMULATED"`)** by default, or user-pasted logs. Remove secrets and personal data before pasting or uploading logs.

![OpsTrace Sentinel live story Step 1 screen showing simulated auth 504 alert](docs/assets/live-story-step1-hero.png)

## User & Problem

- **Who it helps:** On-call SREs and platform engineers triaging alerts under incomplete telemetry, and engineers checking an external AI diagnosis against raw logs before acting.
- **Problem:** On-call engineers often have incomplete logs. Restarting a database can be tempting before the evidence supports it. OpsTrace shows what is ruled out, what is missing and what to collect.

## Core Loop

1. **Guided 4-Step Flow (`/`):** Start from the symptom-only `auth-edge-prod` 504 alert (**`Investigate`**) without signing in. Step 2 (**`Here's what the logs say`**) highlights up to 3 lines to check alongside friendly ruled-out checks (`Database pool normal`, `Cache healthy`); Step 3 shows the plain-word verdict card, clickable cited-line chips, one safe read-only next command, follow-up log testing, and collapsed **`How did it decide?`** (5-stage trace, `AnswerTrail`, benchmark/limits links); Step 4 exports the **`Report ready`** summary (`Try another incident`). Use **`Other incidents`** for `Checkout 502` or custom logs.
2. **Workspace (`Other incidents` -> `Open full workspace`):** Paste or drop raw logs (<= `64 KB`), get a citation-checked verdict (`grounded`, `insufficient_evidence`, or `no_failure_signature_found` rendered as *"No known failure signature matched. This is not evidence that the system is healthy."*), collapsed **`Reasoning details`** (`Citations` / `Open Trace` -> `Audit Proof`), and read-only follow-up commands.
3. **Verify Mode (`/verify`):** Click **`Already asked an AI? Check its answer`** (or **`More` -> `Verify an AI answer`** in the top bar) to redact secrets locally, copy a line-tagged `[L#hash]` prompt, and run pasted external AI JSON deterministically **in your browser (`0` network requests, `0` DB/localStorage writes verified by Playwright)**.

## Architecture

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js 16 App Router (Story, Workspace, /verify, /benchmark, /about)"]
    UI --> VERIFY["/verify Browser Gate (Redaction + Hash/Negation/Shared-Term + Allowlist)"]
    UI --> API["/api/analyze + /api/ingest (Fail-Closed Citation & Allowlist Gate)"]
    UI --> DISPATCH["/api/dispatch (Auth + SSRF-Guarded HTTPS Webhook)"]
    UI --> SVC["OpsTraceBackendService"]
    SVC --> LOCAL["LocalMockBackendAdapter (Guest localStorage)"]
    SVC --> GEN3["AWS Amplify Gen 3 (Postgres 16 RLS + Better Auth + PostgREST)"]
    API --> RULES["Deterministic Signature Pack (Active in Prod)"]
    API -. "OPSTRACE_ENABLE_BEDROCK=true (Off in Prod)" .-> BEDROCK["Amazon Bedrock (Killed/Off)"]
```

- **Auth & Isolation:** Four Postgres 16 tables enforce `(select auth.uid()) = owner_id` RLS (`42501` on `anon`); Better Auth uses `HttpOnly`, `Secure`, `SameSite=Lax` cookies, foreign-`Origin` rejection (`403`), and exact backend `connect-src` CSP (see next config).

## Local Setup

Prerequisites: Node.js `22.13+` (Amplify builds run Node `24`), `npm`, and Git.

```bash
git clone https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git
cd opstrace-sentinel
npm install
cp .env.example .env.local   # Default: local demo on, Bedrock off (no AWS keys required)
npm run dev                  # Open http://localhost:3000
```

```bash
npm run typecheck            # TypeScript check
npm run lint                 # ESLint check
npm test                     # 160 Vitest tests across 25 suites
npm run eval                 # 4-scenario Golden Eval Harness
npm run build                # Production Next.js build
npm run test:e2e             # Playwright + axe-core (skips 2 live-backend specs unless env vars set)
```

## Skill Evidence & Running Cost (`ap-southeast-2`)

- **AWS Agent Toolkit / Skill Evidence:** The `aws-amplify` v3 skill was loaded in coding-agent session transcripts from `2026-12-28` onward (`SKILL.md` and `references/*.md`), alongside CLI verification in [`docs/evidence/aws-agent-toolkit-amplify-skill-proof.md`](docs/evidence/aws-agent-toolkit-amplify-skill-proof.md) and [`docs/amplify-gen3-provisioning-log.md`](docs/amplify-gen3-provisioning-log.md); no AWS Agent Toolkit MCP server execution log exists.
- **Cost (`2026-12-01` – `2026-12-31`):** **`$0.00` at demo traffic** on AWS Cost Explorer under the **AWS Amplify Gen 3 Basic free tier** (`100` BCU-hours, `1 GB` Postgres storage, `5` vCPU-hours / `400` GB-hours hosting monthly allowances). Sampled `2026-12-30T23:15+05:30`, `production` Postgres used `9.38 MiB` (`9,831,667` bytes) and `2.79` BCU-hours; AWS Budget `opstrace-sentinel-monthly-5usd` is at `$0.00` / `$5.00`. Costs rise above Basic ceilings or if paid Bedrock inference is enabled.

## Benchmark Summary & Honest Limits

Full benchmark tables, case IDs, commit hashes, test file names, methodology, and raw outputs live in [`docs/benchmark.md`](docs/benchmark.md) and [`/benchmark`](https://opstrace-sentinel.amplify.app/benchmark).

- **Conservative / Low Recall Offline:** With no LLM in production, unfamiliar-log recall is **`1/5` (`20%`)** on the 8-case inspected snapshot, **`2/10`** (`0/7` unseen, `2/3` format variants) on the untuned 15-case baseline, and **`0/4`** (`2/8` exact match, **`1/6` false reassurance** on `hv2-02`) on frozen Held-Out v2, with **`0` wrong confident answers** (`44/44` and `42/42` verified citations). Both the **15-case set** and **held-out v2** were **AI-drafted**, with the **15-case author review still pending**.
- **Gated Gemini Result (Historical Dev Experiment, `n=9`):** In [`docs/benchmark-results.md`](docs/benchmark-results.md) (Gemini integration later removed), **Google Gemini (`gemini-3.5-flash-lite`) + Gate** had **`1/9` wrong confident answers** (`unseen-08-grpc-deadline-healthy-es` returned `grounded`; `6/6` diagnoses, `2/3` refusals), vs. un-gated (`0/9` wrong confident) and Rules Only (`1/6` diagnoses, `3/3` refusals, `0/9` wrong confident). Too few cases for any rate estimate; real-chat gate evaluation ([`docs/evidence/real-model-kit.md`](docs/evidence/real-model-kit.md)) is `pending`.
- **Two DNS follow-up sets, both measured before later changes.** Set 1: first run 4/5 with one safe false refusal. It was later used while iterating on the rules, so it is now a tuned dev set, not held out. Set 2 (`dnsRecoveryUnseen.test.ts`): 4/4. n=4 is too small to estimate a failure rate; the rule-of-three upper bound is 3/4 (75%).
- **Automated Verification Coverage:** **`160 Vitest tests across 25 suites`**, `10/10` unmatched-log refusals, `500/500` fuzzed payloads + `fast-check`, and Playwright + `axe-core` checks. See [`docs/pilot-protocol.md`](docs/pilot-protocol.md) (`n = 3–5`, convenience sample, not a study).
- **Amazon Bedrock Status:** `amazon.nova-micro-v1:0` sits behind `OPSTRACE_ENABLE_BEDROCK=true`, OFF in production (`NOT_AUTHORIZED`, AWS Support case open; [`infra/bedrock-invocation-alarm.json`](infra/bedrock-invocation-alarm.json) un-deployed template).
- **Core Limits:** Valid citations (`line_id` + `snippetHash` + shared terms) do not prove causal truth (`survived != correct`; models can copy `[L#hash]` tags without reading logs). Unrelated database activity in the same log can still produce a 'likely cause' result, so verify before acting. Signed-in Postgres sessions retain excerpts until **Delete session** / **Delete workspace** (`guest` uses `window.localStorage` + HTTPS `POST /api/analyze`; `/verify` makes `0` network calls and stores nothing). `AmplifyGen3Execution` uses `PowerUserAccess` pending least-privilege scoping, and nonce-based CSP is a planned hardening step.
