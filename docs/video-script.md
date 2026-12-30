# OpsTrace Sentinel — Demo Video Script (Under 2:45)

- **Target Duration:** `2:40` (strictly under `2:45`)
- **Live URL:** `https://opstrace-sentinel.amplify.app`
- **Recording Setup:** Incognito browser at `1280×720`, bookmarks bar hidden, signed out (`Demo` pill active, no emails or AWS account IDs visible).

## Video Description (Copy-Paste First Line)

```text
#AWSAmplifyCompetition Built OpsTrace Sentinel for the AWS Amplify Your Ideas competition: a rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (ap-southeast-2) with no active LLM in production. It stops at insufficient_evidence when logs lack causal proof, enforces line_id + snippetHash citations, uses Postgres Row Level Security + Better Auth on Amplify Gen 3, and tells engineers what read-only checks to run next. Live app: https://opstrace-sentinel.amplify.app
```

---

## Shot List & Narration (`0:00` – `2:40`)

### 1. The Problem (`0:00` – `0:25`)
- **Visual:** Open `https://opstrace-sentinel.amplify.app` at `1280×720` showing the headline `Logins are timing out. Don't guess.` and the `Simulated incident` badge.
- **Narration:** *"Welcome to our entry for the AWS Amplify Your Ideas competition: OpsTrace Sentinel. Picture a 3 a.m. outage where logins return 504 errors and upstream identity logs are missing. Too often an assistant sees Postgres mentioned in a partial bundle and tells you to restart a healthy database pool—making the outage worse. OpsTrace Sentinel runs today as a deterministic, rule-based assistant on simulated data with no LLM configured in production, built to refuse until cited lines support a cause."*

### 2. The 3 a.m. Story (`0:25` – `0:45`)
- **Visual:** Hover briefly over the simulated PagerDuty / `JWKSFetchTimeout` log snippet, then click **`Start the 3 a.m. incident`**.
- **Narration:** *"No sign-up is required. Clicking Start the 3 a.m. incident feeds this simulated outage bundle into the deterministic analyzer and citation validator."*

### 3. The Refusal (`0:45` – `1:18`)
- **Visual:** On Step 2 (`Investigate`), point to `Refused — Missing Evidence` and the missing telemetry pills (`vpc-flow-logs`, `coredns-metrics`, `idp-jwks-server-logs`). Click **`Restart DB pool`** to reveal `Not supported by cited evidence — restart avoided` (Postgres `active_conns=12/50`, `24.0%`). Click **`Continue to Add evidence`**, click **`Load healthy/noisy sample`** (`Simulated sample data`), and click **`Run engine on combined logs`** to show it stays refused.
- **Narration:** *"In Investigate, it rules out healthy Postgres at 24% utilization and Redis, and stops at missing evidence. Clicking Restart DB pool explains why the cited metrics block touching Postgres. When we move to Add evidence and test the healthy noisy sample—labeled clearly as simulated sample data—the negation guard keeps the refusal in place."*

### 4. The Answer Trail & Centered Workspace (`1:18` – `1:55`)
- **Visual:** Go back to Step 3, click **`Load DNS timeout sample`**, click **`Run engine on combined logs`**, and show Step 4 (`Verdict`): **`Likely cause, verify manually`** plus the 6-step numbered **`How this answer was reached`** card (`AnswerTrail`). Then click **`Skip story`** to show the centered workspace (`What incident are we investigating?`), click **`Example: Checkout 502`**, and expand **`Reasoning details`** -> **`Open Trace`** -> click **`Audit Proof: Inject Bad Citation`** to show out-of-bounds line `999` stripped fail-closed.
- **Narration:** *"Only when CoreDNS timeout lines for the failing host arrive inside the incident window does Step 4 upgrade to Likely cause, verify manually—with a numbered How this answer was reached audit trail showing every file read, ruled-out cause, and citation check. Skipping the story opens the focused workspace, where citations and reasoning details stay collapsed until opened, and Audit Proof confirms that a synthetic line 999 gets stripped fail-closed."*

### 5. AWS Amplify Gen 3 Backend & Isolation (`1:55` – `2:20`)
- **Visual:** Open `/about` (`Architecture, Proof, Real Cost & Honest Limits`), scrolling across **System Architecture** and **Real Cost Breakdown**.
- **Narration:** *"Under the hood, OpsTrace Sentinel deploys Next.js 16 on AWS Amplify Gen 3 in ap-southeast-2 with Managed Postgres 16 Row Level Security, verified-email Better Auth with HttpOnly cookies, and exact backend CSP origins—verified end-to-end with two-user UI and Data API isolation tests. Month-to-date AWS cost measures $0.00 on the Amplify Gen 3 Basic free tier."*

### 6. Honest Limits (`2:20` – `2:40`)
- **Visual:** Click **`Scorecard`** -> `/benchmark`, pausing on the **`1/5` (`20%`)** snapshot recall and **`2/10`** untuned baseline with **`0` wrong confident answers**, plus the Bedrock OFF / `NOT_AUTHORIZED` disclosure.
- **Narration:** *"Finally, our limits are front and center: no LLM is active in production—Bedrock remains behind an off kill switch due to an account-level hold—so unfamiliar logs fail closed conservatively at 1 out of 5 recall on our snapshot and 2 out of 10 untuned, with zero wrong confident answers. Even with verified citations, humans stay in control before changing production. Try OpsTrace Sentinel at opstrace-sentinel.amplify.app."*
