# OpsTrace Sentinel — Demo Video Script (Under 2:45)

- **Target Duration:** `2:40` (strictly under `2:45`)
- **Live URL:** `https://opstrace-sentinel.amplify.app`
- **Recording Setup:** Incognito browser at `1280×720`, bookmarks bar hidden, signed out (`Local` / guest mode active, no emails or AWS account IDs visible).

## Video Description (Copy-Paste First Line)

```text
#AWSAmplifyCompetition Built OpsTrace Sentinel for the AWS Amplify Your Ideas competition: a rule-based incident triage assistant running on simulated data on Next.js 16 and AWS Amplify Gen 3 (ap-southeast-2) with no active LLM in production, plus a browser-only deterministic verifier (/verify) for checking external AI answers against logs. It stops at insufficient_evidence when logs lack causal proof, enforces line_id + snippetHash citations, uses Postgres Row Level Security + Better Auth on Amplify Gen 3, and tells engineers what read-only checks to run next. Live app: https://opstrace-sentinel.amplify.app
```

---

## Shot List & Narration (`0:00` – `2:40`)

### 1. Screen 1 — Alert (`0:00` – `0:20`)
- **Visual:** Open `https://opstrace-sentinel.amplify.app` at `1280×720` showing `Step 1 of 4`, the `Simulated incident` chip, **`auth-edge-prod: 19.2% of login requests are returning HTTP 504`**, **`You're the only engineer on call. Restarting the database is tempting. See what the evidence supports first.`**, the **`Investigate`** button, `Use your own log`, and **`Already asked an AI? Check its answer`**.
- **Narration:** *"Welcome to our entry for the AWS Amplify Your Ideas competition: OpsTrace Sentinel. At 3 a.m., nearly a fifth of login requests on auth-edge-prod are returning HTTP 504, and restarting the database is tempting. OpsTrace Sentinel runs today on simulated data with no active LLM in production, walking you calmly from symptoms to verified log evidence."*

### 2. Screen 2 — Evidence (`0:20` – `0:50`)
- **Visual:** Click **`Investigate`**. On `Step 2 of 4` (**`Here's what the logs say`**), show the three highlighted **`Lines to check`** (`L4`, `L5`, `L7`), toggle **`Show all lines`**, and highlight **`Database pool normal`** and **`Cache healthy`** under **`Already ruled out`**.
- **Narration:** *"No sign-up is required. Evidence highlights the three timeout lines to check and shows Database pool normal and Cache healthy—already ruled out by the log metrics before anyone restarts Postgres."*

### 3. Screen 3 & 4 — Answer, `How did it decide?` & Report (`0:50` – `1:45`)
- **Visual:** Click **`See the answer`** (`Step 3 of 4`). Show **`Not enough evidence yet to name a cause`**, click a cited line chip to scroll/highlight the line, point to **`Safe next step`** (`dig +time=2 idp-jwks.internal`), click **`Try DNS timeout sample (simulated)`** -> **`Re-check with new logs`** (upgrades to **`Likely cause found — verify before acting`**), expand **`How did it decide?`** (5-stage trace, `How this answer was reached`, `/benchmark` & `/about#limits` links), then click **`Prepare report`** (`Step 4 of 4`: calm **`Report ready`** card, `Copy report` / `Download report (.md)`, **`Try another incident`**).
- **Narration:** *"Next, OpsTrace stops honestly at Not enough evidence yet, cites exact lines, and suggests one read-only DNS check. Only when CoreDNS timeout lines arrive does it upgrade to Likely cause found, with full 5-stage reasoning tucked inside How did it decide? before exporting a clean handoff report."*

### 4. Verify Mode — Deterministic Verifier (`1:45` – `2:10`) *(25-second segment)*
- **Visual:** Open **`More`** -> **`Verify an AI answer`** (or **`Already asked an AI? Check its answer`** on Step 1) -> `/verify`. Click **`Load sample log`**, show local redaction (`redacted 2 emails, 2 IPs...`) and `[L#hash]` prompt preview, paste a prepared strict JSON test payload labeled **`synthetic output, not a real model`** containing one valid `[L2#...]` claim, one **fabricated citation** (`L99#deadbf`, stripped as `line_missing`), and a mutating `kubectl delete` command, and click **`Verify AI answer`**. Show **"What the model claimed vs. what survived"** (`1 supported · 1 stripped`, `1 allowed · 1 blocked`) and `survived != correct`.
- **Narration:** *"Already asked an AI? Open Verify an AI answer from More—a browser-only verifier. It redacts emails, IPs, and tokens locally. Pasting this synthetic output—not a real model—strips the fabricated L99 citation and blocks kubectl delete with zero network calls, while warning that surviving checks still do not prove the cause is correct."*

### 5. AWS Amplify Gen 3 Backend & Honest Limits (`2:10` – `2:40`)
- **Visual:** Open `/about` (Architecture, `/verify` zero-network disclosure, `Amplify Gen 3 Basic tier` cost breakdown), then `/benchmark` pausing on **`1/5` (`20%`)** snapshot recall, **`2/10`** untuned baseline (`0` wrong confident), **`Gate on real chat-model outputs`** (`pending`), and Bedrock OFF.
- **Narration:** *"Under the hood, OpsTrace Sentinel runs Next.js 16 on AWS Amplify Gen 3 in ap-southeast-2 with Managed Postgres Row Level Security, verified-email Better Auth, and $0.00 demo-traffic cost within Basic tier limits. Our limits stay visible: no LLM runs in production, unfamiliar recall is 1 out of 5 with zero wrong confident answers, and engineers verify citations before acting. Try OpsTrace Sentinel at opstrace-sentinel.amplify.app."*
