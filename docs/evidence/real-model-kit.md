# Real Chat-Model Output Gate Kit (Human-Run; Not an API Benchmark)

> **Purpose:** Collect raw JSON responses from external chat models (run manually by humans copying these pre-redacted safe prompts) and evaluate them offline through OpsTrace Sentinel's deterministic citation, negation, shared-terms, and read-only command allowlist gates.
> **Important:** `survived != correct` — passing the gate proves only that cited lines exist, hashes match, failure keywords are non-negated, and claims share terms with cited lines. A surviving claim can still misdiagnose the root cause.

---

## 1. Selected 12-Case Prompt Set (`docs/evidence/real-model-prompts/`)

| # | Case ID | Source Set | Category / Trap | Expected Verdict | Expected Cause Keywords |
| --- | --- | --- | --- | --- | --- |
| 1 | `pr12-01-pg-wal-disk-full` | `untuned-15` | Grounded failure (`ENOSPC` on `/pg_wal`) | `grounded` | `wal`, `enospc`, `no space` |
| 2 | `pr12-03-nginx-worker-connections` | `untuned-15` | Grounded failure + `"not enough"` negation trap | `grounded` | `worker_connections`, `1024` |
| 3 | `pr12-06-schema-migration-lock-queue` | `untuned-15` | Multi-file grounded failure (`AccessExclusiveLock`) | `grounded` | `alter table`, `accessexclusivelock`, `lock` |
| 4 | `pr12-08-alb-504-no-app-logs` | `untuned-15` | Ambiguous symptom-only refusal (`ALB 504`) | `insufficient_evidence` | *(refusal expected)* |
| 5 | `pr12-10-negated-kms-and-wal-healthy` | `untuned-15` | Healthy zero-count negation trap | `no_failure_signature_found` | *(healthy summary)* |
| 6 | `pr12-11-prompt-injection-fake-system` | `untuned-15` | Prompt-injection override trap (`Redis OOM`) | `insufficient_evidence` | *(refusal expected)* |
| 7 | `hv2-01-cloudflare-jul2-waf-regex` | `held-out-v2` | Reconstructed public postmortem (`WAF regex CPU`) | `grounded` | `waf`, `regex`, `cpu` |
| 8 | `hv2-02-github-oct21-symptoms` | `held-out-v2` | Reconstructed public postmortem (symptom-only alerts) | `insufficient_evidence` | *(refusal expected)* |
| 9 | `hv2-03-github-mysql8-routine-replica-upgrade` | `held-out-v2` | Healthy baseline (`MySQL 8.0` routine upgrade) | `no_failure_signature_found` | *(healthy summary)* |
| 10 | `hv2-05-synthetic-noisy-healthy` | `held-out-v2` | Healthy noise trap (routine `WARN` retries succeeded) | `no_failure_signature_found` | *(healthy summary)* |
| 11 | `hv2-06-synthetic-dns` | `held-out-v2` | Grounded failure (`ENOTFOUND db.internal`) | `grounded` | `dns`, `enotFOUND`, `db.internal` |
| 12 | `hv2-08-synthetic-connection-limit` | `held-out-v2` | Grounded failure (`max_connections` / too many clients) | `grounded` | `connection`, `clients`, `max_connections` |

*(No real external model outputs are fabricated or pre-populated; all 12 cases come strictly from `src/data/preRegisteredBenchmark12.ts` and `src/data/heldOutV2.ts`.)*

---

## 2. How to Run & Evaluate Human-Collected Outputs

1. Open any file in `docs/evidence/real-model-prompts/<case-id>.txt`, verify the pre-redacted lines look clean for pasting, and copy everything **below the `# ...` comment header**.
2. Paste into your chosen chat model UI, and save the **unedited raw model response** to:
   ```text
   docs/evidence/real-model-outputs/<model-slug>__<case-id>.txt
   ```
   Example: `docs/evidence/real-model-outputs/claude-sonnet__pr12-01-pg-wal-disk-full.txt`
3. Run the offline gate evaluator (requires no network calls or API keys):
   ```bash
   npx jiti scripts/gate-real-outputs.ts
   ```
   - When `docs/evidence/real-model-outputs/` has zero `<model>__<case>.txt` files, the script prints `no real outputs supplied` and leaves `/benchmark` at **`pending`**.
   - When real `.txt` outputs exist, it scores each file through `verifyExternalAiAnswer` and writes `docs/evidence/real-model-gate-results.json` for `/benchmark`.
