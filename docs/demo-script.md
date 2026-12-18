# OpsTrace Sentinel — Demo Video Script (2:40)

**Target URL:** `https://opstrace-sentinel.amplify.app` (or `http://localhost:3000` fallback)  
**Viewport:** `1440×900` desktop dark mode · **Total Runtime:** `2:40`

---

## `0:00–0:20` — Hook: The 3 AM On-Call Problem
- **Screen:** Start directly on the OpsTrace Sentinel dashboard (sidebar + empty Incident Copilot + Reasoning Trace skeleton). Do **not** tour `package.json` or talk about the tech stack.
- **Narration:**
  > "It’s 3:02 AM, you get paged for a production outage, and an AI chat box tells you to restart the database—citing a log line it just made up. During a SEV-1, hallucinated confidence is worse than no AI at all. This is OpsTrace Sentinel: an AI incident copilot that proves every claim against real log lines—and refuses to guess when evidence is missing."

---

## `0:20–1:10` — Scenario 1 (`checkout-502`): Live Trace, Grounded Citations & 98% Breakdown
- **Action:**
  1. Ensure **Checkout 502 & PgBouncer** (`SEV-1`) is selected in the left sidebar and click **Run Live Demo Incident**.
  2. Let the 5-stage Reasoning Trace stream sequentially (`Log Parsing → Runbook Retrieval → Root Cause Hypothesis → Verification Check → Actionable Mitigation Plan`) while the live stopwatch ticks.
  3. Click a citation chip (e.g., `checkout-ingress-502.log:L4-6`) so the **Cited Source Excerpts** drawer opens, highlights the card, and scrolls it into view; click a second chip from `runbook-checkout-502-latency.md` or `telemetry-snapshot.json`.
  4. Click **Formula** in the Evidence Confidence bar to show the `98%` score math (`0.40 diversity + 0.30 citations + 0.30 verification - 0.00 penalty`).
- **Narration:**
  > "First, let’s run a Checkout 502 outage. Watch the 5-stage Reasoning Trace stream step by step—parsing Envoy 502s and PgBouncer saturation, pulling the rollback runbook, and verifying that the external payment gateway is healthy. Every claim links to exact line numbers across logs, runbooks, and telemetry—click any chip and OpsTrace jumps straight to the highlighted source lines. And that 98% confidence score isn’t a made-up number: click Formula and you see the exact math across three distinct source types."

---

## `1:10–2:15` — Scenario 2 (`auth-timeout-ambiguous`): Refutation, Capped Confidence & Live Audit Proof
- **Action:**
  1. In the left sidebar under **Demo Scenarios**, select **Auth 504 (Refuted Hypothesis)** and click **Run Live Demo Incident**.
  2. Point out the red **REFUTED** badge on Stage 3 (`Root Cause Hypothesis`), the amber **INSUFFICIENT** badges on Stages 4 & 5, the **Refuted Hypotheses (2)** + **Missing Evidence Gate** callouts, and the **33%** capped confidence score.
  3. Click **Audit Proof: Inject Bad Citation** in the Reasoning Trace bar to trigger the live guardrail banner (`1 citation rejected — fail-closed`).
- **Narration:**
  > "Now watch what happens when evidence is ambiguous. On this Auth 504 incident, intuition says the database pool or Redis stalled. OpsTrace checks the metrics, explicitly refutes both—DB pool is at 24%, Redis is 1.8 milliseconds—and halts at Insufficient Evidence with confidence capped at 33%, listing the exact missing VPC, CoreDNS, and IdP logs instead of recommending a blind restart. Better yet, click Audit Proof: Inject Bad Citation—it injects a synthetic line 999 into the pipeline, and our fail-closed validator catches and strips it live."

---

## `2:15–2:40` — COE Export & Close
- **Action:**
  1. Click **Export COE (.md)** in the chat header to download the Correction of Errors Markdown file, and briefly open/preview the downloaded `.md` file showing Root Cause (`Status: Insufficient Evidence`), Verified Evidence, Refuted Hypotheses, and Five Whys + Action Items.
  2. Switch back to the live app URL and show the GitHub repository link.
- **Narration:**
  > "With one click on Export COE, OpsTrace generates a structured Correction of Errors report—complete with verified line ranges, refuted hypotheses, and Five Whys action items—ready for post-incident review. Try OpsTrace Sentinel live at the Amplify URL below or inspect the full test suite and architecture on GitHub."
