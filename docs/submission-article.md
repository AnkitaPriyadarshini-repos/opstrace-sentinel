# OpsTrace Sentinel: A Rule-Based Incident Assistant That Refuses to Guess

*A rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) with no LLM configured in production—giving engineers verified log citations or an explicit `insufficient_evidence` refusal before changing production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **Tag:** `#workplace-efficiency`

> **Scope Disclosure:** Live production runs deterministically with **no active LLM (`llmConfigured: false`, `llmProvider: "local-engine"`)** on **simulated incidents (`ingestionMode: "SIMULATED"`)**. Because the engine is precision-first, unfamiliar-log recall on our 8-case inspected snapshot is **`1/5` (`20%`)** (and `2/10` untuned pre-registered; `0/4` Held-Out v2) with **`0` wrong confident answers**.

![OpsTrace Sentinel live landing story screen](assets/live-story-step1-hero.png)

## The Problem & Who It Helps

At 3 a.m., an on-call SRE or platform engineer faces HTTP `504` login timeouts (`JWKSFetchTimeout`) without upstream DNS or VPC logs. Generic copilots often see Postgres mentioned and advise restarting the pool—even when `auth-db-pool` sits at `24.0%` (`active_conns=12/50`). Restarting healthy Postgres turns a DNS stall into a write outage. OpsTrace Sentinel flips that flow without login: rule out healthy pools numerically, stop at `insufficient_evidence`, block **`Restart DB pool`**, output read-only checks, and re-verify follow-up logs.

For engineers who have already pasted logs into an external chat assistant, **`/verify` (Verify Mode)** acts as a **deterministic verifier** directly from the landing screen (**`Already asked an AI? Check its answer against your logs`**): redact raw secrets locally, copy a compact `[L#hash]` prompt, and check the model's returned JSON before trusting a fix.

![Step 2 refusal blocking Restart DB pool with cited Postgres metrics](assets/live-story-step2-refusal.png)

## How It Works

Requests pass through deterministic verification (`src/lib/engine/validator.ts`, `src/lib/incident/guardrail.ts`, `src/lib/engine/signaturePack.ts`, `src/lib/verify/verifyAnswer.ts`):

- **Three-Way Verdicts:** Outputs classify into `grounded` (**`Likely cause (pattern match) — verify manually`**), `insufficient_evidence`, or `no_failure_signature_found` (**`"No known failure signature matched. This is not evidence that the system is healthy."`**, `"N lines scanned"`). Rules stayed frozen at `8704d0e`; later commits removed unused third-party LLM branches and restyled the UI, leaving Amazon Bedrock (`amazon.nova-micro-v1:0`) behind `OPSTRACE_ENABLE_BEDROCK=true` (OFF in production).
- **Deterministic Verifier for External AI Answers (`/verify`):** Client-side `redactSecrets` counts and strips emails, IPs, and token patterns before generating `[L<line>#<6-hex>]` prompts. Pasted AI JSON runs strictly offline in the browser against line existence, unaltered `snippetHash`/excerpt digests, `hasPositiveFailureEvidence` negation guards, lexical shared terms between claim and cited lines, and the read-only command allowlist—rendering `"What the model claimed vs. what survived"` while flagging **`survived != correct`** (*Playwright verifies `0` network requests and `0` database/`localStorage` writes on `/verify`*).
- **Exact Citations & `AnswerTrail`:** Claims bind to 1-based line ranges and `snippetHash` digests. Step 4 and the centered workspace render a 6-step **`How this answer was reached`** trail (`AnswerTrail`), keeping raw **`Citations`** and **`Reasoning details`** collapsed—where **`Audit Proof: Inject Bad Citation`** injects line `999` live so evaluators watch it stripped fail-closed.
- **Negation, Scope & Allowlist:** `src/lib/engine/negation.ts` filters zero-count noise (`cl_waiting=0`) without dropping failure idioms (`"worker_connections are not enough"`, `"no space left on device"`). Upgrading `Auth 504` requires a host- and ±15m-matched DNS timeout (`dnsRecoveryUnseen.test.ts`), and follow-up commands pass a read-only allowlist.

| Story Step 4 (`AnswerTrail`) | Workspace View (`Skip story`) |
| --- | --- |
| ![Step 4 showing Likely cause, verify manually and AnswerTrail](assets/live-story-step4-verdict-trail.png) | ![Empty workspace with New investigation sidebar and two example chips](assets/live-workspace-empty.png) |

## The "Aha" Moment

