# Link & Public Reachability Check (`README.md` + `docs/*.md`)

Checked on branch `submission` against live HTTPS endpoints (`Invoke-WebRequest`) and local filesystem paths.

---

## 1. Live Public URLs (`HTTP 200` Verified)

| URL | Status | Public Judge Access? | Notes |
| --- | --- | --- | --- |
| `https://opstrace-sentinel.amplify.app` | `HTTP 200` | Yes | Production app |
| `https://opstrace-sentinel.amplify.app/benchmark` | `HTTP 200` | Yes | Evaluation scorecard |
| `https://opstrace-sentinel.amplify.app/about` | `HTTP 200` | Yes | Architecture, cost & honest limits |
| `https://opstrace-sentinel.amplify.app/api/health` | `HTTP 200` | Yes | Health JSON (no secrets returned) |
| `https://preview-k4lg--opstrace-sentinel.amplify.app` | `HTTP 200` | Yes | Preview environment |
| `https://preview-k4lg--opstrace-sentinel.amplify.app/api/health` | `HTTP 200` | Yes | Preview health JSON |
| `https://w7brbrp400--opstrace-sentinel.amplify.app` | `HTTP 200` | Yes | Historical preview deployment URL cited in provisioning log |
| `https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/health` | `HTTP 200` | Yes | Preview Gen 3 backend health endpoint |
| `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel` | `HTTP 200` | Yes (`PUBLIC`) | Source repository |
| `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel.git` | `HTTP 200` | Yes (`PUBLIC`) | Clone URL |
| `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml` | `HTTP 200` | Yes | CI workflow |
| `https://github.com/AnkitaPriyadarshini-repos/opstrace-sentinel/actions/workflows/ci.yml/badge.svg` | `HTTP 200` | Yes | CI status badge |
| `https://img.shields.io/badge/*` (`4` badges in `README.md`) | `HTTP 200` | Yes | Static Shields.io badges |

---

## 2. Authenticated / Non-Public / Restricted Endpoints

| URL | Status | Flag / Explanation |
| --- | --- | --- |
| `https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/auth/get-session` | `HTTP 401` | Expected without `apikey` publishable header |
| `https://source-upload-918e94--opstrace-sentinel.backend.amplify.app/rest/workspaces` | `HTTP 401` | Expected — PostgREST blocks unauthenticated access (`42501` RLS/grants) |
| `https://ap-southeast-2.console.aws.amazon.com/amplifygen3/apps/opstrace-sentinel/...` (`3` URLs) | `HTTP 200` (signin gate) | **Not public:** Requires AWS Console IAM sign-in; intended for author console reference only |

---

## 3. Placeholders, Local Paths & Missing Assets Flagged

| Reference | Where Used | Status | Action Needed |
| --- | --- | --- | --- |
| `[DEMO_VIDEO_URL]` | `docs/submission-article.md`, `docs/SUBMISSION-CHECKLIST.md`, `docs/BUILDER-CENTER-FIELDS.md` | **Placeholder (`MISSING`)** | Record `< 3:00` video per [`docs/DEMO-SCRIPT.md`](DEMO-SCRIPT.md) and publish public video link |
| `PASTE_SCREENSHOT_1_URL`, `PASTE_SCREENSHOT_2_URL`, `PASTE_SCREENSHOT_3_URL` | `docs/submission-article.md` | **Placeholder (`MISSING`)** | Capture UI screenshots and replace with public/CDN image URLs before publishing article |
| `docs/aws-agent-toolkit-amplify-skill.png` | `README.md`, `docs/SUBMISSION-CHECKLIST.md`, `docs/BUILDER-CENTER-FIELDS.md` | **Missing file on disk** | Capture AWS Agent Toolkit installed-skill screenshot (no keys/account IDs) |
| `docs/amplify-gen3-console.png` | `README.md`, `docs/SUBMISSION-CHECKLIST.md`, `docs/BUILDER-CENTER-FIELDS.md` | **Missing file on disk** | Capture Amplify Gen 3 Console overview screenshot (`ap-southeast-2`) |
| `http://localhost:3000` | `README.md`, `docs/amplify-gen3-provisioning-log.md` | **Local only** | Expected local dev server example |
| `https://<your-gen3-data-endpoint>/rest/v1`, `https://<your-app-domain>/api/auth` | `docs/amplify-gen3-setup.md` | **Template syntax** | Intentional setup guide placeholders |
| `https://evil.example.com`, `https://public-docs-or-issue-capture-url.example.com/...` | `docs/amplify-gen3-provisioning-log.md`, `docs/heldout-v2-template.md` | **Reserved example domain** | Intentional test/template examples (`example.com`) |
