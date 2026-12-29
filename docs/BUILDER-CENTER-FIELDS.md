# AWS Builder Center — Submission Form Fields Helper

Use this sheet when pasting **OpsTrace Sentinel** into the **AWS Builder Center "Amplify Your Ideas"** form. Replace every `[AUTHOR TO FILL]` / `[AUTHOR TO CONFIRM]` item prior to submitting.

---

## Form Fields

- **Project Title:** `OpsTrace Sentinel`
- **Tagline / Subtitle:** `An incident copilot that refuses to guess at 3 a.m.—validating every log citation and generating read-only checks before mutating production.`
- **Category Tag (Select One):** `#workplace-efficiency`
- **Live Public URL:** `https://opstrace-sentinel.amplify.app`
- **GitHub Repository URL:** `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel`
- **Demo Video URL (`< 3:00`):** `[AUTHOR TO FILL]` *(Follow [`docs/DEMO-SCRIPT.md`](DEMO-SCRIPT.md))*
- **Original, Previously Unpublished Confirmation:** `[AUTHOR TO CONFIRM: Confirm code and article have not been previously published outside this hackathon submission]`
- **AWS Agent Toolkit / Amplify Skill Proof Attachments:**
  - `[AUTHOR TO FILL: Upload screenshot of aws-amplify installed in AWS Agent Toolkit UI]` (`docs/aws-agent-toolkit-amplify-skill.png`)
  - `[AUTHOR TO FILL: Upload screenshot of AWS Amplify Gen 3 console overview in ap-southeast-2]` (`docs/amplify-gen3-console.png`)
  - Supporting CLI execution log in repo: [`docs/amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md)

---

## Short Summary (For Listing Card / Intro Box)

> OpsTrace Sentinel is a refusal-first incident triage workspace built with Next.js 16 and AWS Amplify Gen 3 (`ap-southeast-2`). Instead of guessing a risky database restart when 3 a.m. outage telemetry is incomplete, it numerically rules out healthy components, halts at `insufficient_evidence`, validates every claim against exact 1-based `line_id` + `snippetHash` digests, and outputs read-only diagnostic commands so engineers verify missing signals inline before changing production.

---

## Article / Long Description Source

- **Full Article Draft (`500+` verified words once `[AUTHOR TO WRITE: ...]` sections are completed):** [`docs/submission-article.md`](submission-article.md)
- **Word-Count Verification Command:** `node scripts/article-word-count.mjs docs/submission-article.md`
- **Placeholder Reminders Before Publishing Article:**
  - Fill all 3 `[AUTHOR TO WRITE: ...]` first-person sections (*"Aha" moment*, *Tip or community resource*, *What I learned & would do differently*).
  - Replace `[DEMO_VIDEO_URL]` and `PASTE_SCREENSHOT_1_URL` / `PASTE_SCREENSHOT_2_URL` / `PASTE_SCREENSHOT_3_URL`.
  - Complete or remove `[OPTIONAL_SRE_FEEDBACK: ...]`.

---

## Tech Stack & Cost Summary (Quick Copy)

- **Stack:** Next.js 16 App Router, TypeScript 5 (Strict), Tailwind CSS, AWS Amplify Gen 3 (Managed PostgreSQL 16 + Row Level Security, Better Auth, PostgREST Data API, `@aws-amplifygen3/adapter-nextjs`), Vitest (`141` tests across `22` suites), Playwright + `axe-core` (`0` critical / `0` serious violations).
- **Optional LLM Integration (Off in Production):** Amazon Bedrock (`amazon.nova-micro-v1:0`, `ap-southeast-2`) implemented behind kill switch `OPSTRACE_ENABLE_BEDROCK=false`, PII/secret redaction, rate limits (`5/hr` IP, `20/day` user, `200/day` global), read-only command allowlist, and fail-closed citation validation. Not invoked/benchmarked due to pending AWS account authorization.
- **Run Cost (`2026-12-01`–`2026-12-30`):** `$0.00 USD` MTD across AWS Cost Explorer under the AWS Amplify Gen 3 Basic free tier (`0.48485` prod / `1.7447` app BCU-hours vs `100` BCU-hour limit; `9.20 MiB` storage vs `1 GB` limit; `$5.00` AWS Budget alert active). Amazon Bedrock tokens bill separately if enabled.

---

## Author Credits / Team Info

- **Author Name:** `[AUTHOR TO FILL]`
- **AWS Builder Center Handle:** `[AUTHOR TO FILL]`
- **License:** MIT ([`LICENSE`](../LICENSE))
