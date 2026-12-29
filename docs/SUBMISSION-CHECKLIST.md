# AWS Builder Center "Amplify Your Ideas" — Submission Audit Checklist

- **Category Tag:** `#workplace-efficiency`
- **Deadline:** January 15, 2027 · 11:59 PM PST
- **Branch:** `submission` (branched cleanly from `main` @ `e70eb85`, local only — unpushed)
- **Live Public URL:** `https://opstrace-sentinel.amplify.app`
- **GitHub Repo:** `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel` (public)

---

## Strict 8-Requirement Audit (`DONE` / `PARTIAL` / `MISSING`)

| # | Hackathon Requirement | Status | Repo Paths / Live URLs | Strict Verification & Honest Gap |
| --- | --- | --- | --- | --- |
| **1** | **Proof the Amplify skill was installed in the AWS Agent Toolkit and used to build the app** | **`PARTIAL`** | [`docs/amplify-gen3-provisioning-log.md`](amplify-gen3-provisioning-log.md) (`L1–L275`), [`amplify.jsonc`](../amplify.jsonc), [`migrations/20261229044834_create_opstrace_tables.sql`](../migrations/20261229044834_create_opstrace_tables.sql) | **Verified:** `aws-amplify` v3 is installed at `C:\Users\ankit\.agents\skills\aws-amplify\SKILL.md`, loaded across `19` transcript skill/reference reads (`L3164–L5754`), and executed via `aws amplifygen3` (`local init`, `local migration create`, `env edit`, `deploy`, `app get`, `migration list`, `backend info`). **Gap:** `C:\Users\ankit\.gemini\config\plugins\` has no AWS Agent Toolkit plugin, and CLI logs prove usage rather than a UI screenshot proving installation in AWS Agent Toolkit. Capture `[SCREENSHOT PLACEHOLDER: AWS Agent Toolkit installed-skill proof]` and `[SCREENSHOT PLACEHOLDER: AWS Amplify Console overview]` from a fresh read-only skill run. |
| **2** | **Web app deployed on AWS Amplify within the free tier** | **`DONE`** | [`amplify.jsonc`](../amplify.jsonc), [`amplify-gen3/schema.sql`](../amplify-gen3/schema.sql), [`docs/COST-REPORT.md`](COST-REPORT.md), `https://opstrace-sentinel.amplify.app/api/health` | Deployed on **AWS Amplify Gen 3** (`ap-southeast-2`, Basic tier `$0/mo`). Verified MTD Cost Explorer (`2026-12-01`..`2026-12-30`): `$0.00 USD`. Production DB (`2026-12-29T18:25+05:30`): `0.48485` BCU-hrs (`1.7447` app total) vs `100` BCU-hrs/backend limit; `9,651,443` bytes (~`9.20 MiB`) vs `1 GB`/backend limit. Amazon Bedrock is **OFF**. |
| **3** | **Live public URL** | **`DONE`** | `https://opstrace-sentinel.amplify.app`, `/benchmark`, `/about`, `/api/health` | Reachable without login in guest demo mode (`LocalMockBackendAdapter`); SSR routes (`/`, `/benchmark`, `/about`) verified `HTTP 200`; AWS mode uses Amplify Gen 3 Better Auth + Postgres RLS. |
| **4** | **GitHub repo with a README** | **`PARTIAL`** | `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel`, [`README.md`](../README.md), [`LICENSE`](../LICENSE) | Repo is `PUBLIC` under MIT [`LICENSE`](../LICENSE). [`README.md`](../README.md) is cleaned (console/preview/backend URLs and missing file paths removed) and verified end-to-end in a clean clone (`npm install`, `.env.local` setup, `typecheck`, `lint`, `test`, `eval`, `build`, `dev`), but remains on local branch `submission` (unpushed to `main` pending author review). |
| **5** | **Demo video under 3 minutes** | **`MISSING`** | [`docs/DEMO-SCRIPT.md`](DEMO-SCRIPT.md) | Timed `2:45` script and pre-recording checklist complete; video has not been recorded yet (`[DEMO_VIDEO_URL]`). |
| **6** | **Article of 500+ words covering overview, problem, "aha" moment, tip/resource, lessons learned, and run cost** | **`PARTIAL`** | [`docs/submission-article.md`](submission-article.md), [`scripts/article-word-count.mjs`](../scripts/article-word-count.mjs) | Restructured around the 4 scoring criteria and tightened (`1,605` total words / `1,367` words excluding placeholders / `1,328` prose words excluding URLs & markdown; unconfirmed `[OPTIONAL_SRE_FEEDBACK]` removed). Author must fill the 3 `[AUTHOR TO WRITE: ...]` prompts, `[DEMO_VIDEO_URL]`, and `PASTE_SCREENSHOT_1_URL`..`3` before publishing. |
| **7** | **One category tag (`#workplace-efficiency`)** | **`DONE`** | [`docs/submission-article.md`](submission-article.md), [`docs/BUILDER-CENTER-FIELDS.md`](BUILDER-CENTER-FIELDS.md) | Primary tag `#workplace-efficiency` documented cleanly. |
| **8** | **Original, previously unpublished work** | **`PARTIAL`** | `AnkitaPriyadarshini-repos/opstrace-sentinel` git history (`main`) | Original repo code and unpublished Builder Center draft; `[AUTHOR TO CONFIRM]` prior non-publication when submitting. |

---

## Remaining Author Actions Before Submitting

1. **Agent Toolkit Proof:** Run the read-only production health/restore/logging inspection via `aws-amplify` and capture both screenshots (`[SCREENSHOT PLACEHOLDER: AWS Agent Toolkit installed-skill proof]` + console overview, zero secrets/account IDs).
2. **Article First-Person Sections & Media:** Fill all `3` `[AUTHOR TO WRITE: ...]` blocks in [`docs/submission-article.md`](submission-article.md) and replace `[DEMO_VIDEO_URL]` + `PASTE_SCREENSHOT_1_URL`..`3`.
3. **Demo Video (`< 3:00`):** Record using [`docs/DEMO-SCRIPT.md`](DEMO-SCRIPT.md) and paste public link into [`docs/submission-article.md`](submission-article.md) and [`docs/BUILDER-CENTER-FIELDS.md`](BUILDER-CENTER-FIELDS.md).
4. **Builder Center Form & Git Publish:** Complete `[AUTHOR TO FILL]` / `[AUTHOR TO CONFIRM]` items in [`docs/BUILDER-CENTER-FIELDS.md`](BUILDER-CENTER-FIELDS.md) and merge/push `submission` to `main` once ready.
