# OpsTrace Sentinel: An Incident Copilot That Refuses to Guess—and Tells You What to Check Next

*An incident triage copilot built on Next.js 16 and AWS Amplify Gen 3 that refuses to guess when evidence is missing, validates every claim against exact line hashes, and outputs read-only diagnostic commands so engineers verify root cause before touching production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app)  
**GitHub Repo:** [https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel)  
**Demo Video:** [DEMO_VIDEO_URL]  
**Category Tag:** `#workplace-efficiency`  

---

## Why It Matters: Stopping 3 a.m. Guesswork

At 3:02 a.m., login requests fail with `504 Gateway Timeout` errors while upstream identity logs are missing. A generic chat assistant often spots an early Postgres metric in the bundle and suggests restarting the database pool—even when Postgres connections sit at 24% capacity. Restarting a healthy pool turns a network or DNS outage into an avoidable write disruption.

**OpsTrace Sentinel** inverts that failure mode inside a focused, zero-login web workspace (`#000000` canvas, WCAG serious-issue clean). Rather than ranking plausible-sounding stories, it treats citation verification and evidence sufficiency as hard gates:

1. **Isolate healthy components numerically** before proposing any cause.
2. **Stop at `insufficient_evidence`** whenever logs lack corroborating failure cause markers.
3. **Generate non-mutating diagnostic commands** for the missing telemetry so an engineer can collect output, paste it inline, and re-run the check against the same fail-closed gate.

![OpsTrace Sentinel welcome screen showing the 3 a.m. incident prompt and workspace entry](PASTE_SCREENSHOT_1_URL)

---

## 1. Technical Innovation & Originality

Most LLM wrappers append source links after synthesis. OpsTrace Sentinel forces every claim through deterministic verification (`src/lib/engine/validator.ts` and `src/lib/incident/guardrail.ts`) before any result renders in the UI:

- **Three-Way Verdict Taxonomy:** Instead of a binary healthy/broken answer, `analyzeIncident` classifies outcomes into:
  - `grounded` — displayed in the UI strictly as **`Likely cause (pattern match) — verify manually`** (`src/components/incident/StoryFlow.tsx` / `IncidentChat.tsx`) alongside exact cited lines;
  - `insufficient_evidence` — blocks action, lists missing artifacts, and prints verified refuted hypotheses with numeric thresholds;
  - `no_failure_signature_found` — reports `"N lines scanned"` when logs contain no positive failure evidence, never overclaiming system health.
- **Strict `line_id` + `snippetHash` Validation:** Every claim cites 1-based line ranges and matching SHA-derived `snippetHash` digests. In the workspace, **`Audit Proof: Inject Bad Citation`** lets judges inject a synthetic line `999` live and watch `validator.ts` strip the unverified claim fail-closed.
- **Context-Anchored Negation Guard (`src/lib/engine/negation.ts`):** Separates zero-count or negated telemetry (`cl_waiting=0`, `SERVFAIL count=0`) from real error idioms that happen to contain negation words (for example, `"worker_connections are not enough"`, `"no space left on device"`, or `"failed to resolve"`).
- **Host- and Time-Scoped Evidence Correlation:** Upgrading the `Auth 504` refusal requires a positive DNS failure tied to the failing host (`idp-jwks.internal`) within a ±15 minute window using explicit timestamps, while ignoring unrelated services or prior recovered alerts (`dnsRecoveryUnseen.test.ts`).
- **Read-Only Command Allowlist:** Model-suggested or rule-suggested diagnostic snippets are validated against a read-only allowlist (blocking mutating verbs such as `restart`, `delete`, `drop`, `apply`, or `undo`).

### The "Aha" Moment

