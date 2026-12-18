# OpsTrace Sentinel: An AI Incident Copilot That Refuses to Hallucinate at 3 AM

**Tags:** `#workplace-efficiency` `#aws-amplify` `#nextjs` `#sre` `#ai`  
**Live App:** https://opstrace-sentinel.amplify.app  
**Demo Video:** [DEMO_VIDEO_URL]  
**GitHub Repository:** https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel  

---

## The 3 AM Problem

It is 3:02 AM when Maya Patel, an on-call Site Reliability Engineer, gets paged for a `sev2` outage on `auth-edge-prod`: 19.2% of `/oauth/token` requests are failing with `504 Gateway Timeout`. Half-asleep and staring at four terminal tabs, Maya sees a warning from `auth-db-pool` in the stream. The fastest reflex in incident response is also the most dangerous one—restarting the database connection pool or rolling back a healthy service on a hunch. That reflex fixes nothing when the real bottleneck lives somewhere else, and it often makes customer impact worse.

Most AI incident assistants make this reflex worse, not better. Paste raw logs into a generic chat box and it will confidently synthesize a root cause, invent a line number that does not exist, and hand you a mitigation command you cannot safely run without re-reading every log file yourself.

---

## The "Aha" Moment

While building **OpsTrace Sentinel**, I realized that workplace efficiency during an outage is not about generating faster guesses—it is about **enforcing verifiable evidence before any mitigation is recommended**.

Instead of a single opaque chat response, OpsTrace runs a visible 5-stage **Reasoning Trace** (`Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan`) with per-stage latency and three structural guardrails:

1. **Fail-Closed Citation Validator (`src/lib/engine/validator.ts`)**: Before `POST /api/analyze` returns, every citation must resolve to a real document ID, a valid 1-based line range, and an exact normalized text match against the source file. Any citation that fails is stripped into `rejectedCitations`. If zero valid citations survive, OpsTrace overrides the verdict to `insufficient_evidence` rather than fabricating a root cause.
2. **Evidence-Computed Confidence Formula (`src/lib/engine/confidence.ts`)**: Confidence is never a canned constant. It is computed deterministically from verified source diversity (`0–3` categories across logs, runbooks, and telemetry), validated citation coverage, verification checks passed, and refutation penalties, with hard caps (`38%` for `insufficient_evidence`).
3. **Hypothesis Refutation (`auth-timeout-ambiguous`) & Interactive Audit Proof**: In our second built-in scenario, `auth-db-pool` is at `24.0%` utilization and Redis p99 is `1.8ms`—explicitly **refuting** DB or cache saturation while flagging missing `vpc-flow-logs`, `coredns-metrics`, and `idp-jwks-server-logs`. An **Audit Proof: Inject Bad Citation** toggle in the UI lets any reviewer inject a synthetic line-999 citation and watch the live validator catch and strip it (`1 citation rejected — fail-closed`).

---

## How It Was Built & What Broke

OpsTrace Sentinel is built with Next.js 16 (App Router), strict TypeScript, Tailwind CSS v4, and AWS Amplify Gen 2 (`Cognito`, `AppSync/DynamoDB`, `S3`, and `amplify.yml` SSR Hosting). To keep local demos effortless while supporting cloud persistence, auth, data, and storage sit behind a single `OpsTraceBackendService` interface (`src/lib/backend/interface.ts`), with `LocalMockBackendAdapter` and `AmplifyGen2BackendAdapter` implementations.

Not everything worked on the first try. After adding GitHub Actions CI and Vitest unit tests (`8/8` passing across validator, confidence math, both scenarios, and Correction of Errors Markdown export), CI failed at `npm ci` with `Missing: @opentelemetry/core@2.0.0 from lock file`. Tracing the tree showed an upstream packaging mismatch inside `@aws-amplify/data-construct@1.17.10`, which bundles `@opentelemetry/core@2.8.0` alongside `@opentelemetry/resources@2.0.0`. Switching CI and `amplify.yml` to `npm install --no-audit --no-fund` resolved the lockfile discrepancy and turned the GitHub Actions pipeline green.

---

## Real vs. Simulated Honesty

At submission time, the deterministic log/runbook parser, fail-closed citation validator, evidence-computed confidence engine, dual incident scenarios (`checkout-502` and `auth-timeout-ambiguous`), and Correction of Errors (`COE`) Markdown export all run **for real** locally on Next.js routes. In Local Demo Mode, workspaces, uploaded files, and sessions persist in-browser via `LocalMockBackendAdapter`. Switching to **AWS** activates `AmplifyGen2BackendAdapter` once `amplify_outputs.json` is provisioned via `npx ampx sandbox` or AWS Amplify Hosting (`ampx pipeline-deploy`), and an optional `OPENAI_API_KEY` enables LLM synthesis wrapped by the same fail-closed validator.

---

## Estimated Cost to Run

At hackathon and low-traffic demo scale, OpsTrace Sentinel runs at **$0/month**: Local Deterministic Mode requires zero external LLM API calls, and AWS Amplify Hosting SSR (`1,000` build minutes, `15 GB` served), Cognito (up to `50,000` MAUs), DynamoDB (`25 GB` always-free tier), and S3 (`5 GB`) all stay within AWS Free Tier limits.

---

## What I'd Do Differently Next

Next, I would adopt **AWS Amplify Gen 3** managed PostgreSQL and SQL migrations directly for structured incident timelines and full-text telemetry indexing, paired with an S3 event-triggered ingestion worker so CloudWatch and Envoy logs flow automatically into OpsTrace workspaces before the 3 AM page arrives.
