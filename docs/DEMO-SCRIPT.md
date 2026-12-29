# OpsTrace Sentinel — Under-3-Minute Demo Video Script (`2:45`)

- **Target Runtime:** `2:45` (`<= 3:00` hard cap)
- **Live URL:** `https://opstrace-sentinel.amplify.app`
- **Resolution:** `1280×720` (clean browser window, bookmarks bar hidden, dev tools closed)

---

## Pre-Recording Checklist

- [ ] Open an **incognito Chrome window** at `1280×720` (`https://opstrace-sentinel.amplify.app`) so history/workspace starts in the default guest state.
- [ ] Warm up the Amplify backend 15 seconds before recording (`curl -sS https://opstrace-sentinel.amplify.app/api/health`).
- [ ] Keep **Local** mode active (zero sign-in banners or emails exposed; never open Gmail, AWS billing pages, or `.env.local` on camera).
- [ ] Confirm screen capture does **not** display your AWS account ID, email address, or local secrets.
- [ ] Verify microphone level cleanly on a 5-second test clip.

---

## Timed Shot List & Narration (`0:00` – `2:45`)

### Shot 1 (`0:00` – `0:20`) · The Problem & Refusal-First Hero
- **On-Screen Action:** Land on `https://opstrace-sentinel.amplify.app` (`Logins are timing out. Don't guess.`). Point briefly at the PagerDuty/JWT snippet, then click **`Start the 3 a.m. incident`**.
- **Caption Overlay:** `Refusal-first incident copilot · Zero login guest demo`
- **Narration:** *"At 3 a.m., login tokens fail with 504 errors and upstream identity logs are missing. Most AI assistants look at the partial logs and guess a risky fix anyway. OpsTrace Sentinel refuses to guess until the cited telemetry actually proves a cause."*

### Shot 2 (`0:20` – `0:50`) · Step 2 (`Investigate`): Rule Out Healthy Pools & Block Bad Action
- **On-Screen Action:** On Step 2 (`Investigate`), point to the refuted Postgres (`active_conns=12/50`, `24.0%`) and Redis (`p99=1.8ms`) findings and the `insufficient_evidence` status. Click **`Restart DB pool`** to trigger its inline explanation of why current evidence does not support restarting Postgres.
- **Caption Overlay:** `Step 2: DB at 24% & Redis healthy -> Restart DB pool BLOCKED`
- **Narration:** *"Here in Investigate, it checks the uploaded metrics mathematically—database connections are only at 24%, Redis is healthy—and stops at insufficient evidence. Clicking 'Restart DB pool' explicitly explains why current telemetry does not support touching the database."*

### Shot 3 (`0:50` – `1:30`) · Step 3 (`Add evidence`) -> Step 4 (`Verdict`): Reject Noise, Upgrade Only on Proof
- **On-Screen Action:** Advance to Step 3 (`Add evidence`). Point to the read-only `dig` / diagnostic command and click the **`Simulated sample data`** healthy/noisy sample first -> run check and show it stays `insufficient_evidence`. Next, click the **`Simulated sample data`** DNS timeout sample -> run check and move to Step 4 (`Verdict`), showing the upgrade to **`Likely cause, verify manually`** with cited CoreDNS timeout lines and the `Simulated demo data` label where applicable. Advance briefly to Step 5 (`Report`) showing exportable COE Markdown.
- **Caption Overlay:** `Simulated sample data · Healthy noise stays refused -> DNS timeout upgrades to "Likely cause, verify manually"`
- **Narration:** *"Next, OpsTrace gives the exact read-only DNS command to run. If we feed healthy or zero-count noise using the simulated sample data, the negation filter keeps the verdict refused. Only when real CoreDNS timeout lines for the affected host and time window arrive does Step 4 upgrade to 'Likely cause, verify manually' with exact line citations."*

### Shot 4 (`1:30` – `2:00`) · Synthetic Citation Gate Proof (`Reasoning Trace`)
- **On-Screen Action:** Exit/complete story to open a trace (`Skip story` or `Checkout 502 (PgBouncer)`), open **Reasoning Trace**, and click **`Audit Proof: Inject Bad Citation`**. Show line `999` stripped fail-closed and dropped to blocked/unverified.
- **Caption Overlay:** `Synthetic model output, not Bedrock — out-of-bounds line 999 stripped fail-closed`
- **Narration:** *"To show the gatekeeper working under synthetic bad output—not live Bedrock, which stays off in production—Audit Proof injects an out-of-bounds citation for line 999. The deterministic validator catches the mismatch against `line_id` and `snippetHash` and strips it before anything reaches production."*

### Shot 5 (`2:00` – `2:25`) · Scorecard (`/benchmark`) — Honest Untuned Baseline First
- **On-Screen Action:** Click **`Benchmark`** in the top bar (`/benchmark`). Scroll past the top summary directly to the **untuned `2/10` pre-registered baseline (`0/7` unseen classes, `0` wrong confident answers)**, briefly point to the **Held-Out v2** empty stub and **Dev Set v3 / v3.1 (`coverage, not generalization`)** below it, and mention the `0c1d390` 3-way run (`gemini-3.5-flash-lite`, zero Bedrock figures).
- **Caption Overlay:** `Untuned baseline: 2/10 recall, 0 wrong confident answers · Held-Out v2 pending · 141/141 tests`
- **Narration:** *"On `/benchmark`, we lead with our untuned pre-registered baseline: 2 out of 10 recall and 0 of 7 on unseen classes, with zero wrong confident answers. Held-Out v2 stays an empty stub awaiting independent author cases, clearly separated from our tuned v3.1 coverage set—all backed by 141 passing Vitest tests."*

### Shot 6 (`2:25` – `2:45`) · Security, AWS Amplify Gen 3, Real Cost & Honest Limits (`/about`)
- **On-Screen Action:** Click **`About`** (`/about`). Hover/scroll smoothly over **System Architecture** (Amplify Gen 3 Postgres RLS, `HttpOnly` auth, SSRF guard, read-only command allowlist), **Real Cost Breakdown** (`$0.00` MTD on Amplify Gen 3 Basic free tier; optional Bedrock billed separately), and **Honest Known Limits** (`valid citation != causal proof`, IAM least-privilege & nonce CSP roadmap).
- **Caption Overlay:** `Amplify Gen 3 (ap-southeast-2) · $0.00 MTD Basic Free Tier · Verify manually before acting`
- **Narration:** *"OpsTrace runs on AWS Amplify Gen 3 with per-user Postgres Row Level Security, HttpOnly session cookies, and CSP/SSRF guards—measured at $0.00 month-to-date on the Amplify Gen 3 Basic free tier, with Bedrock disabled by default behind a kill switch. Even with verified citations, humans remain the final check before changing production. Try it at opstrace-sentinel.amplify.app."*