[AUTHOR TO WRITE: Describe the "aha" moment around the wrong billing diagnosis caught during AI code review, then fixed and tested by you — address these prompts:
1. Which specific billing log (`billing-gateway.log` / `billing-worker` with `PgBouncer`, `order_audit_events`, and `502`, or `cl_waiting=40`) leaked the canned `checkout-api` / `v2.18.4` / `PR #4821` rollback diagnosis when flagged during AI code review?
2. What code fix did you ship and verify in `src/lib/__tests__/analyzerRegression.test.ts` so `billing` queries stay at `insufficient_evidence` without blocking-PID or slow-SQL proof?
3. How did separating *symptom observed* from *causal mechanism supported* generalize across the rest of the workspace (`Restart DB pool`, `line_id` + `snippetHash` stripping)?]

## How AWS Amplify Gen 3 Is Used

OpsTrace Sentinel hosts Next.js 16 on **AWS Amplify Gen 3 (`ap-southeast-2`)** using [`amplify.jsonc`](../amplify.jsonc), `@aws-amplifygen3/adapter-nextjs`, and five migrations in [`migrations/`](../migrations/):

![Redacted AWS Amplify Gen 3 Console showing opstrace-sentinel live](assets/amplify-gen3-console-redacted.png)

- **Managed Postgres 16 + RLS:** `workspaces`, `documents`, `incident_sessions`, and `trace_steps` enforce `(select auth.uid()) = owner_id` policies (`42501` on `anon`), per-user byte/row quotas, and cascade deletes (`Delete session`, `Delete workspace`).
- **Auth, Cold-Start Retries & Tests:** Better Auth requires verified email (`HttpOnly`, `Secure`, `SameSite=Lax` cookies; foreign-`Origin` `403`), keeps PostgREST JWTs in memory only, retries paused free-tier wakeups visibly without falling back to `localStorage`, and blocks SSRF on `POST /api/dispatch`. **160/160** tests across **25** suites (`148/148` across `24` `src/` suites + `12/12` in `tests/verifyAnswer.test.ts`), **4/4** golden evals, `10/10` unmatched-log refusals, and Playwright + `axe-core` checks (including live two-user UI/Data API isolation, `/verify` zero-network XSS safety, and `0` critical/serious violations) pass cleanly. `AmplifyGen3Execution` (`PowerUserAccess`) would be scoped via `aws amplifygen3 env edit --role-arn`.

## AWS Agent Toolkit `aws-amplify` Skill Provenance

The `aws-amplify` skill (`v3`, installed in the local user universal skills store) was loaded in the coding-agent session logs from `2026-12-28` onward: first read at transcript lines `3164`–`3172` (`2026-12-28T18:19:37Z`), continuing across lines `3558`–`5929` (`2026-12-29`) and lines `6299`–`7743` (`2026-12-30`, including CLI skill-metadata verification in [`aws-agent-toolkit-amplify-skill-proof.md`](evidence/aws-agent-toolkit-amplify-skill-proof.md)). No AWS Agent Toolkit MCP server (`mcp_config.json`) execution log exists, and I have asked the organizers whether this satisfies the requirement.

### Tip or Community Resource That Helped

[AUTHOR TO WRITE: Share one concrete AWS Amplify Gen 3 tip or debugging takeaway that unblocked you — address these prompts:
1. What broke or surprised you when connecting Better Auth / PostgREST on a separate backend subdomain (`connect-src` CSP, `Origin` checks, or `PAUSED`/`RESUMING` `503` wakeups)?
2. Which exact fix in `next.config.ts`, `gen3Adapter.ts`, or `keepAlive.ts` resolved it?
3. How did Playwright (`e2e/story-flow.spec.ts` `securitypolicyviolation` listener or `two-user-isolation.spec.ts`) catch regressions early?
4. What single practical check would you recommend to other Amplify Gen 3 builders?]

## Recall Benchmarks & Cost

