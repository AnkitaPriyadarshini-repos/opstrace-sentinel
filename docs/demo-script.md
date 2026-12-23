# OpsTrace Sentinel — Demo Video Script (2:40)

**Target URL:** `https://opstrace-sentinel.amplify.app`  
**Viewport:** `1440×900` desktop dark mode · **Total Runtime:** `2:40`

---

## `0:00–0:20` — Hook: The 3 AM On-Call Problem
- **Screen:** Start directly on `https://opstrace-sentinel.amplify.app` showing the Swiss-grid landing view (`SIMULATED` / `LIVE` badge in the top bar, `Deterministic Incident Forensics.` heading, `01 / Checkout 502` and `02 / Auth 504` Scenario Grid cards, and System Guarantees bar). Do **not** tour `package.json` or talk about the tech stack.
- **Narration:**
  > "It’s 3:02 AM, you get paged for a production outage, and an AI chat box tells you to restart the database—citing a log line it just made up. During a SEV-1, hallucinated confidence is worse than no AI at all. This is OpsTrace Sentinel: an AI incident copilot that proves every claim against real log lines—and refuses to guess when evidence is missing."

---

## `0:20–1:10` — Scenario 1 (`checkout-502`): Live Trace, Sparkline, Citations & 98% Math
- **Action:**
  1. Click the **Checkout 502 & PgBouncer** (`SEV-1`) launch card right in the center panel.
  2. Watch the 5-stage Reasoning Trace (`Parse → Retrieve → Hypothesize → Verify → Mitigate`) stream sequentially with the live stopwatch.
  3. Point out the inline SVG **502 Error Rate** sparkline (`0.0% → 28.4%` right after the `v2.18.4 deploy` marker).
  4. Click a citation chip (e.g., `checkout-ingress-502.log:L4-6`) so the **Cited Source Excerpts** drawer opens, highlights the card, and scrolls it into view; click a second chip from `runbook-checkout-502-latency.md` or `telemetry-snapshot.json`.
  5. Click **Formula** in the Evidence Confidence bar to show the `98%` score breakdown (`0.40 diversity + 0.30 citations + 0.30 verification - 0.00 penalty`).
- **Narration:**
  > "First, let’s launch Checkout 502. Watch the 5-stage Reasoning Trace stream step by step—correlating the 28.4% error spike right after the v2.18.4 deploy, pulling the rollback runbook, and verifying that the external payment gateway is healthy. Every claim links to exact line numbers across logs, runbooks, and telemetry—click any chip and OpsTrace jumps straight to the highlighted source lines. And that 98% confidence score isn’t a made-up number: click Formula and you see the exact math across three distinct source types."

---

## `1:10–2:15` — Scenario 2 (`auth-timeout-ambiguous`): Refutation, Flat Baselines & Live Audit Proof
- **Action:**
  1. In the left sidebar under **Demo Scenarios**, select **Auth 504 (Refuted Hypothesis)** and click **Run Live Demo Incident**.
  2. Point out the flat emerald **DB Pool: 24%** and **Redis: 1.8ms** baseline sparklines below the `85%` saturation threshold, the red **REFUTED** badge on Stage 3, the amber **INSUFFICIENT** badges on Stages 4 & 5, the **Refuted Hypotheses (2)** + **Missing Evidence Gate** callouts, and the **33%** capped confidence score.
  3. Click **Audit Proof: Inject Bad Citation** in the Reasoning Trace bar to trigger the live guardrail banner (`1 citation rejected — fail-closed`).
- **Narration:**
  > "Now watch what happens when evidence is ambiguous. On this Auth 504 incident, intuition says the database pool or Redis stalled. OpsTrace checks the metrics, plots flat green baselines for DB Pool at 24% and Redis at 1.8 milliseconds, explicitly refutes both, and halts at Insufficient Evidence with confidence capped at 33%—listing the exact missing VPC, CoreDNS, and IdP logs instead of recommending a blind restart. Better yet, click Audit Proof: Inject Bad Citation—it injects a synthetic line 999 into the pipeline, and our fail-closed validator catches and strips it live."

---

## `2:15–2:40` — Sample Logs, In-App COE Preview, Webhook Dispatch & Close
- **Action:**
  1. Point to the 3 one-click **Sample logs** chips (`K8s OOMKilled`, `Lambda Timeout`, `Envoy 502 UC`) above the composer (optionally click **K8s OOMKilled** for a 3-second custom log trace).
  2. Click **Preview COE** in the chat header to show the live Markdown modal (**Copy Markdown** / **Download .md**) alongside **Export COE** and **Send COE to Webhook** for Slack/Discord/Telegram dispatch.
  3. Close cleanly on `https://opstrace-sentinel.amplify.app` and mention the GitHub repo.
- **Narration:**
  > "With one click on Export COE, OpsTrace generates a structured Correction of Errors report—complete with verified line ranges, refuted hypotheses, and Five Whys action items—ready for post-incident review. Try OpsTrace Sentinel live at opstrace-sentinel.amplify.app or inspect the full test suite and architecture on GitHub."
