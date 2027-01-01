# OpsTrace Sentinel — Demo Video Script (Under 2:45)

- **Target Duration:** `2:40` (strictly under `2:45`)
- **Live URL:** `https://opstrace-sentinel.amplify.app`
- **Recording Setup:** Incognito browser at `1280×720`, bookmarks bar hidden, signed out (`Demo` pill active, no emails or AWS account IDs visible).

## Video Description (Copy-Paste First Line)

```text
#AWSAmplifyCompetition Built OpsTrace Sentinel for the AWS Amplify Your Ideas competition: a rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (ap-southeast-2) with no active LLM in production, plus a browser-only deterministic verifier (/verify) for checking external AI answers against logs. It stops at insufficient_evidence when logs lack causal proof, enforces line_id + snippetHash citations, uses Postgres Row Level Security + Better Auth on Amplify Gen 3, and tells engineers what read-only checks to run next. Live app: https://opstrace-sentinel.amplify.app
```

---

## Shot List & Narration (`0:00` – `2:40`)

### 1. The Problem (`0:00` – `0:20`)
- **Visual:** Open `https://opstrace-sentinel.amplify.app` at `1280×720` showing `Logins are timing out. Don't guess.`, the `Simulated incident` badge, and the link below the primary button (`Already asked an AI? Check its answer against your logs`).
- **Narration:** *"Welcome to our entry for the AWS Amplify Your Ideas competition: OpsTrace Sentinel. Picture a 3 a.m. outage where logins return 504 errors and upstream identity logs are missing. Too often an AI sees Postgres mentioned in a partial bundle and tells you to restart a healthy database pool—making the outage worse. OpsTrace Sentinel runs today on simulated data with no active LLM in production, built to stop at missing evidence until cited lines support a cause."*

### 2. The 3 a.m. Story & Refusal (`0:20` – `1:05`)
- **Visual:** Click **`Start the 3 a.m. incident`**. On Step 2 (`Investigate`), point to `Refused — Missing Evidence` and click **`Restart DB pool`** to show `Not supported by cited evidence — restart avoided` (Postgres `active_conns=12/50`, `24.0%`). Click **`Continue to Add evidence`** -> **`Load healthy/noisy sample`** -> **`Run engine on combined logs`** (stays refused).
- **Narration:** *"No sign-up is required. In Investigate, it rules out healthy Postgres at 24% utilization and stops at missing evidence. Clicking Restart DB pool explains why cited metrics block touching Postgres, and testing the healthy noisy sample keeps the refusal in place."*

### 3. The Answer Trail & Centered Workspace (`1:05` – `1:45`)
- **Visual:** Click **`Load DNS timeout sample`**, run combined logs, and show Step 4 (`Verdict`): **`Likely cause, verify manually`** plus **`How this answer was reached`** (`AnswerTrail`). Click **`Skip story`** -> **`Example: Checkout 502`** -> expand **`Reasoning details`** -> **`Open Trace`** -> **`Audit Proof: Inject Bad Citation`** (line `999` stripped).
- **Narration:** *"Only when CoreDNS timeout lines for the failing host arrive in window does Step 4 upgrade—showing the six-step How this answer was reached trail. In the focused workspace, citations stay collapsed, and Audit Proof strips a synthetic line 999 fail-closed."*

### 4. Verify Mode — Deterministic Verifier (`1:45` – `2:10`) *(25-second segment)*
- **Visual:** Click **`Verify`** in the top bar (or **`Already asked an AI? Check its answer against your logs`** on Step 1) -> `/verify`. Click **`Load sample log`**, show the client-side redaction banner (`redacted 2 emails, 2 IPs...`) and `[L#hash]` prompt preview, paste a prepared strict JSON response containing one valid `[L2#...]` claim, one `[L4#...]` negated-line claim (`errors=0`), and a mutating `kubectl delete` command, and click **`Verify AI answer`**. Show **"What the model claimed vs. what survived"** (`1 supported · 1 stripped [negated_line]`, `1 allowed · 1 blocked`) and the grounding disclaimer.
- **Narration:** *"Already asked an external AI? Open Verify Mode, a browser-only deterministic verifier. It redacts emails, IPs, and tokens locally into tagged `[L#hash]` prompts, then verifies pasted JSON answers with zero network calls: stripping fake, negated, or copied-tag mismatched claims and blocking mutating commands—while warning that passing checks still does not prove the cause is correct."*

### 5. AWS Amplify Gen 3 Backend & Honest Limits (`2:10` – `2:40`)
- **Visual:** Open `/about` (Architecture, `/verify` zero-network disclosure, `Amplify Gen 3 Basic tier` free-tier breakdown), then `/benchmark` pausing on **`1/5` (`20%`)** snapshot recall, **`2/10`** untuned baseline (`0` wrong confident), **`Gate on real chat-model outputs`** (`pending`), and Bedrock OFF.
- **Narration:** *"Under the hood, OpsTrace Sentinel runs Next.js 16 on AWS Amplify Gen 3 in ap-southeast-2 with Managed Postgres Row Level Security, verified-email Better Auth, and $0.00 demo-traffic cost on the Basic free tier. Our limits stay visible: no LLM runs in production due to an account-level Bedrock hold, unfamiliar recall is 1 out of 5 with zero wrong confident answers, and humans stay in control before changing production. Try OpsTrace Sentinel at opstrace-sentinel.amplify.app."*
