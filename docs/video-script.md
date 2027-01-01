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
- **Visual:** Open `https://opstrace-sentinel.amplify.app` at `1280×720` showing **`auth-edge-prod: 19.2% of login requests are returning HTTP 504`**, body text **`You're the only engineer on call. Restarting the database is tempting. See what the evidence supports first.`**, the captured log panel (`lines to check`), the `Verify an AI answer` top-bar link, and **`Already asked an AI? Check its answer against your logs`**.
- **Narration:** *"Welcome to our entry for the AWS Amplify Your Ideas competition: OpsTrace Sentinel. At 3 a.m., nearly a fifth of login requests on auth-edge-prod are returning HTTP 504, and restarting the database is tempting. OpsTrace Sentinel runs today on simulated data with no active LLM in production, built to stop at missing evidence until cited lines support a cause."*

### 2. The 3 a.m. Story & Refusal (`0:20` – `1:05`)
- **Visual:** Click **`Open incident logs`**. On Step 2 (`Investigate`), point to `Refused — Missing Evidence` and click **`Restart DB pool`** to show `Not supported by cited evidence — restart avoided` (Postgres `active_conns=12/50`, `24.0%`). Click **`Continue to Add evidence`** -> **`Load healthy/noisy sample`** -> **`Run engine on combined logs`** (stays refused).
- **Narration:** *"No sign-up is required. In Investigate, it rules out healthy Postgres at 24% utilization and stops at missing evidence. Clicking Restart DB pool explains why cited metrics block touching Postgres, and testing the healthy noisy sample keeps the refusal in place."*

### 3. The Answer Trail & Centered Workspace (`1:05` – `1:45`)
- **Visual:** Click **`Load DNS timeout sample`**, run combined logs, and show Step 4 (`Verdict`): **`Likely cause, verify manually`** plus **`How this answer was reached`** (`AnswerTrail`). Click **`Skip story`** -> **`Example: Checkout 502`** -> expand **`Reasoning details`** -> **`Open Trace`** -> **`Audit Proof: Inject Bad Citation`** (line `999` stripped).
- **Narration:** *"Only when CoreDNS timeout lines for the failing host arrive in window does Step 4 upgrade—showing the six-step How this answer was reached trail. In the workspace, citations stay collapsed until expanded, and Audit Proof strips an injected line 999 fail-closed."*

### 4. Verify Mode — Deterministic Verifier (`1:45` – `2:10`) *(25-second segment)*
- **Visual:** Click **`Verify an AI answer`** in the top bar (or **`Already asked an AI? Check its answer against your logs`** on Step 1) -> `/verify`. Click **`Load sample log`**, point out client-side redaction (`redacted 2 emails, 2 IPs...`) and `[L#hash]` prompt preview, paste a prepared strict JSON test payload labeled **`synthetic output, not a real model`** containing one valid `[L2#...]` claim, one **fabricated citation** (`L99#deadbf`, stripped as `line_missing`), and a mutating `kubectl delete` command, then click **`Verify AI answer`**. Show **"What the model claimed vs. what survived"** (`1 supported · 1 stripped`, `1 allowed · 1 blocked`) and the `survived != correct` grounding disclaimer.
- **Narration:** *"Already asked an AI? Open Verify an AI answer at /verify—a browser-only verifier. It redacts emails, IPs, and tokens locally into line-tagged prompts. Pasting this synthetic output—not a real model—shows our gate stripping the fabricated L99 citation and blocking kubectl delete with zero network calls, while reminding engineers that surviving checks still do not prove the cause is correct."*

### 5. AWS Amplify Gen 3 Backend & Honest Limits (`2:10` – `2:40`)
- **Visual:** Open `/about` (Architecture, `/verify` zero-network disclosure, `Amplify Gen 3 Basic tier` cost breakdown), then `/benchmark` pausing on **`1/5` (`20%`)** snapshot recall, **`2/10`** untuned baseline (`0` wrong confident), **`Gate on real chat-model outputs`** (`pending`), and Bedrock OFF.
- **Narration:** *"Under the hood, OpsTrace Sentinel runs Next.js 16 on AWS Amplify Gen 3 in ap-southeast-2 with Managed Postgres Row Level Security, verified-email Better Auth, and $0.00 demo-traffic cost within Basic tier limits. Our limits stay visible: no LLM runs in production, unfamiliar recall is 1 out of 5 with zero wrong confident answers, and engineers verify citations before acting. Try OpsTrace Sentinel at opstrace-sentinel.amplify.app."*