> [AUTHOR TO WRITE: Describe the specific moment during building or testing OpsTrace Sentinel when the design clicked for you. Address these prompts concretely in your own voice:
> - Which failure mode or misleading log line convinced you that refusal + read-only follow-up commands mattered more than adding another chart or prompt?
> - What happened the first time a negation edge case, false positive (such as `cl_waiting=40` alone or `"not enough"`), or failed Bedrock/LLM test exposed a subtle assumption in your gate?
> - How did separating *symptom observed* from *root cause supported* change how you structured the 5-step walkthrough (`Alert -> Investigate -> Add evidence -> Verdict -> Report`)?
> - Which exact safeguard (`line_id` + `snippetHash` stripping, `Restart DB pool` block explanation, or `Audit Proof: Inject Bad Citation`) best reflects that realization?]

---

## 2. Craft & Execution

![Auth 504 Refusal view showing refuted DB and Redis checks, missing telemetry, read-only commands, and Paste output to re-check](PASTE_SCREENSHOT_2_URL)

### AWS Amplify Gen 3 Architecture & Security Controls

OpsTrace Sentinel runs Next.js 16 App Router on **AWS Amplify Gen 3 (`ap-southeast-2`)**, documented end-to-end in [`docs/amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md) using the `aws-amplify` v3 (`aws amplifygen3`) skill workflow (`local init`, `local migration create`, `env edit`, `deploy`, `app get`, `migration list`, `backend info`):

- **Managed PostgreSQL 16 + Row Level Security (`migrations/` & `amplify-gen3/schema.sql`):** Four application tables (`workspaces`, `documents`, `incident_sessions`, `trace_steps`) enforce `(select auth.uid()) = owner_id` policies for `authenticated` sessions with zero `anon` grants (`42501` verified across direct PostgREST probes on `preview` and `production`).
- **Better Auth Session Security:** Email verification is required in AWS mode (`requireEmailVerification: true`), short-lived PostgREST JWTs remain in memory only (`0` `localStorage`/`document.cookie` leaks verified across bundle and acceptance checks), `/api/gen3/auth` sets `HttpOnly`, `Secure`, `SameSite=Lax` cookies and rejects foreign `Origin` requests with HTTP `403`, and `POST /api/dispatch` enforces SSRF checks against private IP ranges and plain HTTP targets.
- **Browser Accessibility & Headers:** `next.config.ts` applies CSP, HSTS, `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff` (nonce-based CSP is noted on `/about` as a planned hardening step). Automated Playwright + `axe-core` checks verified `0` critical and `0` serious violations at `1280x720` and `375x812`.
- **Production Hardening Notes:** The CLI-created `AmplifyGen3Execution` role uses `PowerUserAccess` by default and would be scoped down via `aws amplifygen3 env edit --role-arn` for least privilege. Full suite check stands at **141/141** Vitest tests passing across **22** suites (`npm test`), **4/4** golden evals (`npm run eval`), `npm run typecheck`, `npm run lint`, and `10/10` unfamiliar unmatched public-log refusals (`unfamiliarLogs.test.ts`).

### Honest Pre-Registered Benchmarks & Methodological Ordering

We keep untuned failure measurements clearly separated from rules written after inspecting failure cases:

1. **Untuned Pre-Registered 15-Case Baseline (`src/data/preRegisteredBenchmark12.ts`, commit `2cc05f3`, AI-drafted; author review pending):**
   - Executed once with zero subsequent tuning: **`2/10`** overall diagnosis recall (**`0/7`** on new unseen incident classes, **`2/3`** on format variants of known classes), **`8`** false refusals, **`5/5`** non-failure safety (**`0` wrong confident answers**), and **`44/44`** verified citations (`0` stripped).
2. **Held-Out v2 (Placeholder / Stub):**
   - `src/data/heldOutV2.ts` holds **`0` cases** alongside `docs/heldout-v2-template.md` and remains an empty stub until author-written incident captures are committed prior to running a single frozen evaluation.
3. **Dev Set v3 (`44786b6`) & Dev Set v3.1 (*rules written with knowledge of these cases; measures coverage, not generalization*):**
   - Published strictly beside the untuned `2/10` baseline rather than replacing it:
   - **`dev set v3` (`44786b6`):** `9/10` coverage (`6/7` unseen classes, `3/3` variants, `5/5` non-grounded safety); `pr12-03` (`nginx worker_connections`) missed safely as `no_failure_signature_found` because `negation.ts` misclassified `"not enough"`.
   - **`dev set v3.1` (negation fix, rules frozen post-commit):** Anchored `negation.ts` against positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left"`), reaching **`10/10`** dev-set coverage (`7/7` unseen classes including `pr12-03`, `3/3` format variants), `5/5` non-grounded safety (`0` wrong confident answers), and `44/44` citations. Rules remain frozen after `v3.1`.
