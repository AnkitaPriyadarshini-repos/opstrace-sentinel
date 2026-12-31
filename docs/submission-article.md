# OpsTrace Sentinel: A Rule-Based Incident Assistant That Refuses to Guess

*A rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`) with no LLM in production—returning verified log citations or an explicit `insufficient_evidence` refusal before changing production.*

**Live App:** [https://opstrace-sentinel.amplify.app](https://opstrace-sentinel.amplify.app) · **Repo:** [AnkitaPriyadarshini-repos/opstrace-sentinel](https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel) · **Tag:** `#workplace-efficiency`

> **Scope Disclosure:** Live production runs deterministically with **no LLM (`llmConfigured: false`, `llmProvider: "local-engine"`)** on **simulated incidents (`ingestionMode: "SIMULATED"`)**. Unfamiliar-log recall on our 8-case inspected snapshot is **`1/5` (`20%`)** (`2/10` untuned baseline; `0/4` Held-Out v2) with **`0` wrong confident answers**.

![OpsTrace Sentinel live landing story screen](assets/live-story-step1-hero.png)

## The Problem & Who It Helps

At 3 a.m., an on-call SRE or platform engineer faces `504` login timeouts (`JWKSFetchTimeout`) without upstream DNS or VPC logs. When Postgres is mentioned in a partial bundle, copilots often suggest restarting `auth-db-pool` even at `24.0%` utilization (`active_conns=12/50`). OpsTrace Sentinel flips that flow without login: rule out healthy pools numerically, stop at `insufficient_evidence`, block **`Restart DB pool`**, output read-only checks, and re-verify follow-up logs.

For engineers checking an external AI reply, **`/verify`** (**`Already asked an AI? Check its answer against your logs`**) redacts secrets locally, builds a `[L#hash]` prompt, and checks returned JSON offline before trusting a fix.

![Step 2 refusal blocking Restart DB pool with cited Postgres metrics](assets/live-story-step2-refusal.png)

## How It Works

Requests run through deterministic gates (`validator.ts`, `guardrail.ts`, `signaturePack.ts`, `verifyAnswer.ts`):

- **Three-Way Verdicts:** `grounded` (**`Likely cause (pattern match) — verify manually`**), `insufficient_evidence`, or `no_failure_signature_found` (**`"No known failure signature matched. This is not evidence that the system is healthy."`**). Rules froze at `8704d0e`; later commits removed unused third-party LLM paths and restyled UI, keeping Amazon Bedrock (`amazon.nova-micro-v1:0`) behind `OPSTRACE_ENABLE_BEDROCK=true` (OFF in production).
- **Offline AI Verifier (`/verify`):** Local `redactSecrets` strips emails, IPs, and tokens into `[L<line>#<6-hex>]` prompts. Pasted AI JSON runs offline in browser (`0` network calls and `0` database/`localStorage` writes in Playwright) against line existence, `snippetHash` digests, `hasPositiveFailureEvidence` negation guards, shared claim/line terms, and a read-only allowlist—rendering `"What the model claimed vs. what survived"` and flagging **`survived != correct`**.
- **`AnswerTrail` & Negation:** Claims bind to line ranges and hashes. Step 4 renders 6-step **`How this answer was reached`** (`AnswerTrail`); workspace keeps **`Reasoning details`** (`Citations`, `Open Trace` -> **`Audit Proof: Inject Bad Citation`** stripping line `999`) collapsed. `negation.ts` filters zero-count noise without dropping idioms (`"worker_connections are not enough"`, `"no space left on device"`). Upgrading `Auth 504` requires a host- and ±15m-matched DNS timeout (`dnsRecoveryUnseen.test.ts`).

| Story Step 4 (`AnswerTrail`) | Workspace View (`Skip story`) |
| --- | --- |
| ![Step 4 showing Likely cause, verify manually and AnswerTrail](assets/live-story-step4-verdict-trail.png) | ![Empty workspace with New investigation sidebar and two example chips](assets/live-workspace-empty.png) |

## The "Aha" Moment

