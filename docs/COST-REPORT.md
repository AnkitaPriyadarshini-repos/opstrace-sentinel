# AWS Cost & Resource Usage Report (`2026-12-01` – `2026-12-30`)

All metrics below were collected strictly via read-only AWS CLI commands (`aws ce get-cost-and-usage`, `aws budgets describe-budgets`, `aws amplifygen3 app get`, and `aws amplifygen3 branch get`). Account IDs and alert emails are intentionally omitted.

---

## 1. Month-to-Date Spend (`aws ce get-cost-and-usage`, Estimated: `true`)

- **Billing Period Queried:** `2026-12-01` to `2026-12-30` (`MONTHLY`, `UnblendedCost`)
- **Net Month-to-Date Spend:** **`$0.00 USD`**

| AWS Service | Observed Unblended Cost (MTD) | Notes |
| --- | --- | --- |
| `AWS Amplify` | `-0.0000000075 USD` | Effectively `$0.00` under Basic free tier |
| `Amazon DynamoDB` | `-0.0000000003 USD` | Rounding / zero active billable usage |
| `Amazon Simple Storage Service` | `-0.0000000002 USD` | Rounding / zero active billable usage |
| `Certificate Manager`, `CloudFormation`, `Glue`, `KMS`, `Lambda`, `Payment Cryptography`, `Secrets Manager`, `Location Service`, `SNS`, `SQS`, `CloudWatch`, `Tax` | `$0.00 USD` each | Listed services with zero MTD spend |

---

## 2. Budget & Guardrail Status (`aws budgets describe-budgets`)

- **Budget Name:** `opstrace-sentinel-monthly-5usd`
- **Monthly Limit:** `$5.00 USD`
- **Observed Actual Spend:** `$0.00 USD`
- **Observed Forecasted Spend:** `null` (insufficient billable spend to forecast above zero)
- **Configured Alert Thresholds:** `$1` actual, `$3` actual, `$5` forecasted

---

## 3. Amplify Gen 3 Database Usage vs. Basic Free-Tier Limits

Sampled via `aws amplifygen3 app get` and `aws amplifygen3 branch get --name production -e production` at `2026-12-29T18:25:00+05:30`:

| Metric | Observed Usage | Amplify Gen 3 Basic Allowance | Share Used |
| --- | --- | --- | --- |
| **App-wide Backend Compute (all branches combined)** | `1.7447` BCU-hours | — | ~`1.74%` of a single backend's `100` BCU-hr allowance |
| **Production Branch Compute** | `0.48485` BCU-hours | `100` BCU-hours / backend / month | ~`0.48%` |
| **Production Postgres Storage** | `9,651,443` bytes (~`9.20 MiB`) | `1 GB` / backend (`MaxBackendCapacityUnits: 1`) | ~`0.90%` |
| **Production Database Connections** | `3` (with `BackupRetentionDays: 1`) | Managed per branch | Normal baseline |
| **Hosting Compute Allowance** | Included in Basic plan (`$0/mo`) | `5` vCPU-hours + `400` GB-hours memory | Within Basic limits |

**Free-tier behavior note:** On the AWS Amplify Gen 3 Basic plan (`$0/month`), backends automatically pause without surprise overage charges if they exhaust `100` BCU-hours or reach `1 GB` storage (or after 7 days of total inactivity; databases scale to sleep after 5 minutes idle without accruing BCU-hours while asleep).

---

## 4. Draft `"What It Costs to Run"` Section

> **Measured cost (`2026-12-01` – `2026-12-30`):** **`$0.00 USD`** across AWS Cost Explorer, with `opstrace-sentinel-monthly-5usd` budget tracking `$0.00` of a `$5.00` monthly ceiling.
>
> **Why it stays `$0/mo` in demo mode:** AWS Amplify Gen 3 Basic tier is free (`100` BCU-hours and `1 GB` Postgres storage per backend). Production currently consumes **`0.48485` BCU-hours (`~0.48%`)** and **`9.20 MiB` (`~0.90%`)** across `production` (`1.7447` BCU-hours across all branches including `preview` testing), while default local/guest triage runs deterministically in Next.js API routes with zero LLM calls and CloudWatch ingestion in `SIMULATED` mode.
>
> **What changes cost when scaling or enabling Bedrock:**
> - **Amplify Gen 3:** Staying on the Basic tier prevents accidental compute/storage overages by pausing at limits; continuous multi-team traffic exceeding `100` BCU-hours/month or `1 GB` per backend requires upgrading off the Basic plan.
> - **Amazon Bedrock (Optional, Off in Production):** Bedrock usage is billed separately per token when `OPSTRACE_ENABLE_BEDROCK=true`. In-app guardrails enforce a ceiling of `200` global calls/day (`<= 6,000` calls/month if saturated continuously) with `16 KB` max input and `600` max output tokens per call. Exact monthly Bedrock cost is not measured because live Bedrock calls returned `NOT_AUTHORIZED` on this AWS account.