4. **Companion Local Regression, Snapshot, DNS Loop & 3-Way Runs:**
   - **15-Case Local Regression (`scripts/benchmark-15.ts`):** `5/5` diagnoses, `10/10` refusals, `0` wrong confident answers, `32/32` citations (`Rule of Three: 3/15` -> ~20% 95% error upper bound).
   - **8-Case Inspected Snapshot (`heldOutEval.test.ts`, post-hoc labels):** `1/5` diagnosis recall (`20%`, 95% CI ~0.5% to ~72%), `4` false refusals, `3/3` correct refusals, `0` wrong confident answers, `25/25` citations.
   - **Auth 504 DNS Follow-Up Correlation:** `v1` (`1/5` inspected snapshot) -> **tuned dev set, not held out** (`4/5` in `evidenceLoopHoldout.test.ts`; `ho-1` safe false refusal, `0` wrong confident answers) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`; small-sample caveat: `n=4` gives wide uncertainty up to ~75% via `Rule of Three: 3/4`).
   - **Pre-Registered 9-Case 3-Way Run (`0c1d390`, `docs/benchmark-results.md`):** **Transparency note:** Amazon Bedrock was **not authorized/invoked** on this AWS account (`NOT_AUTHORIZED`), so Bedrock produced **none** of the figures below; live LLM rows ran `gemini-3.5-flash-lite` via OpsTrace's OpenAI-compatible provider switch (`LLM_PROVIDER=gemini`):

| Setup (`0c1d390`, 9 cases) | Diagnoses | Refusals | Wrong Confident | False Refusals | Citations |
| --- | --- | --- | --- | --- | --- |
| **(a) Rules Only (Deterministic Local Engine)** | `1 / 6` | `3 / 3` | `0` | `5` | `38 ok / 0 unverified` |
| **(b) Gemini (`gemini-3.5-flash-lite`) Alone (Un-gated)** | `6 / 6` | `2 / 3` | `0` | `0` | `24 ok / 0 unverified` |
| **(c) Gemini (`gemini-3.5-flash-lite`) + Citation/Refusal Gate** | `6 / 6` | `2 / 3` | `1` (`unseen-08`) | `0` | `25 ok / 0 unverified` |

---

## 3. Usefulness, Impact & What It Costs to Run

![Auth 504 trace upgraded to Grounded with New Evidence citing the newly pasted CoreDNS timeout artifact](PASTE_SCREENSHOT_3_URL)

In day-to-day triage, an on-call engineer does not need login friction just to verify whether database connections are truly exhausted. Guest visitors walk through the complete loop immediately—starting with the blocked `Restart DB pool` explanation, loading `Simulated sample data` (both healthy/noisy output that stays refused and DNS timeout output that upgrades with cited lines), or uploading raw `.log` / `.json` / `.txt` bundles—while keeping **Simulated demo data** explicitly labeled across baseline thresholds (`0`, `< 0.2%`, `~42ms`) and COE Markdown exports.

### What It Costs to Run

Measured directly via read-only AWS CLI inspection across `2026-12-01` through `2026-12-30` (`docs/COST-REPORT.md`):

| Resource / Service | Measured MTD Spend / Usage | Basic Plan Limit | Billing Behavior |
| --- | --- | --- | --- |
| **AWS Cost Explorer (`AWS Amplify` + DynamoDB + S3 + 12 listed AWS services)** | **`$0.00 USD`** net (`Estimated: true`) | `$0/mo` Basic tier (`5` vCPU-hrs, `400` GB-hrs hosting) | Free within Basic tier allowances |
| **AWS Budgets (`opstrace-sentinel-monthly-5usd`)** | `$0.00` actual of `$5.00` limit | Alerts at `$1` / `$3` actual, `$5` forecast | Budget notification guard active |
| **Amplify Gen 3 Postgres (`production`, `2026-12-29T18:25+05:30`)** | `0.48485` BCU-hrs (`1.7447` app total across branches); `9,651,443` bytes (~`9.20 MiB`); `3` connections | `100` BCU-hrs/backend · `1 GB` storage/backend | Auto-sleeps after 5 min idle; pauses instead of charging overages |
| **Deterministic Gate & Rules Engine (`local-engine`)** | `$0.00` | In-process Next.js routes | No LLM calls required |
| **Amazon Bedrock (`amazon.nova-micro-v1:0`)** | **Not invoked (`$0.00`)** | Billed separately per token | Implemented behind `OPSTRACE_ENABLE_BEDROCK=true` (OFF in production, capped at `5/hr` IP, `20/day` user, `200/day` global, `16 KB` / `600` output tokens); [`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json) is a JSON template only, not deployed |

