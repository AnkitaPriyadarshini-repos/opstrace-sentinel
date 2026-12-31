# OpsTrace Sentinel

**A rule-based incident triage workspace on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) that runs with no LLM configured in production, evaluates simulated incidents by default, stops at `insufficient_evidence` when logs lack causal proof, validates every cited log line against an exact `line_id` and `snippetHash`, and derives read-only commands before engineers touch production.**

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Verify Mode:** [/verify](https://opstrace-sentinel.amplify.app/verify) · **Scorecard:** [/benchmark](https://opstrace-sentinel.amplify.app/benchmark) · **Architecture & Limits:** [/about](https://opstrace-sentinel.amplify.app/about) · **GitHub Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **License:** [MIT](LICENSE)

> **Live Mode Disclosure:** Production (`https://opstrace-sentinel.amplify.app`) runs deterministically with **no LLM configured (`llmConfigured: false`, `llmProvider: "local-engine"`)** and **simulated built-in incidents/metrics (`ingestionMode: "SIMULATED"`)**. Because the deterministic engine is intentionally precision-first, unfamiliar-log diagnosis recall on the 8-case inspected snapshot is **`1/5` (`20%`)** (and **`2/10`** on the untuned pre-registered baseline; **`0/4`** on frozen Held-Out v2) with **`0` wrong confident answers**.

![OpsTrace Sentinel live story landing screen showing simulated 3 a.m. auth 504 alert](docs/assets/live-story-step1-hero.png)

---

## Who It Is For

- **On-call SREs and platform engineers** triaging 3 a.m. outages under incomplete telemetry who need a tool that separates *symptoms* from *supported causes*, rules out healthy components numerically, and stops at `insufficient_evidence` rather than guessing a database restart.
- **Engineering teams evaluating guardrailed LLM pipelines** who want a measurable, fail-closed `line_id` + `snippetHash` citation gate, context-anchored negation filtering (`hasPositiveFailureEvidence`), and non-mutating diagnostic command allowlists.

---

## 60-Second Judge Path

1. **[`/` (Guided 5-Step Story)](https://opstrace-sentinel.amplify.app):** Click **`Start the 3 a.m. incident`** (`auth-timeout-ambiguous`, labeled **`Simulated incident`**, zero login needed). In Step 2 (`Investigate`), OpsTrace rules out healthy Postgres (`active_conns=12/50`, `24.0%`) and Redis (`p99=1.8ms`) and stops at **`Refused — Missing Evidence`**. Click **`Restart DB pool`** to inspect **`Not supported by cited evidence — restart avoided`**. In Step 3 (`Add evidence`), test both **`Simulated sample data`** buttons: **`Load healthy/noisy sample`** stays refused, while **`Load DNS timeout sample`** + **`Run engine on combined logs`** upgrades Step 4 (`Verdict`) to **`Likely cause, verify manually`** with a numbered **`How this answer was reached`** answer trail.
2. **[`/` (Workspace View via `Skip story`)](https://opstrace-sentinel.amplify.app):** Click **`Skip story`** to enter the workspace directly (`What incident are we investigating?`): collapsible sidebar (**`New investigation`** on top, then **History**, **Workspaces**, **Files**; slide-over drawer on mobile), one large paste/file drop input, two chips below (**`Example: Auth 504 refusal`**, **`Example: Checkout 502`**), and a centered result layout (**Answer** -> **Next step** -> **`How this answer was reached`**, with **`Citations (N)`** and **`Reasoning details`** collapsed by default). Open **`Reasoning details`** -> **`Open Trace`** -> **`Audit Proof: Inject Bad Citation`** to watch synthetic line `999` stripped fail-closed.
3. **[`/verify` (Verify Mode — Deterministic Verifier)](https://opstrace-sentinel.amplify.app/verify):** Click **`Already asked an AI? Check its answer against your logs`** under Step 1's primary button. Load or paste a log (`<= 64 KB`), review best-effort client-side redaction (`emails`, `IPs`, token patterns) and `[L#hash]` tags, paste any external AI JSON output (`<= 16 KB`), and verify line existence, unaltered hash/excerpt, negation, positive failure evidence, shared claim/citation terms, and read-only command safety **in your browser (`0` network requests, `0` database/localStorage writes verified by Playwright)**.
4. **[`/benchmark` (Evaluation Scorecard)](https://opstrace-sentinel.amplify.app/benchmark):** Review the ordered evaluation tables starting with the **untuned `2/10` pre-registered baseline**, **Held-Out v2 (`2/8` exact match, `0/4` recall, `1/6` false reassurance)**, **Dev Set v3 / v3.1 (`coverage, not generalization`)**, the 15-case local regression set, the 9-case 3-way run, and **Gate on real chat-model outputs (human-run; not an API benchmark)** (`pending` until outputs are supplied; `survived != correct`).
5. **[`/about` (Architecture, Cost & Limits)](https://opstrace-sentinel.amplify.app/about):** Review the system architecture, Verify Mode zero-network disclosure, Amplify Gen 3 Basic free-tier billing summary, and explicit known limits.

| Empty Workspace (`Skip story`) | Centered Result & Collapsed Details |
| --- | --- |
| ![Live empty workspace showing New investigation sidebar, paste/file input, and two example chips](docs/assets/live-workspace-empty.png) | ![Live Checkout 502 result showing Answer first, Next step, and clean sidebar hierarchy](docs/assets/live-workspace-result.png) |

---

## Real vs. Simulated Scope

| Capability | Guest Local / Hosted Demo (`NEXT_PUBLIC_ALLOW_DEMO_MODE=true`) | AWS Amplify Gen 3 Mode (`NEXT_PUBLIC_BACKEND_PROVIDER=auto` / `amplify-gen3`) |
| --- | --- | --- |
| **Forensic Parser, Negation & Citation Gate** | **Real** deterministic parser, `hasPositiveFailureEvidence`, 3-way verdicts, and fail-closed `line_id` + `snippetHash` validator | Same deterministic gate validates any optional model synthesis output fail-closed |
| **Persistence & Auth** | **Simulated** via `LocalMockBackendAdapter` (browser `localStorage`, zero login required) | **Real** AWS Amplify Gen 3 managed PostgreSQL 16 with Row Level Security (`(select auth.uid()) = owner_id`) and Better Auth (`HttpOnly` session cookies, verified email required) |
| **Log Ingestion & Baseline Metrics** | **Simulated** CloudWatch adapter (`ingestionMode: "SIMULATED"`), **`Simulated incident`** story logs, and **`Simulated demo data`** checkout baseline thresholds (`0`, `< 0.2%`, `~42ms`) | **Live** CloudWatch `FilterLogEvents` only when `CLOUDWATCH_LOG_GROUP` and `ALLOWED_CLOUDWATCH_LOG_GROUPS` are set; otherwise defaults to `SIMULATED` |
| **Model Synthesis (`Bedrock`)** | Off — deterministic local rules engine (`llmConfigured: false`, `llmProvider: "local-engine"`) | **Off in production** (`OPSTRACE_ENABLE_BEDROCK=false`; see Exact Amazon Bedrock Status below) |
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
npm test             # 160 Vitest tests across 25 suites (148 in 24 src/ suites + 12 in tests/verifyAnswer.test.ts)
npm run eval         # 4-scenario Golden Eval Harness (3 Vitest tests)
npm run build        # Production Next.js build (required before deploy)
```

End-to-end Playwright + `axe-core` suite (configured in [`playwright.config.ts`](playwright.config.ts); runs 4 local/mocked specs cleanly out of the box and skips 2 live-backend specs unless temporary test user env vars are set):

```bash
npm run test:e2e
```

---

## Architecture

```mermaid
flowchart LR
    USER["On-Call SRE"] --> UI["Next.js 16 App Router (Guided Story, Workspace, AnswerTrail, Scorecard)"]
    UI --> API["/api/analyze + /api/ingest (Fail-Closed Gate & Allowlist)"]
    UI --> DISPATCH["/api/dispatch (Auth Guard + SSRF-Safe HTTPS Dispatch)"]
    UI --> SVC["OpsTraceBackendService"]
    SVC --> LOCAL["LocalMockBackendAdapter ($0 Guest Demo)"]
    SVC --> GEN3["AWS Amplify Gen 3 (Postgres 16 RLS + Better Auth + PostgREST)"]
    API --> RULES["Deterministic Signature Pack (Default in Prod)"]
    API -. "OPSTRACE_ENABLE_BEDROCK=true (Off in Prod)" .-> BEDROCK["Amazon Bedrock (Gated by Citation & Read-Only Checks)"]
```

---

## AWS Amplify Gen 3 Deployment, Skill Evidence & Cost (`ap-southeast-2`)

OpsTrace Sentinel deploys on **AWS Amplify Gen 3** using [`amplify.jsonc`](amplify.jsonc), five additive PostgreSQL migrations in [`migrations/`](migrations/), and `@aws-amplifygen3/adapter-nextjs`.

### Deploy Steps

1. Verify credentials (`aws amplifygen3 app list --region ap-southeast-2`) and confirm `npm run build` passes locally.
2. Inspect pending migrations (`aws amplifygen3 migration list -e production --region ap-southeast-2`).
3. Deploy via `aws amplifygen3 deploy --app opstrace-sentinel --region ap-southeast-2` (verifying `preview` before `production` per [`docs/amplify-gen3-setup.md`](docs/amplify-gen3-setup.md)).
4. Verify `https://opstrace-sentinel.amplify.app/api/health` returns HTTP `200` with `backendProvider: "amplify-gen3"` and `backendStatus: "ready"`.

### Evidence & Verified Cost

- **AWS Agent Toolkit & `aws-amplify` v3 Skill Provenance:** The `aws-amplify` skill (`v3`) was loaded in coding-agent session transcripts from `2026-12-28` onward (`SKILL.md` and `references/*.md`), alongside manual CLI verification captured in [`docs/evidence/aws-agent-toolkit-amplify-skill-proof.md`](docs/evidence/aws-agent-toolkit-amplify-skill-proof.md) and [`docs/amplify-gen3-provisioning-log.md`](docs/amplify-gen3-provisioning-log.md) (no active AWS Agent Toolkit MCP server execution log exists).
- **Live Console Proof (Redacted):** ![AWS Amplify Gen 3 Console showing opstrace-sentinel live](docs/assets/amplify-gen3-console-redacted.png)
- **Measured Run Cost (`2026-12-01` – `2026-12-31`):**
  - **AWS Cost Explorer (`aws ce get-cost-and-usage`):** **`$0.00 at demo traffic (Cost Explorer estimate)`** under the **AWS Amplify Gen 3 Basic free tier** (`100` BCU-hours/backend, `1 GB` PostgreSQL storage/backend, and `5` vCPU-hours / `400` GB-hours hosting monthly allowances).
  - **AWS Budgets (`opstrace-sentinel-monthly-5usd`):** `$0.00` actual spend against a `$5.00 USD` limit (`$1` / `$3` actual and `$5` forecast alerts configured).
  - **Production Postgres Usage (`aws amplifygen3 branch get --name production -e production`, sampled `2026-12-30T23:15+05:30`):** **`9,831,667` bytes (~`9.38 MiB`)** of `1 GB`, **`2.79` BCU-hours (`2.7880`)** of `100` BCU-hours, `2` active connections. Costs would rise above Basic free-tier ceilings (`100` BCU-hours, `1 GB` DB storage, or hosting compute limits) or when enabling billed optional **Amazon Bedrock** inference tokens.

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
   - **Evidence & rule check ([`docs/evidence/heldout-v2-raw-output-df90898.txt`](docs/evidence/heldout-v2-raw-output-df90898.txt)):** `hv2-01` (WAF regex rule absent), `hv2-06` (non-Auth DNS `ENOTFOUND` rule absent), `hv2-07` (`x509` cert-expiry rule absent), and `hv2-08` (`max_connections` `symptom_only` without PID/slow SQL) refused safely; `hv2-02` lacked `ERROR`/`FATAL`/rule keywords (`no_failure_signature_found`); `hv2-05` triggered symptom warnings (`insufficient_evidence`). Across datasets, computed false reassurance is `1/6` on Held-Out v2 (`hv2-02`), `2/14` on Dev Set v3 (`pr12-03`, `pr12-09`, with `pr12-03` fixed in v3.1), and `0` on the 15-case regression, 8-case snapshot, and untuned 15-case baseline. Rule/verdict code frozen at `8704d0e`; later commits removed unused provider plumbing and restyled the workspace UI/e2e locators only.
   - **Methodology disclosure:** All 8 `hv2` cases were AI-drafted (`hv2-01`, `hv2-02` reconstructed from public postmortems; `hv2-03` illustrative/synthetic; `hv2-04`–`hv2-08` synthetic), frozen at `df90898` before running, and evaluated one-shot against unmodified engine code (`8704d0e` / `d1aa876`).
3. **Dev Set v3 (`44786b6`) & Dev Set v3.1 (Negation Fix — Rules Frozen Post-Commit):**
   - **Rules written with knowledge of these cases; measures coverage, not generalization.** Published strictly alongside the `2/10` untuned baseline, never replacing it:
   - **Dev Set v3 (`44786b6`):** `9/10` coverage (`6/7` unseen classes, `3/3` format variants), `5/5` non-grounded safety (`0` wrong confident answers); `pr12-03` (`nginx worker_connections`) missed safely because `negation.ts` treated `"not enough"` as negation.
   - **Dev Set v3.1:** Anchored `src/lib/engine/negation.ts` against positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left"`), reaching `10/10` dev-set coverage (`7/7` unseen, `3/3` variants), `5/5` non-grounded safety (`0` wrong confident answers), and `44/44` citations. Engine rules (`src/lib/engine/`) remain **frozen**.
4. **Companion Local Regression, Snapshot & Pre-Registered 3-Way Runs:**
   - **15-Case Local Regression (`scripts/benchmark-15.ts`):** `5/5` diagnoses, `10/10` refusals, `0` wrong confident answers, `32/32` verified citations (`Rule of Three: 3/15` -> ~20% 95% error upper bound).
   - **8-Case Inspected Snapshot (`src/lib/__tests__/heldOutEval.test.ts`, post-hoc labels):** **`1/5` diagnosis recall (`20%`**, wide 95% CI ~0.5% to ~72%), `4` false refusals, `3/3` correct refusals, `0` wrong confident answers, `25/25` citations.
   - **DNS Follow-Up Correlation Progression:** `v1` (`1/5` inspected snapshot) -> **tuned dev set, not held out** (`4/5` in `src/lib/__tests__/evidenceLoopHoldout.test.ts`; `ho-1` safe false refusal, `0` wrong confident answers) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat: `n=4` yields up to ~75% 95% upper bound via `Rule of Three: 3/4`).
   - **Unfamiliar Public Probe (`src/lib/engine/__tests__/unfamiliarLogs.test.ts`):** `10/10` unmatched logs refused/non-grounded (`0` returned `grounded`).
   - **Historical Development Experiment on 9 Synthetic Cases (`scripts/benchmark-3way.ts`, commit `0c1d390`, [`docs/benchmark-results.md`](docs/benchmark-results.md), not a product feature):** Per-arm results from `docs/benchmark-results.md`: **(a) Rules Only (Deterministic Local Engine):** `1/6` diagnoses, `3/3` refusals, `0/9` wrong confident answers (`0` failures in `9` cases only rules out a failure rate above about `33%` by the rule of three; `5` false refusals, `4/9` cause match, `9/9` required lines, `38 ok / 0 unverified` citations); **(b) Google Gemini (gemini-3.5-flash-lite) Alone (Un-gated):** `6/6` diagnoses, `2/3` refusals, `0/9` wrong confident answers (`0` false refusals; `unseen-08-grpc-deadline-healthy-es` returned `refuted_alternative`, `8/9` cause match, `9/9` required lines, `24 ok / 0 unverified` citations); **(c) Google Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate:** `6/6` diagnoses, `2/3` refusals, `1/9` wrong confident answers (`0` false refusals; `unseen-08-grpc-deadline-healthy-es` returned `grounded`, `8/9` cause match, `9/9` required lines, `25 ok / 0 unverified` citations). *Caveat: too few cases for any rate estimate; single run on synthetic cases that informed the rule pack; does not show that rules beat models. Live model disclosure: Amazon Bedrock was not authorized/invoked on this AWS account, so Bedrock produced none of these figures; historical LLM rows used Google Gemini (gemini-3.5-flash-lite) via `LLM_PROVIDER=gemini` (provider integration later removed).*

---

## Security & Honest Limits

- **Fail-Closed Citation & Command Gate:** Every claim requires exact 1-based line ranges and matching `snippetHash` digests (`src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`). Diagnostic commands pass a read-only allowlist (`500` fuzzed payloads + `fast-check` property tests).
- **Three-Way Verdicts:** Outputs classify into `grounded` (**`Likely cause (pattern match) — verify manually`**), `insufficient_evidence`, or `no_failure_signature_found` (**`"No known failure signature matched. This is not evidence that the system is healthy."`**, `"N lines scanned"`).
- **LLM Path Hygiene:** During development, Google Gemini (gemini-3.5-flash-lite) was called on the 9 synthetic benchmark cases and a connectivity prompt; zero user data or production logs were sent, the integration was removed, and live production has no external model configured. Only Amazon Bedrock (`amazon.nova-micro-v1:0`) remains in code behind `OPSTRACE_ENABLE_BEDROCK === 'true'` (OFF in production), quota caps, secret/PII redaction, and verified-user checks.
- **Database Isolation, Auth & SSRF Guards:** Four PostgreSQL tables enforce RLS (`(select auth.uid()) = owner_id`) with zero `anon` grants (`42501`); browser sessions use `HttpOnly`, `Secure`, `SameSite=Lax` cookies with foreign-`Origin` rejection (`403`) and strict security headers (`next.config.ts`, exact backend origin in `connect-src`; nonce-based CSP is a planned hardening step); `POST /api/dispatch` blocks private IP ranges/HTTP targets.
- **IAM Least-Privilege Note:** The CLI-created `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down via `aws amplifygen3 env edit --role-arn` for production hardening.
- **Verify Mode (`/verify`, deterministic verifier):** Browser-only prompt redactor + citation/allowlist verifier (`src/lib/verify/verifyAnswer.ts`, [`docs/verify-mode-design.md`](docs/verify-mode-design.md)). Verified in Playwright (`e2e/verify-mode.spec.ts`) to make **zero network requests** and write **nothing** to PostgreSQL or `localStorage`. See [`docs/evidence/real-model-kit.md`](docs/evidence/real-model-kit.md) (`12` redacted prompts, offline `scripts/gate-real-outputs.ts`) and [`docs/pilot-protocol.md`](docs/pilot-protocol.md) (`n = 3–5` counterbalanced pilot protocol, labeled convenience sample, not a study).
- **Known Limits & Data Privacy:**
  - **No LLM configured in production & simulated data:** Without Bedrock authorized/enabled, unfamiliar outage classes fail closed at `insufficient_evidence` or `no_failure_signature_found` (`1/5` snapshot recall, `2/10` pre-registered recall, `0/4` Held-Out v2 recall).
  - `valid citation != causal correctness`: Verified `line_id` and `snippetHash` confirm excerpt provenance only; human verification remains mandatory.
  - The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a `'likely cause'` result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review.
  - **Signed-In vs. Guest Storage, Webhook & Deletion (`src/lib/backend/localAdapter.ts`, `src/lib/amplify/gen3Adapter.ts`, `src/app/api/dispatch/route.ts`):** Signed-in sessions store cited excerpts, uploaded file names/contents, and diagnosis text (summaries, queries, messages, and trace steps) in PostgreSQL with no automatic expiry; deleting a document deletes only that file record and does not remove past diagnoses, so use **Delete session** or **Delete workspace** in the sidebar (`ON DELETE CASCADE`) to remove stored excerpts. Outbound `POST /api/dispatch` webhooks are strictly user-initiated, require verified authentication, and are SSRF-guarded to `https://` public endpoints. In guest mode, `LocalMockBackendAdapter` persists `workspaces`, `documents`, `sessions`, and the local user stub (`oncall@opstrace.local`) in browser `window.localStorage` (`opstrace:local:user`, `opstrace:local:workspaces`, `opstrace:local:documents`, `opstrace:local:sessions`), and sends analysis payloads over HTTPS to `POST /api/analyze` for deterministic evaluation without saving them to PostgreSQL (a one-click **`Clear local data`** control is proposed to purge `opstrace:local:*` keys in browser storage). Remove secrets and personal data before analyzing or uploading logs.

---

## Exact Amazon Bedrock Status

- **Implementation:** `amazon.nova-micro-v1:0` (`ap-southeast-2`) is **implemented behind a kill switch (`OPSTRACE_ENABLE_BEDROCK=true`), OFF in production, and not benchmarked**.
- **Guardrails When Enabled:** Secret/email/IP redaction prior to inference (`src/lib/security/redaction.ts`), shared PostgreSQL/in-memory caps (`5/hr` IP, `20/day` signed-in user, `200/day` global, `16 KB` input / `600` output tokens), guest sample-only allowlist, and fail-closed citation + command validation.
- **Account Status & Alarm:** Live calls return AWS `NOT_AUTHORIZED` with an **AWS Support case open** for account-level Bedrock enablement. [`infra/bedrock-invocation-alarm.json`](infra/bedrock-invocation-alarm.json) currently exists **only as a JSON template** and is **not deployed in AWS**.
