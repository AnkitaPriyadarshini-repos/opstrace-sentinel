# OpsTrace Sentinel — Under-3-Minute Demo Video Script (`2:35`)

**Live URL:** `https://opstrace-sentinel.amplify.app` · **Commit:** `2936aa1`  
**Viewport:** `1280×720` or `1440×900` pure-black desktop (`#000000`) · **Total Runtime:** `2:35`

---

## `0:00–0:20` — Hook & Pure-Black Welcome Screen
- **Screen:** Open `https://opstrace-sentinel.amplify.app` landing cleanly on **`What incident are we investigating?`** (centered composer with `+` attach button, **`Auth 504 Refusal`** card first, **`Checkout 502`** card second, collapsed **`More sample logs`** toggle, unclipped `Demo` pill top-right).
- **Narration:**
  > "It’s 3:02 AM, auth tokens are throwing 504s, and a typical AI copilot either guesses a fake root cause or tells you to restart a healthy database. This is OpsTrace Sentinel on AWS Amplify: it refuses to guess, hands you the exact read-only command to collect missing evidence, lets you paste the output inline, and only upgrades its verdict if the logs prove it."

---

## `0:20–1:35` — Headline Loop: `Auth 504 Refusal` → Noise Stays Refused → DNS Output Upgrades
- **Action:**
  1. Click **`Auth 504 Refusal`**. Show the top of the card (`Refused — Missing Evidence`, `WHAT'S MISSING` listing `vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs` cleanly without duplication, and `Ruled out:` DB `24%` & Redis `1.8ms` telemetry).
  2. Scroll slightly to show **`READ-ONLY DIAGNOSTIC COMMANDS`** (`dig +time=2 idp-jwks.internal`, `aws logs filter-log-events`, `curl -sS` probe with one-click **Copy**) and the inline **`Paste output to re-check`** box right below.
  3. Click **`Try noisy unrelated output`** → point out the badge stays **`Still Insufficient Evidence`** (noise/zero-count lines do not fool the gate).
  4. Click **`Try sample DNS timeout output`** → watch it re-run through `enforceGroundedOutput` and upgrade to **`Grounded with New Evidence`**, citing exact lines (`followup-evidence-*.log` · `L2`, `L3`) in `KEY EVIDENCE` and citation pills.
- **Narration:**
  > "Starting with Auth 504 Refusal: OpsTrace rules out Postgres at 24% and Redis at 1.8 milliseconds, halts at Refused — Missing Evidence, and gives read-only commands for the three missing signals. Paste noisy or negated metrics—Try noisy unrelated output—and it stays Still Insufficient Evidence. Now paste real CoreDNS timeout output: OpsTrace re-runs the full fail-closed guardrail, upgrades to Grounded with New Evidence, and cites the exact lines from the newly attached log."

---

## `1:35–2:15` — `Checkout 502`, Simulated Baselines & Live Audit Proof
- **Action:**
  1. Click **`New Session`** → click **`Checkout 502`**.
  2. Point out **`Likely cause (pattern match) — verify manually`**, `KEY EVIDENCE`, copyable rollback commands, click **`Baseline Check`** (`Simulated demo data` clearly labeled), and glance at the compact `⋯` menu (`Preview COE Report` / `Download .md` / `Send to Webhook...`).
  3. Click **`Show Trace`** → click **`Audit Proof: Inject Bad Citation`** (`1 citation rejected — fail-closed` for line `999`), then close Trace.
- **Narration:**
  > "When logs, runbooks, and telemetry agree—like Checkout 502—OpsTrace outputs Likely cause (pattern match) — verify manually, labels demo baselines honestly as Simulated demo data, and lets you test the fail-closed validator live by injecting a fake line 999."

---

## `2:15–2:35` — 15-Log Benchmark & Close
- **Screen:** Briefly flash the **`15-Log Benchmark Scorecard`** in GitHub `README.md` (or summarize on screen cleanly over `https://opstrace-sentinel.amplify.app`).
- **Narration:**
  > "Across our 15-log balanced benchmark—5 failures, 5 ambiguous symptom logs, and 5 healthy negated logs—OpsTrace hits 5/5 correct diagnoses, 10/10 correct refusals, 0 wrong confident answers, and 32/32 verified citations. Try it live at opstrace-sentinel.amplify.app."
