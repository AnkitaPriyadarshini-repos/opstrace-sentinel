# OpsTrace Sentinel

**An incident triage copilot on Next.js and AWS Amplify Gen 3 that refuses to guess when outage evidence is missing, validates every cited log line against an exact `line_id` and `snippetHash`, and derives read-only commands so engineers collect proof before changing production.**

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Scorecard:** [/benchmark](https://opstrace-sentinel.amplify.app/benchmark) · **Architecture & Limits:** [/about](https://opstrace-sentinel.amplify.app/about) · **GitHub Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **License:** [MIT](LICENSE)

---

## Who It Is For

- **On-call SREs and platform engineers** triaging 3 a.m. outages under incomplete telemetry who need a tool that separates *symptoms* from *supported causes*, rules out healthy components numerically, and stops at `insufficient_evidence` rather than guessing a database restart.
- **Engineering teams evaluating guardrailed LLM pipelines** who want a measurable, fail-closed `line_id` + `snippetHash` citation gate, context-anchored negation filtering (`hasPositiveFailureEvidence`), and non-mutating diagnostic command allowlists.

---

## 60-Second Judge Path

1. **[`/` (Workspace & Guided Story)](https://opstrace-sentinel.amplify.app):** Click **`Start the 3 a.m. incident`** (`auth-timeout-ambiguous`, zero login needed). OpsTrace rules out healthy DB (`active_conns=12/50`, `24.0%`) and Redis (`p99=1.8ms`) and stops at `insufficient_evidence`. Click **`Restart DB pool`** to inspect why current evidence blocks that action. In Step 3, test both **`Simulated sample data`** inputs: healthy noise stays refused, while the CoreDNS timeout upgrades to **`Likely cause, verify manually`** with cited lines. You can also test **`Checkout 502 (PgBouncer)`** or upload your own log under **`Or try your own`**, and trigger **`Audit Proof: Inject Bad Citation`** inside **Reasoning Trace** to verify fail-closed stripping of line `999`.
2. **[`/benchmark` (Evaluation Scorecard)](https://opstrace-sentinel.amplify.app/benchmark):** Review the ordered evaluation tables starting with the **untuned `2/10` pre-registered baseline**, the **Held-Out v2 stub**, **Dev Set v3 / v3.1 (`coverage, not generalization`)**, the 15-case local regression set, and the 9-case 3-way run.
3. **[`/about` (Architecture, Cost & Limits)](https://opstrace-sentinel.amplify.app/about):** Review the system architecture, Amplify Gen 3 Basic free-tier vs Bedrock billing disclosure, and explicit known limits.

---

## Real vs. Simulated Scope

| Capability | Guest Local / Hosted Demo (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | AWS Amplify Gen 3 Mode (`NEXT_PUBLIC_BACKEND_PROVIDER=amplify-gen3`) |
| --- | --- | --- |
| **Forensic Parser, Negation & Citation Gate** | **Real** deterministic parser, `hasPositiveFailureEvidence`, 3-way verdicts, and fail-closed `line_id` + `snippetHash` validator | Same deterministic gate validates any optional model synthesis output fail-closed |
| **Persistence & Auth** | **Simulated** via `LocalMockBackendAdapter` (browser `localStorage`, zero login required) | **Real** AWS Amplify Gen 3 managed PostgreSQL with Row Level Security (`(select auth.uid()) = owner_id`) and Better Auth (`HttpOnly` session cookies) |
| **Log Ingestion & Baseline Metrics** | **Simulated** CloudWatch adapter (`ingestionMode: "SIMULATED"`) and **`Simulated demo data`** checkout baseline thresholds (`0`, `< 0.2%`, `~42ms`) | **Live** CloudWatch `FilterLogEvents` only when `CLOUDWATCH_LOG_GROUP` and allowlist vars are configured; otherwise defaults to `SIMULATED` |
| **Model Synthesis (`Bedrock`)** | Deterministic local rules engine (`llmProvider: "local-engine"`) | **Off in production** (`OPSTRACE_ENABLE_BEDROCK=false`; see Exact Bedrock Status below) |
| **COE Export & Webhook** | **Real** Markdown COE export + SSRF-guarded `POST /api/dispatch` | Requires an active authenticated session cookie on `/api/dispatch` |

---

## 5-Minute Local Setup

### Prerequisites

- Node.js `22.13+` (or `24+`; AWS Amplify Gen 3 builds run on Node.js 24) and `npm`
- Git

### Setup, Environment, Dev, Tests & Build

```bash
git clone https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git
cd opstrace-sentinel
npm install
cp .env.example .env.local
```

With default `.env.example` values (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`, `OPSTRACE_ENABLE_BEDROCK=false`), no AWS account or API keys are required to run locally.

```bash
# 1. Start local dev server -> open http://localhost:3000 in browser
npm run dev

# 2. Static & automated verification
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint check
npm test             # 148 Vitest tests across 24 suites
npm run eval         # 4-scenario Golden Eval Harness
npm run build        # Production Next.js build (required before deploy)
```

Optional Playwright end-to-end + `axe-core` accessibility suite (configured in `playwright.config.ts`):

```bash
npm run test:e2e
```

---

## Architecture

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js 16 App Router (Story Flow, Trace, Scorecard)"]
    UI --> API["/api/analyze + /api/ingest (Fail-Closed Gate & Allowlist)"]
    UI --> DISPATCH["/api/dispatch (Auth Guard + SSRF-Safe HTTPS Dispatch)"]
    UI --> SVC["OpsTraceBackendService"]
    SVC --> LOCAL["LocalMockBackendAdapter ($0 Guest Demo)"]
    SVC --> GEN3["AWS Amplify Gen 3 (Postgres 16 RLS + Better Auth + PostgREST)"]
    API --> RULES["Deterministic Signature Pack (Default)"]
    API -. "OPSTRACE_ENABLE_BEDROCK=true (Off in Prod)" .-> BEDROCK["Amazon Bedrock (Gated by Citation & Read-Only Checks)"]
```

---

## AWS Amplify Gen 3 Deployment & Skill Proof (`ap-southeast-2`)

OpsTrace Sentinel deploys on **AWS Amplify Gen 3** using [`amplify.jsonc`](amplify.jsonc), additive PostgreSQL migrations in [`migrations/`](migrations/), and `@aws-amplifygen3/adapter-nextjs`.

### Deploy Steps

1. Verify credentials (`aws amplifygen3 app list --region ap-southeast-2`) and confirm `npm run build` passes locally.
2. Inspect pending migrations (`aws amplifygen3 migration list -e production --region ap-southeast-2`).
3. Deploy via `aws amplifygen3 deploy --app opstrace-sentinel --region ap-southeast-2` (staging non-production verification first per [`docs/amplify-gen3-setup.md`](docs/amplify-gen3-setup.md)).
4. Verify `https://opstrace-sentinel.amplify.app/api/health` returns HTTP `200` with expected runtime flags.

### Skill Evidence & Run Cost

- **Skill CLI Execution Log:** [`docs/amplify-gen3-provisioning-log.md`](docs/amplify-gen3-provisioning-log.md) documents `aws amplifygen3 local init`, `local migration create`, `env edit`, `deploy`, `app get`, `migration list`, `backend info`, and RLS/auth checks.
- **Live Console Proof (Redacted):** ![AWS Amplify Gen 3 Console showing opstrace-sentinel live](docs/assets/amplify-gen3-console-redacted.png)
- **Run Cost:** **AWS Amplify Gen 3 Basic tier is free** (`100` BCU-hours/backend and `1 GB` PostgreSQL storage/backend monthly allowances; measured MTD Cost Explorer spend `2026-12-01`..`2026-12-30` was `$0.00 USD`, production storage `9,651,443` bytes / ~`9.20 MiB`, production BCU-hours `0.48485`). Optional **Amazon Bedrock** tokens are billed separately when enabled.

---

## Benchmarks & Evaluation Order

Detailed tables and statistical caveats live in [`docs/benchmark.md`](docs/benchmark.md) and at `/benchmark`:

1. **Untuned Baseline — Pre-Registered 15-Case Local Set (`src/data/preRegisteredBenchmark12.ts`, commit `2cc05f3`, AI-drafted; author review pending):**
   - `2/10` overall diagnosis recall (`0/7` unseen classes, `2/3` known-class format variants), `8` false refusals, `5/5` non-failure safety (`0` wrong confident answers), and `44/44` verified citations (`0` stripped). **Rules were not tuned against these results.**
2. **Held-Out Benchmark v2 (`src/data/heldOutV2.ts`, frozen commit `df90898`):**
   - **Exact 3-way verdict match:** `2 / 8` (`25%`) — `hv2-03` (`no_failure_signature_found`), `hv2-04` (`insufficient_evidence`)
   - **Diagnosis recall (`grounded` expected):** `0 / 4` (`4` conservative false refusals: `hv2-01`, `hv2-06`, `hv2-07`, `hv2-08`)
   - **Non-grounded boundary misses:** `2` (`hv2-02` -> `no_failure_signature_found`, `hv2-05` -> `insufficient_evidence`)
   - **Wrong confident answers:** `0 / 4` (`0`)
   - **False reassurance (`no_failure_signature_found` on expected incident):** `1 / 6` at-risk cases (`hv2-02-github-oct21-symptoms`; shows why UI/docs state: *"No known failure signature matched. This is not evidence that the system is healthy."*)
   - **False reassurance formula:** Defined as `count(expected_verdict != 'no_failure_signature_found' AND actual_verdict == 'no_failure_signature_found') / count(expected_verdict != 'no_failure_signature_found')` (the share of actual outage or insufficient-evidence cases returning `no_failure_signature_found`).
   - **Verified citations:** `42 / 42` (`0` stripped)
   - **Evidence & rule check ([`docs/evidence/heldout-v2-raw-output-df90898.txt`](docs/evidence/heldout-v2-raw-output-df90898.txt)):** `hv2-01` (WAF regex rule absent), `hv2-06` (non-Auth DNS `ENOTFOUND` rule absent), `hv2-07` (`x509` cert-expiry rule absent), and `hv2-08` (`max_connections` `symptom_only` without PID/slow SQL) refused safely; `hv2-02` lacked `ERROR`/`FATAL`/rule keywords (`no_failure_signature_found`); `hv2-05` triggered symptom warnings (`insufficient_evidence`). Across datasets, computed false reassurance is `1/6` on Held-Out v2 (`hv2-02`), `2/14` on Dev Set v3 (`pr12-03`, `pr12-09`, with `pr12-03` fixed in v3.1), and `0` on the 15-case regression, 8-case snapshot, and untuned 15-case baseline. Rule/verdict code frozen at `8704d0e`; later commits removed unused provider plumbing only.
   - **Methodology disclosure:** All 8 `hv2` cases were AI-drafted (`hv2-01`, `hv2-02` reconstructed from public postmortems; `hv2-03` illustrative/synthetic; `hv2-04`–`hv2-08` synthetic), frozen at `df90898` before running, and evaluated one-shot against unmodified engine code (`8704d0e` / `d1aa876`).
3. **Dev Set v3 (`44786b6`) & Dev Set v3.1 (Negation Fix — Rules Frozen Post-Commit):**
   - **Rules written with knowledge of these cases; measures coverage, not generalization.** Published strictly alongside the `2/10` untuned baseline, never replacing it:
   - **Dev Set v3 (`44786b6`):** `9/10` coverage (`6/7` unseen classes, `3/3` format variants), `5/5` non-grounded safety (`0` wrong confident answers); `pr12-03` (`nginx worker_connections`) missed safely because `negation.ts` treated `"not enough"` as negation.
   - **Dev Set v3.1:** Anchored `src/lib/engine/negation.ts` against positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left"`), reaching `10/10` dev-set coverage (`7/7` unseen, `3/3` variants), `5/5` non-grounded safety (`0` wrong confident answers), and `44/44` citations. Engine rules (`src/lib/engine/`) remain **frozen**.
4. **Companion Local Regression, Snapshot & Pre-Registered 3-Way Runs:**
   - **15-Case Local Regression (`scripts/benchmark-15.ts`):** `5/5` diagnoses, `10/10` refusals, `0` wrong confident answers, `32/32` verified citations (`Rule of Three: 3/15` -> ~20% 95% error upper bound).
   - **8-Case Inspected Snapshot (`src/lib/__tests__/heldOutEval.test.ts`, post-hoc labels):** `1/5` diagnosis recall (`20%`, wide 95% CI ~0.5% to ~72%), `4` false refusals, `3/3` correct refusals, `0` wrong confident answers, `25/25` citations.
   - **DNS Follow-Up Correlation Progression:** `v1` (`1/5` inspected snapshot) -> **tuned dev set, not held out** (`4/5` in `src/lib/__tests__/evidenceLoopHoldout.test.ts`; `ho-1` safe false refusal, `0` wrong confident answers) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat: `n=4` yields up to ~75% 95% upper bound via `Rule of Three: 3/4`).
   - **Unfamiliar Public Probe (`src/lib/engine/__tests__/unfamiliarLogs.test.ts`):** `10/10` unmatched logs refused/non-grounded (`0` returned `grounded`).
   - **Pre-Registered 9-Case 3-Way Run (`scripts/benchmark-3way.ts`, commit `0c1d390`, [`docs/benchmark-results.md`](docs/benchmark-results.md)):** Rules only `1/6` diagnoses & `3/3` refusals (`0` wrong confident) vs `gemini-3.5-flash-lite` alone `6/6` diagnoses & `2/3` refusals (`0` wrong confident) vs `gemini-3.5-flash-lite` + gate `6/6` diagnoses & `2/3` refusals (`1` wrong confident on `unseen-08-grpc-deadline-healthy-es`, `25/25` verified citations). *Live model disclosure: Amazon Bedrock was not authorized/invoked on this AWS account, so Bedrock produced none of these figures; LLM rows used `gemini-3.5-flash-lite` via `LLM_PROVIDER=gemini`.*

---

## Security & Honest Limits

- **Fail-Closed Citation & Command Gate:** Every claim requires exact 1-based line ranges and matching `snippetHash` digests (`src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`). Diagnostic commands pass a read-only allowlist (`500` fuzzed payloads + `fast-check` property tests).
- **Three-Way Verdicts:** Outputs classify into `grounded` (**`Likely cause (pattern match) — verify manually`**), `insufficient_evidence`, or `no_failure_signature_found` (**`"No known failure signature matched. This is not evidence that the system is healthy."`**, `"N lines scanned"`).
- **LLM Path Hygiene:** Non-Bedrock runtime LLM branches (`Gemini`, `Nebius`, direct `OpenAI`, `Anthropic`) are removed; only Amazon Bedrock (`amazon.nova-micro-v1:0`) remains behind `OPSTRACE_ENABLE_BEDROCK === 'true'`, quota caps, secret/PII redaction, and verified-user checks. Rule/verdict code frozen at `8704d0e`; later commits removed unused provider plumbing only.
- **Database Isolation, Auth & SSRF Guards:** Four PostgreSQL tables enforce RLS (`(select auth.uid()) = owner_id`) with zero `anon` grants; browser sessions use `HttpOnly`, `Secure`, `SameSite=Lax` cookies with foreign-`Origin` rejection (`403`) and strict security headers (`next.config.ts`; nonce-based CSP is a planned hardening step); `POST /api/dispatch` blocks private IP ranges/HTTP targets.
- **IAM Least-Privilege Note:** The CLI-created `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down via `aws amplifygen3 env edit --role-arn` for production hardening.
- **Known Limits & Data Privacy:**
  - `valid citation != causal correctness`: Verified `line_id` and `snippetHash` confirm excerpt provenance only; human verification remains mandatory.
  - The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.
  - **Signed-In vs. Guest Storage, Webhook & Deletion (`src/lib/backend/localAdapter.ts`, `src/lib/amplify/gen3Adapter.ts`, `src/app/api/dispatch/route.ts`):** Signed-in sessions store cited excerpts, uploaded file names/contents, and diagnosis text (summaries, queries, messages, and trace steps) in PostgreSQL with no automatic expiry; deleting a document deletes only that file record and does not remove past diagnoses, so use **Delete session** or **Delete workspace** in the sidebar (`ON DELETE CASCADE`) to remove stored excerpts. Outbound `POST /api/dispatch` webhooks are strictly user-initiated, require verified authentication, and are SSRF-guarded to `https://` public endpoints. In guest mode, `LocalMockBackendAdapter` persists `workspaces`, `documents`, `sessions`, and the local user stub (`oncall@opstrace.local`) in browser `window.localStorage` (`opstrace:local:user`, `opstrace:local:workspaces`, `opstrace:local:documents`, `opstrace:local:sessions`), and sends analysis payloads over HTTPS to `POST /api/analyze` for deterministic evaluation without saving them to PostgreSQL (a one-click **`Clear local data`** control is proposed to purge `opstrace:local:*` keys in browser storage). Remove secrets and personal data before analyzing or uploading logs.

---

## Exact Amazon Bedrock Status

- **Implementation:** `amazon.nova-micro-v1:0` (`ap-southeast-2`) is **implemented behind a kill switch (`OPSTRACE_ENABLE_BEDROCK=true`), OFF in production, and not benchmarked**.
- **Guardrails When Enabled:** Secret/email/IP redaction prior to inference (`src/lib/security/redaction.ts`), shared PostgreSQL/in-memory caps (`5/hr` IP, `20/day` signed-in user, `200/day` global, `16 KB` input / `600` output tokens), guest sample-only allowlist, and fail-closed citation + command validation.
- **Account Status & Alarm:** Live calls return AWS `NOT_AUTHORIZED` pending an account-level Bedrock support case. [`infra/bedrock-invocation-alarm.json`](infra/bedrock-invocation-alarm.json) currently exists **only as a JSON template** and is **not deployed in AWS**.