*Known Limits:* The local engine cannot tell whether a slow query or wait event actually caused pool exhaustion. Unrelated database activity in the same log (such as an idle `ClientRead` connection, a successful nightly report query, or a `seq_scan` on a small table) can still produce a 'likely cause' result, so verify before acting. Note: the API field still returns `verdict: "grounded"` for compatibility, so downstream automation should not treat that field as confirmed without human review. Valid citations (`line_id` + `snippetHash`) confirm excerpt provenance only, not causal proof.

### Tip or Community Resource That Helped Me

> [AUTHOR TO WRITE: Share one concrete AWS documentation page, CLI workflow, community resource, blog post, or debugging tip that unblocked you while building this app. Address these prompts concretely:
> - Which exact resource, command pattern, or skill reference saved the most trial-and-error time (for example, an `aws amplifygen3` guide, PostgreSQL RLS testing pattern, `axe-core` accessibility tip, or Better Auth session cookie detail)?
> - What specific problem were you stuck on before finding it?
> - How did you apply that lesson directly in OpsTrace Sentinel (`migrations/`, `gen3Adapter.ts`, CSP headers, or test suites)?
> - What single actionable shortcut would you pass along to the next builder reading AWS Builder Center?]

---

## 4. Creativity, Storytelling & Lessons Learned

Structuring the workspace as a 5-stage 3 a.m. incident narrative (`Alert -> Investigate -> Add evidence -> Verdict -> Report`) keeps every engineering safeguard visible without dumping raw JSON schemas onto first-time visitors, while `Skip story` lets experienced users jump directly to custom log upload or `/benchmark`.

### What I Learned & What I Would Do Differently

> [AUTHOR TO WRITE: Reflect honestly on building and verifying OpsTrace Sentinel from initial prototype through production deployment. Address these prompts concretely:
> - What surprised you most about testing a deterministic gate against real-world failure phrasing, negation idioms, or missing telemetry?
> - If you were starting Day 1 over again, what would you sequence differently (for example, pre-registering author-written held-out cases earlier, provisioning Gen 3 Postgres before writing mock adapters, or verifying Bedrock regional/account eligibility up front)?
> - Which remaining limitation from the build (`Held-Out v2` author cases, least-privilege IAM scoping on `AmplifyGen3Execution`, or live CloudWatch/Bedrock integration once authorized) is top priority after the hackathon?]

---

## External Feedback

> [OPTIONAL_SRE_FEEDBACK: Add 2 concise sentences from a peer engineer or SRE after testing `Start the 3 a.m. incident` -> `Add evidence` at `https://opstrace-sentinel.amplify.app`, or delete this section cleanly before publishing.]
