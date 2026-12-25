# OpsTrace Sentinel — Under-3-Minute Demo Video Script (`2:35`)

**Live URL:** `https://opstrace-sentinel.amplify.app`  
**Viewport:** `1280×800` or `1440×900` desktop (`#000000` pure-black workspace) · **Total Runtime:** `2:35`

---

## `0:00–0:20` — Hook: The 3 AM Problem & Pure-Black Triage Welcome
- **Screen:** Start directly on `https://opstrace-sentinel.amplify.app` (`What incident are we investigating?` centered composer with `+` attach button, `Auth 504 Refusal` card first, `Checkout 502` card second, and `K8s OOMKilled` / `Lambda Timeout` / `Envoy 502 UC` pills). Do **not** show `package.json` or talk about frameworks.
- **Narration:**
  > "It’s 3:02 AM, you get paged for a 504 outage, and a typical AI chat box invents a root cause—or tells you to restart a database that’s completely healthy. This is OpsTrace Sentinel: an AI incident copilot built on Next.js and AWS Amplify that verifies every claim against exact line numbers and refuses to guess when evidence is missing."

---

## `0:20–1:25` — Refusal First (`Auth 504 Refusal`): Disproving False Leads & Inspecting Proof
- **Action:**
  1. Click **Auth 504 Refusal** right below the composer (`auth-edge-prod`).
  2. Scroll to the top of the card to show the amber **`Refused — Missing Evidence`** pill, `33% confidence` score, plain-English headline, and **`What's Missing`** bullets (`vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs`).
  3. Click citation badge **`[1] auth-gateway-timeout.log · L4–4`** (or **`[4]`**) to reveal the inline excerpt preview right inside the card without jumping away, then click **`Open in Sources →`** to open the **Cited Source Excerpts** drawer (`line_id` + `snippetHash`).
  4. Click **`Baseline Check`** in the bottom chip row to expand the flat emerald baselines (**DB Pool: 24% · Redis: 1.8ms**) and **`BLOCKED — Missing Evidence`**.
  5. Click **`Reasoning Trace`** -> **`Audit Proof: Inject Bad Citation`** to trigger the live guardrail banner (`1 citation rejected — fail-closed` for synthetic line `999`), then close the Trace panel.
- **Narration:**
  > "First, let’s run Auth 504 Refusal. OpsTrace parses the uploaded telemetry, computes that Postgres is at 24% pool utilization and Redis is responding in 1.8 milliseconds, rules both out, and halts honestly at Refused — Missing Evidence with a 33% confidence cap—no blind restart commands. Hover or click any citation pill to preview exact log lines in place, expand Baseline Check to see why promotion is blocked, or open Reasoning Trace and click Audit Proof: Inject Bad Citation to watch our fail-closed validator strip a synthetic line 999 live."

---

## `1:25–2:10` — Grounded Incident (`Checkout 502`) & Exportable COE
- **Action:**
  1. Click **`New Session`** in the sub-header, then click **`Checkout 502`**.
  2. Highlight **`Verified Root Cause`** (`98% confidence`), crisp **`Key Evidence`** bullets (`PR #4821` unindexed scan on `order_audit_events`, PgBouncer `148 waiting`, healthy `payment-gateway`), and the copyable **`Recommended Next Step`** rollback/SQL block.
  3. Click **`Context & Dependency Path`** chip (shows `envoy-ingress -> checkout-api v2.18.4 -> pgbouncer -> checkout_primary DB`) and **`Baseline Check`** chip (pointing out the explicit **`Simulated demo data`** label on the `0`, `< 0.2%`, `~42ms` recovery check).
  4. Click **`Export Report`** → **`Preview COE Report`** (show **`Copy Markdown`** / **`Download .md`** / **`Send to Webhook...`**), then close with `Esc`.
- **Narration:**
  > "When logs, runbooks, and telemetry corroborate each other—as in Checkout 502—OpsTrace switches cleanly to Verified Root Cause at 98% confidence, surfacing the exact rollback commands, dependency path, and clearly labeled simulated baseline check. And with one click on Export Report, you get a complete Correction of Errors report or webhook dispatch."

---

## `2:10–2:35` — Custom Raw Log Paste / Symptom Refusal & Close
- **Action:**
  1. Click **`New Session`** and click **`Lambda Timeout`** (or paste a multi-line log directly into the composer / attach via **`+`**) to show how OpsTrace separates a bare timeout symptom (`Hold / Refused — Insufficient Evidence`) from a proven root cause rather than guessing VPC NAT drops.
  2. End cleanly on `https://opstrace-sentinel.amplify.app`.
- **Narration:**
  > "You can also drop `.log` or `.json` files straight into the composer, paste raw logs directly, or test custom samples like Lambda Timeout—where OpsTrace recognizes the 30-second timeout symptom but refuses to invent a VPC NAT root cause without flow logs. Try it live at opstrace-sentinel.amplify.app."