[AUTHOR TO WRITE: Describe the "aha" moment around the wrong billing diagnosis caught during AI code review, then fixed and tested by you — address these prompts:
1. Which specific billing log (`billing-gateway.log` / `billing-worker` with `PgBouncer`, `order_audit_events`, and `502`, or `cl_waiting=40`) leaked the canned `checkout-api` / `v2.18.4` / `PR #4821` rollback diagnosis when flagged during AI code review?
2. What code fix did you ship and verify in `src/lib/__tests__/analyzerRegression.test.ts` so `billing` queries stay at `insufficient_evidence` without blocking-PID or slow-SQL proof?
3. How did separating *symptom observed* from *causal mechanism supported* generalize across the rest of the workspace (`Restart DB pool`, `line_id` + `snippetHash` stripping)?]

## How AWS Amplify Gen 3 Is Used

OpsTrace Sentinel deploys Next.js 16 on **AWS Amplify Gen 3 (`ap-southeast-2`)** using [`amplify.jsonc`](../amplify.jsonc), `@aws-amplifygen3/adapter-nextjs`, and five migrations in [`migrations/`](../migrations/):

![Redacted AWS Amplify Gen 3 Console showing opstrace-sentinel live](assets/amplify-gen3-console-redacted.png)

- **Postgres 16 + RLS:** `workspaces`, `documents`, `incident_sessions`, and `trace_steps` enforce `(select auth.uid()) = owner_id` policies (`42501` on `anon`), quotas, and cascade deletes (`Delete session`, `Delete workspace`).
- **Auth & Verification:** Verified-email Better Auth (`HttpOnly`, `Secure`, `SameSite=Lax`; foreign-`Origin` `403`), in-memory PostgREST JWTs, visible paused-DB wake retries without `localStorage` fallback, SSRF-guarded `POST /api/dispatch`, **160/160** Vitest tests across **25** suites (`148/148` across `24` `src/` suites + `12/12` in `tests/verifyAnswer.test.ts`), **4/4** golden evals, `10/10` unmatched-log refusals, and Playwright + `axe-core` (two-user RLS isolation, `/verify` zero-network XSS, `0` critical/serious issues). `AmplifyGen3Execution` (`PowerUserAccess`) would scope down via `env edit --role-arn`.

## AWS Agent Toolkit `aws-amplify` Skill Provenance

The `aws-amplify` skill (`v3`, user skills store) was loaded in agent transcripts from `2026-12-28` onward: lines `3164`–`3172` (`2026-12-28T18:19:37Z`), `3558`–`5929` (`2026-12-29`), and `6299`–`7743` (`2026-12-30`, with CLI metadata proof in [`aws-agent-toolkit-amplify-skill-proof.md`](evidence/aws-agent-toolkit-amplify-skill-proof.md)). No MCP execution log (`mcp_config.json`) exists; organizers were asked whether this suffices.

### Tip or Community Resource That Helped

[AUTHOR TO WRITE: Share one concrete AWS Amplify Gen 3 tip or debugging takeaway that unblocked you — address these prompts:
1. What broke or surprised you when connecting Better Auth / PostgREST on a separate backend subdomain (`connect-src` CSP, `Origin` checks, or `PAUSED`/`RESUMING` `503` wakeups)?
2. Which exact fix in `next.config.ts`, `gen3Adapter.ts`, or `keepAlive.ts` resolved it?
3. How did Playwright (`e2e/story-flow.spec.ts` `securitypolicyviolation` listener or `two-user-isolation.spec.ts`) catch regressions early?
4. What single practical check would you recommend to other Amplify Gen 3 builders?]

## Recall Benchmarks & Cost