- **8-case inspected snapshot (`heldOutEval.test.ts`):** **`1/5` (`20%`)** recall (`4` false refusals), `3/3` refusals, `0` wrong confident, `25/25` citations.
- **Untuned pre-registered 15-case baseline (`2cc05f3`):** **`2/10`** recall (`0/7` unseen, `2/3` format variants), `5/5` safety, `0` wrong confident, `44/44` citations.
- **Held-Out v2 (`df90898`, frozen vs `8704d0e`):** **`2/8` (`25%`)** exact match (`0/4` recall, `0/4` wrong confident, **`1/6` false reassurance** on `hv2-02`, `42/42` citations, [`heldout-v2-raw-output-df90898.txt`](evidence/heldout-v2-raw-output-df90898.txt)).
- **Dev Set v3 (`44786b6`) & v3.1 (*rules written with knowledge of these cases; measures coverage, not generalization*):** `9/10` -> **`10/10`** (`7/7` unseen, `3/3` variants, `5/5` safety, `44/44` citations; rules frozen post-commit). Companion sets: `scripts/benchmark-15.ts` (`5/5` & `10/10`, `Rule of Three: 3/15`); DNS correlation `1/5` -> `4/5` (**tuned dev set, not held out**) -> **`4/4`** (`dnsRecoveryUnseen.test.ts`, `Rule of Three: 3/4`); `10/10` unfamiliar refusals; and a **historical development experiment on 9 synthetic cases (`0c1d390`, `docs/benchmark-results.md`, not a product feature):** per-arm counts — **Rules Only:** `1/6` diagnoses, `3/3` refusals, `0/9` wrong confident (`0` failures in `9` cases only rules out a failure rate above about `33%` by the rule of three; `5` false refusals, `4/9` cause match, `38 ok / 0 unverified` citations); **Google Gemini (gemini-3.5-flash-lite) Alone (Un-gated):** `6/6` diagnoses, `2/3` refusals, `0/9` wrong confident (`0` false refusals, `unseen-08` returned `refuted_alternative`, `8/9` cause match, `24 ok / 0 unverified` citations); **Google Gemini (gemini-3.5-flash-lite) + Gate:** `6/6` diagnoses, `2/3` refusals, `1/9` wrong confident (`0` false refusals, `unseen-08` returned `grounded`, `8/9` cause match, `25 ok / 0 unverified` citations; Bedrock `NOT_AUTHORIZED`) — *too few cases for any rate estimate; single run on synthetic cases that informed the rule pack; does not show that rules beat models*.
- **Running Cost (`2026-12-01`–`2026-12-31`):** **$0.00 at demo traffic (Cost Explorer estimate)** under the Amplify Gen 3 Basic free tier (`$0/mo`), with AWS Budget `opstrace-sentinel-monthly-5usd` at `$0.00` actual against a `$5.00` limit (`$1` / `$3` actual and `$5` forecast alerts). Sampled `2026-12-30T23:15+05:30`, `production` Postgres sits at **`9,831,667` bytes (~`9.38 MiB`)** of `1 GB` storage and **`2.79` BCU-hours** of `100` monthly BCU-hours (`2` connections). **Amazon Bedrock (`amazon.nova-micro-v1:0`) status:** implemented behind `OPSTRACE_ENABLE_BEDROCK=true`, OFF in production (`$0.00`), account status `NOT_AUTHORIZED` with an AWS Support case open ([`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json) is an un-deployed template). Cost would rise if traffic exceeds Basic monthly ceilings (`100` backend BCU-hours, `1 GB` Postgres storage, or `5` vCPU-hours / `400` GB-hours hosting) requiring a paid plan, or when enabling billed Amazon Bedrock inference tokens.

## Known Limits, Field Notes & Next Steps

- **Limits:** No LLM in production (`1/5` snapshot recall); during development, Google Gemini (gemini-3.5-flash-lite) was called on the 9 synthetic benchmark cases and a connectivity prompt with zero user data or production logs sent, after which the integration was removed and production runs with no model configured. Verified `line_id` + `snippetHash` proves excerpt accuracy and shared terms, not causal truth (`survived != correct`; models can copy `[L#hash]` tags without reading the log, and `ClientRead` or small-table scans still need human verification); signed-in Postgres sessions keep excerpts until **Delete session** / **Delete workspace** (`guest` uses `window.localStorage` + HTTPS `/api/analyze`; `/verify` triggers `0` network calls and `0` storage writes); real-chat output checking ([`real-model-kit.md`](evidence/real-model-kit.md), `12` safe prompts) is **`pending`** until outputs are supplied, and our [`pilot-protocol.md`](pilot-protocol.md) targets `n = 3–5` participants (`convenience sample, not a study`). Nonce CSP and least-privilege IAM remain roadmap items.
- **Unedited Peer / Stranger Notes:**

[STRANGER TEST NOTES]

### What I Learned & What I Would Do Differently

[AUTHOR TO WRITE: Share your own lessons learned and what you would change from Day 1 — address these prompts:
1. What surprised you most when measuring `2/10` untuned pre-registered recall (`0/7` unseen classes), `1/5` inspected snapshot recall, or `0/4` frozen Held-Out v2 recall (`1/6` false reassurance on `hv2-02`)?
2. How would you change Day-1 order (writing human held-out logs before rules, verifying Bedrock account `NOT_AUTHORIZED` early, or checking Agent Toolkit MCP configuration upfront)?
3. What did refactoring from the initial trace-heavy dashboard to the centered workspace + `AnswerTrail` teach you about on-call UX?]
