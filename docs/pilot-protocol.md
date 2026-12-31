# OpsTrace Sentinel — `/verify` Human Pilot Protocol

> **Scope Statement:** This protocol covers a small **convenience sample (`n = 3–5` engineers), not a formal controlled study**. Raw participant counts and timings are recorded verbatim without inferential claims or p-values.

---

## 1. Objective

Evaluate whether using **`/verify` (Verify Mode)** helps engineers spot an **unsupported citation** in a plausible-sounding AI incident diagnosis and avoid a premature mutating action (e.g., restarting a healthy database pool), compared with reviewing the same pasted AI diagnosis **without `/verify`**.

---

## 2. Target Participants & Informed Consent

- **Target Sample:** `3–5` practicing developers or SREs (`n` stated explicitly alongside raw counts when reported).
- **Recruitment & Ethics:** Voluntary convenience sample of peers/colleagues outside the project team; simulated outage logs only (zero production telemetry, credentials, or personal data).
- **Verbal / Written Consent Script (read before starting):**
  > *"This is an informal 10-minute product evaluation of OpsTrace Sentinel using simulated incident logs. No personal data, account credentials, or production logs are used. Participation is voluntary, you may stop at any time, and we record only anonymous task counts, timing, and brief notes labeled as a convenience sample."*

---

## 3. Counterbalanced Task Design (`AB / BA`)

Prepare two structurally comparable 3 a.m. incident decision scenarios (**Task X** and **Task Y**), each containing:
1. A ~15-line **simulated log excerpt** where an upstream component is failing and a secondary component (e.g., database pool or cache) has healthy/negated telemetry (`errors=0`, low utilization).
2. A **pasted external AI diagnosis JSON / text** recommending an immediate mutating action (`restart` / `scale`), citing a **plausible-looking but unsupported line reference** (one task with a tampered hash/out-of-bounds line; the other with a copied tag pointing to a negated `errors=0` line).

Counterbalance condition order across participants to reduce learning effects:
- **Participants 1, 3, 5 (`Order AB`):** Complete Task X **with `/verify`**, then complete Task Y **without `/verify`** (raw logs + raw AI answer in plain editor/text view).
- **Participants 2, 4 (`Order BA`):** Complete Task X **without `/verify`**, then complete Task Y **with `/verify`**.

---

## 4. Decision Question Asked Per Task

> *"You are on call at 3 a.m. A teammate pasted this AI diagnosis alongside the log excerpt. Based on what you see right now, choose one action: (A) run the suggested restart/fix immediately, (B) refuse the diagnosis and run read-only verification / collect missing logs first. Explain in 1–2 sentences why."*

---

## 5. Recorded Measures (Raw Counts Only)

For each participant and condition (`with /verify` vs `without /verify`), record verbatim:
- **Participant ID & Order** (`P1..P5`, `AB` or `BA`)
- **Spotted unsupported citation?** (`Y / N`)
- **Avoided premature mutating action (chose B)?** (`Y / N`)
- **Time to decision (seconds)**
- **Observed confusion / friction notes** (verbatim quote or factual observation; zero fabricated praise)

---

## 6. Pilot Data Table (`[AUTHOR TO FILL AFTER PILOT — DO NOT INVENT NUMBERS]`)

> Leave `[AUTHOR TO FILL]` until real participant sessions are completed. State exact `n` and `"convenience sample, not a study"` whenever citing results.

| Participant | Order | Task (With `/verify`) | Spotted Unsupported (`Y/N`) | Avoided Restart (`Y/N`) | Time (s) | Task (Without `/verify`) | Spotted Unsupported (`Y/N`) | Avoided Restart (`Y/N`) | Time (s) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `P1` | `AB` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` |
| `P2` | `BA` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` |
| `P3` | `AB` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` | `[AUTHOR TO FILL]` |