- **8-case snapshot (`heldOutEval.test.ts`):** **`1/5` (`20%`)** recall (`4` false refusals), `3/3` refusals, `0` wrong confident, `25/25` citations.
- **Untuned 15-case baseline (`2cc05f3`):** **`2/10`** recall (`0/7` unseen, `2/3` variants), `5/5` safety, `0` wrong confident, `44/44` citations.
- **Held-Out v2 (`df90898` vs `8704d0e`):** **`2/8` (`25%`)** exact (`0/4` recall, `0/4` wrong confident, **`1/6` false reassurance** on `hv2-02`, `42/42` citations, [`heldout-v2-raw-output-df90898.txt`](evidence/heldout-v2-raw-output-df90898.txt)).
- **Dev Set v3 (`44786b6`) & v3.1 (*rules written with knowledge of these cases; coverage, not generalization*):** `9/10` -> **`10/10`** (`7/7` unseen, `3/3` variants, `5/5` safety, `44/44` citations). Companions: `scripts/benchmark-15.ts` (`5/5` & `10/10`, `Rule of Three: 3/15`); DNS `1/5` -> `4/5` (**tuned dev set, not held out**) -> **`4/4`** (`dnsRecoveryUnseen.test.ts`, `Rule of Three: 3/4`); `10/10` unfamiliar refusals; and a **historical dev experiment (`0c1d390`, `docs/benchmark-results.md`, 9 synthetic cases, not a product feature):** **Rules Only:** `1/6` diagnoses, `3/3` refusals, `0/9` wrong confident (`0` failures in `9` cases only rules out a failure rate above ~`33%` by the rule of three; `5` false refusals, `4/9` cause match, `38 ok / 0 unverified`); **Google Gemini (gemini-3.5-flash-lite) Alone:** `6/6` diagnoses, `2/3` refusals, `0/9` wrong confident (`unseen-08`=`refuted_alternative`, `8/9` cause match, `24 ok / 0 unverified`); **Google Gemini (gemini-3.5-flash-lite) + Gate:** `6/6` diagnoses, `2/3` refusals, `1/9` wrong confident (`unseen-08`=`grounded`, `8/9` cause match, `25 ok / 0 unverified`; Bedrock `NOT_AUTHORIZED`) — *too few cases for any rate estimate; single run on synthetic cases that informed the rule pack; does not show that rules beat models*.
- **Cost (`2026-12-01`–`2026-12-31`):** **$0.00 at demo traffic (Cost Explorer estimate)** under Amplify Gen 3 Basic free tier; budget `opstrace-sentinel-monthly-5usd` is `$0.00` / `$5.00` (`$1`/`$3` actual, `$5` forecast alerts). Sampled `2026-12-30T23:15+05:30`: `production` Postgres uses **`9,831,667` bytes (~`9.38 MiB`)** of `1 GB` and **`2.79`** of `100` monthly BCU-hours (`2` connections). **Amazon Bedrock (`amazon.nova-micro-v1:0`) status:** behind `OPSTRACE_ENABLE_BEDROCK=true`, OFF in production (`$0.00`, `NOT_AUTHORIZED`, support case open; [`infra/bedrock-invocation-alarm.json`](../infra/bedrock-invocation-alarm.json) un-deployed). Cost rises past Basic ceilings (`100` BCU-hours, `1 GB` Postgres, `5` vCPU-hours / `400` GB-hours hosting) or if paid Bedrock inference runs.

## Known Limits, Field Notes & Next Steps

- **Limits:** No LLM in production (`1/5` snapshot recall). During development, Google Gemini (gemini-3.5-flash-lite) was called on 9 synthetic benchmark cases and a connectivity prompt with zero user or production data; the integration was removed. Validated `line_id` + `snippetHash` + shared terms do not prove truth (`survived != correct`; tags can be copied, and `ClientRead` / scans need human checks). Signed-in Postgres retains excerpts until **Delete session** / **Delete workspace** (`guest` uses `window.localStorage` + `/api/analyze`; `/verify` does `0` network/storage writes). Real-chat eval ([`real-model-kit.md`](evidence/real-model-kit.md)) is `pending`; [`pilot-protocol.md`](pilot-protocol.md) covers `n = 3–5` convenience participants (not a study). Nonce CSP and IAM scoping remain roadmap items.
- **Unedited Peer / Stranger Notes:**

[STRANGER TEST NOTES]

### What I Learned & What I Would Do Differently

[AUTHOR TO WRITE: Share your own lessons learned and what you would change from Day 1 — address these prompts:
1. What surprised you most when measuring `2/10` untuned pre-registered recall (`0/7` unseen classes), `1/5` inspected snapshot recall, or `0/4` frozen Held-Out v2 recall (`1/6` false reassurance on `hv2-02`)?
2. How would you change Day-1 order (writing human held-out logs before rules, verifying Bedrock account `NOT_AUTHORIZED` early, or checking Agent Toolkit MCP configuration upfront)?
3. What did refactoring from the initial trace-heavy dashboard to the centered workspace + `AnswerTrail` teach you about on-call UX?]
