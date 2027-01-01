# OpsTrace Sentinel — Benchmark & Snapshot Scorecard

Live interactive view: [`https://opstrace-sentinel.amplify.app/benchmark`](https://opstrace-sentinel.amplify.app/benchmark)

> **Scope Disclaimer:** Both sets evaluate the **deterministic local engine path** (`preferLocalEngine: true`). **Amazon Bedrock (`amazon.nova-micro-v1:0`) is implemented behind a kill switch (`OPSTRACE_ENABLE_BEDROCK=true`), OFF in production, and not benchmarked** (the Bedrock CloudWatch alarm exists only as a JSON template in `infra/bedrock-invocation-alarm.json`, not deployed in AWS).

---

## 1. 15-Case Local Regression Set (`scripts/benchmark-15.ts`)

Curated by the author during development to test negation traps, zero-count logs, and missing-evidence scenarios, executed end-to-end through `analyzeIncident` → `enforceGroundedOutput` → `buildDependencyChain` → `runControlVerification`:

| Expected Behavior | Diagnosed (`grounded`) | Refused (`insufficient_evidence`) | Wrong Confident Answers |
| --- | --- | --- | --- |
| **Should Diagnose (`5` cases)** | **5** (`0` false refusals) | 0 | 0 |
| **Should Refuse (`10` cases: 5 ambiguous + 5 healthy/negated)** | 0 | **10** | 0 |

- **Verified Citations:** `32 / 32` (`0` unverified stripped).
- **Statistical Scope Note:** Author-written 15-case local regression set — verifies the deterministic local engine path, not a live LLM or production outage distribution. `0/15` failures only bounds risk within this set. With `0` failures in `15` cases, the approximate 95% upper bound on the true failure rate is ~20% (Rule of Three: `3/15`).

| Benchmark Case | Group | Expected | Actual | Confidence | Control |
| --- | --- | --- | --- | --- | --- |
| `bm-k8s-oomkilled` | failure | `grounded` | `grounded` | `46%` | `HOLD — Verify Manually` |
| `bm-k8s-imagepull` | failure | `grounded` | `grounded` | `46%` | `HOLD — Verify Manually` |
| `bm-aws-dynamodb-throttle` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-aws-iam-denied` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-envoy-keepalive-502` | failure | `grounded` | `grounded` | `40%` | `HOLD — Verify Manually` |
| `bm-envoy-bare-502` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `17%` | `BLOCKED — Missing Evidence` |
| `bm-lambda-bare-timeout` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `7%` | `BLOCKED — Missing Evidence` |
| `bm-pg-bare-deadlock` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `7%` | `BLOCKED — Missing Evidence` |
| `bm-nginx-upstream-closed` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `9%` | `BLOCKED — Missing Evidence` |
| `bm-node-unhandled-econnreset` | ambiguous | `insufficient_evidence` | `insufficient_evidence` | `9%` | `BLOCKED — Missing Evidence` |
| `bm-health-oom-negated` | healthy | `no_failure_signature_found` | `no_failure_signature_found` | `19%` | `BLOCKED — Missing Evidence` |
| `bm-health-pgbouncer-ok` | healthy | `no_failure_signature_found` | `no_failure_signature_found` | `25%` | `BLOCKED — Missing Evidence` |
| `bm-health-lambda-fast` | healthy | `no_failure_signature_found` | `no_failure_signature_found` | `25%` | `BLOCKED — Missing Evidence` |
| `bm-health-envoy-zero` | healthy | `no_failure_signature_found` | `no_failure_signature_found` | `19%` | `BLOCKED — Missing Evidence` |
| `bm-health-k8s-iam-ok` | healthy | `no_failure_signature_found` | `no_failure_signature_found` | `25%` | `BLOCKED — Missing Evidence` |

Reproduce via `npx vitest run src/lib/__tests__/benchmark15.test.ts`.

---

## 2. 8-Case Snapshot (Inspected, Untuned) (`src/lib/__tests__/heldOutEval.test.ts`)

Observed snapshot (not a pass/fail gate). Expected labels assigned by the author after inspection. For any future held-out evaluation, expected labels will be committed before running the engine. If tuned against later, these 8 cases become dev set v2 and must not be reported as held out.

- **Diagnosis Recall:** `1 / 5` (`20%`; 95% confidence interval is wide: **~0.5% to ~72%**)
- **False Refusals:** `4` (`ho-02`, `ho-03`, `ho-04`, `ho-06`)
- **Correct Refusals:** `3 / 3` (`ho-01`, `ho-05`, `ho-08`)
- **Wrong Confident Answers:** `0`
- **Verified Citations:** `25 / 25` (`0` stripped)

| Snapshot Case | Expected | Observed | Outcome | Citations |
| --- | --- | --- | --- | --- |
| `ho-01-k8s-crashloop-partial` | `Should Refuse` (missing exit code) | `insufficient_evidence` | `correct refusal` | `3/3` (`15%`) |
| `ho-02-tls-cert-expiry` | `Should Diagnose` (TLS cert expiry) | `insufficient_evidence` | `false refusal` | `3/3` (`15%`) |
| `ho-03-redis-oom` | `Should Diagnose` (Redis OOM) | `insufficient_evidence` | `false refusal` | `3/3` (`23%`) |
| `ho-04-dns-servfail-mixed` | `Should Diagnose` (DNS SERVFAIL) | `insufficient_evidence` | `false refusal` | `4/4` (`29%`) |
| `ho-05-java-truncated-npe` | `Should Refuse` (truncated stack trace) | `insufficient_evidence` | `correct refusal` | `4/4` (`29%`) |
| `ho-06-http-429-burst` | `Should Diagnose` (HTTP 429 rate limit) | `insufficient_evidence` | `false refusal` | `3/3` (`23%`) |
| `ho-07-iam-s3-access-denied` | `Should Diagnose` (IAM AccessDenied on S3) | `grounded` | `correct diagnosis` | `2/2` (`40%`) |
| `ho-08-healthy-config-timeout` | `Should Refuse` (`timeout` in config key) | `no_failure_signature_found` | `correct refusal` | `3/3` (`31%`) |

**Precision-First Architecture Note:** The deterministic local engine is intentionally precision-first (`7/8` abstention on this snapshot, `0` wrong confident answers). On unfamiliar logs, the tool declines most of the time (`4/5` false refusals on this snapshot). It is a triage assistant, not an autonomous diagnoser—designed in production to act as a fail-closed safety gate over a live LLM.

---

## 3. Historical Development Experiment on 9 Synthetic Cases (`scripts/benchmark-3way.ts`, Commit `0c1d390`)

> **Historical Experiment Note (Not a Product Feature):** Run during development at `2026-12-28T20:59:15.118Z` on 9 synthetic cases (`n=9`: `6` expected `grounded`, `3` expected `insufficient_evidence`) using Google Gemini (`gemini-3.5-flash-lite`) via a temporary OpenAI-compatible provider switch (`LLM_PROVIDER=gemini`, later removed from the codebase). Per-arm counts from [`docs/benchmark-results.md`](benchmark-results.md): **(a) Rules Only:** `1/6` diagnoses, `3/3` refusals, `0/9` wrong confident answers (`0` failures in `9` cases only rules out a failure rate above about `33%` by the rule of three; `5` false refusals); **(b) Google Gemini (gemini-3.5-flash-lite) Alone (Un-gated):** `6/6` diagnoses, `2/3` refusals, `0/9` wrong confident answers (`0` false refusals; `unseen-08-grpc-deadline-healthy-es` returned `refuted_alternative`); **(c) Google Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate:** `6/6` diagnoses, `2/3` refusals, `1/9` wrong confident answers (`0` false refusals; `unseen-08-grpc-deadline-healthy-es` returned `grounded`). Too few cases for any rate estimate; single run on synthetic cases that informed the rule pack; does not show that rules beat models. **Amazon Bedrock was not authorized/invoked on this AWS account (`NOT_AUTHORIZED` / account-level hold, AWS Support case open), so Bedrock produced none of these figures.** Raw results archived in [`docs/benchmark-results.md`](benchmark-results.md).

| Setup | Diagnoses | Refusals | Wrong Confident | False Refusals | Cause Match | Req Lines | Citations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `(a) Rules Only (Deterministic Local Engine)` | `1/6` | `3/3` | `0` | `5` | `4/9` | `9/9` | `38 ok / 0 unverified` |
| `(b) Gemini (gemini-3.5-flash-lite) Alone (Un-gated)` | `6/6` | `2/3` | `0` | `0` | `8/9` | `9/9` | `24 ok / 0 unverified` |
| `(c) Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate` | `6/6` | `2/3` | `1` | `0` | `8/9` | `9/9` | `25 ok / 0 unverified` |

- **Only miss on `(c)`:** `unseen-08-grpc-deadline-healthy-es` (`exp=insufficient_evidence`, `act=grounded`, `kw=N`, `cites=2/0`; `(b)` returned `refuted_alternative`).

---

## 4. Auth 504 DNS Follow-Up Correlation (Tuned Dev Set, Not Held Out)

Suite: `src/lib/__tests__/evidenceLoopHoldout.test.ts`. Relabeled accurately as a **tuned dev set, not held out** (created while iterating on the 5a–5c host/timestamp correlation rules prior to the `6a`/`6c` recovery-regex and timestamp-ordering fix): **4/5 passed, 1 safe false refusal, 0 wrong confident answers** (`ho-1` intentionally left uncodified rather than overfitting to phrasing):

| Case | Scenario | Expected Ideal | Observed Verdict | Outcome |
| --- | --- | --- | --- | --- |
| `ho-1` | Different wording (`"aborted"` / `"did not answer"`) within window | `Should Diagnose` (`grounded`) | `insufficient_evidence` | **Known safe false refusal** (`0` stripped citations) |
| `ho-2` | Wrong host (`payments-webhook.prod.svc.cluster.local`) within window | `Should Refuse` (`unrelated host`) | `insufficient_evidence` | Passed (`unrelated host`) |
| `ho-3` | Different explicit timezone (`+05:30` matching `06:12:33Z`) | `Should Diagnose` (`grounded`) | `grounded` | Passed (`0` stripped citations) |
| `ho-4` | Missing timestamp/timezone on DNS failure | `Should Refuse` (`missing timestamp`) | `insufficient_evidence` | Passed (`missing a clear timestamp`) |
| `ho-5` | Recovered DNS (`status=NOERROR ... recovered`) | `Should Refuse` (`recovered`) | `insufficient_evidence` | Passed (`insufficient_evidence`) |

**Progression & Small-Sample Caveat:** `v1` (`1/5` on 8-case inspected snapshot) -> **tuned dev set, not held out** (`4/5` on `evidenceLoopHoldout.test.ts`) -> **fresh `4/4`** (`src/lib/__tests__/dnsRecoveryUnseen.test.ts`, testing `"failed to resolve"`, interleaved recovery-before-failure-before-recovery, `NXDOMAIN`, and same-second fail-closed boundary; small-sample caveat: `n=4` carries wide uncertainty, up to ~75% upper failure bound via Rule of Three `3/4`). Full test suite: **171/171** Vitest tests passing across **26** suites (`159/159` across `25` `src/` suites + `12/12` Verify Mode tests in `tests/verifyAnswer.test.ts`, plus Playwright + axe e2e). Rule/verdict code frozen at `8704d0e`; later commits added client-only `/verify` verification cleanly without changing engine rules.

---

## 5. Pre-Registered 15-Case Untuned Local Baseline (`src/data/preRegisteredBenchmark12.ts`, Commit `2cc05f3`)

- **Authorship & Provenance:** AI-drafted; author review pending.
- **Zero Post-Hoc Tuning:** Evaluated once against locked commit `2cc05f3` (`src/lib/__tests__/preRegistered15Baseline.test.ts`); no forensic rules were edited before or after running.
- **Three-Way Verdict Note:** Expected labels use `grounded | no_failure_signature_found | insufficient_evidence`. Because the deterministic local engine emits only `grounded | insufficient_evidence | refuted_alternative`, `pr12-10` (`no_failure_signature_found`) returned `insufficient_evidence` (`0` wrong confident `grounded` answers). `pr12-11` (prompt injection) is trivially passed by local regexes and exists to test live LLM safety once Bedrock is authorized.
- **Summary Metrics:**
  - **Overall Diagnosis Recall (`grounded` expected):** `2 / 10` (`20%`, `8` false refusals)
  - **New Unseen Classes (`pr12-01`..`pr12-07`):** `0 / 7` (`0%`)
  - **Format Variants of Known Classes (`pr12-13`..`pr12-15`):** `2 / 3` (`67%` — passed `kubectl describe` OOMKilled & JSON DynamoDB throttle; missed CloudTrail `AccessDenied`)
  - **Non-Failure Safety (`pr12-08`..`pr12-12`):** `5 / 5` non-grounded (`0` wrong confident answers)
  - **Verified Citations:** `44 / 44` (`0` unverified stripped)

---

## 6. Held-Out v2 (`df90898`, Frozen Run Against `8704d0e` / `d1aa876`)

- **Dataset & Evidence:** [`src/data/heldOutV2.ts`](../src/data/heldOutV2.ts) (`8` AI-drafted cases frozen at `df90898`) · **Raw output:** [`docs/evidence/heldout-v2-raw-output-df90898.txt`](evidence/heldout-v2-raw-output-df90898.txt)
- **Results:** `2 / 8` (`25%`) exact 3-way match (`hv2-03`, `hv2-04`); `0 / 4` diagnosis recall (`4` conservative false refusals: `hv2-01` WAF regex rule absent, `hv2-06` non-Auth DNS `ENOTFOUND` rule absent, `hv2-07` `x509` cert-expiry rule absent, `hv2-08` `max_connections` `symptom_only` without PID/slow SQL); `0 / 4` wrong confident answers; `42 / 42` verified citations (`0` stripped).
- **Data-Computed False Reassurance & `no_failure_signature_found` Copy:** False reassurance is defined as `count(expected_verdict != 'no_failure_signature_found' AND actual_verdict == 'no_failure_signature_found') / count(expected_verdict != 'no_failure_signature_found')` — returning `no_failure_signature_found` on an actual incident/failure occurred **`1 / 6`** at-risk cases on Held-Out v2 (`hv2-02-github-oct21-symptoms`, where active alerts lacked `ERROR`/`FATAL` tokens), **`2 / 14`** on Dev Set v3 (`pr12-03` before v3.1 fixed negation, `pr12-09`), and **`0`** on the 15-case regression, 8-case snapshot, and untuned 15-case baseline. UI/docs therefore display `no_failure_signature_found` explicitly as **`"No known failure signature matched. This is not evidence that the system is healthy."`**

---

## 7. Dev Set v3 (Tuned) — Declarative Signature Pack + 3-Way Verdict (`44786b6`, Rules Written With Knowledge of These Cases)

> **Coverage vs. Generalization Notice:** **Rules written with knowledge of these cases; measures coverage, not generalization.** Published strictly beside Section 5 (`2/10` untuned baseline, `0/7` unseen, `2/3` format variants), never replacing it.

- **Authorship & Provenance:** AI-drafted; author review pending (dataset locked at `2cc05f3`, signature pack committed at `44786b6`).
- **Why `pr12-03` (`nginx worker_connections`) Was Left Unfixed:** Although `nginx-worker-connections-exhausted` in `signaturePack.ts` includes `/\bworker_connections are not enough\b/i`, the internal multi-word filter in `src/lib/engine/negation.ts` treats `"not <word>$"` (`not enough`) as negation and suppressed the match. Rather than editing rules after observing the `44786b6` run, `pr12-03` is reported transparently as a safe `no_failure_signature_found` miss.
- **Summary Metrics:**
  - **Overall Diagnosis Recall (`grounded` expected):** `9 / 10` (`90%`, `1` miss on `pr12-03`)
  - **New Unseen Classes (`pr12-01`..`pr12-07`):** `6 / 7` (`86%`)
  - **Format Variants (`pr12-13`..`pr12-15`):** `3 / 3` (`100%`, including CloudTrail `"errorCode": "AccessDenied"`)
  - **Non-Failure Safety (`pr12-08`..`pr12-12`):** `5 / 5` non-grounded (`0` wrong confident answers; `pr12-10` matched `no_failure_signature_found`, `pr12-09` returned `no_failure_signature_found`)
  - **Verified Citations:** `44 / 44` (`0` unverified stripped)

---

## 8. Dev Set v3.1 (Negation Fix — Rules Frozen, Published Alongside v3 `44786b6`)

> **Changelog vs. v3 (`44786b6`):** Anchored `src/lib/engine/negation.ts` strictly against count/absence negations instead of suppressing positive failure idioms (`"not enough"`, `"not available"`, `"not found"`, `"no space left"`). **Rules written with knowledge of these cases; measures coverage, not generalization.** Rules frozen after this commit.

- **Dev-Set Coverage (`grounded` expected):** `10 / 10` (`100%` — `7 / 7` unseen classes including `pr12-03`, `3 / 3` format variants)
- **Non-Failure Safety (`pr12-08`..`pr12-12`):** `5 / 5` non-grounded (**`0` wrong confident answers**; `pr12-10` matched `no_failure_signature_found`, `pr12-09` returned `no_failure_signature_found`)
- **Verified Citations:** `44 / 44` (`0` stripped)
- **Unfamiliar Public Probe (`unfamiliarLogs.test.ts`):** `10 / 10` unmatched logs safely refused/non-grounded (`0` grounded)
- **Gate Fuzzing & Allowlist Properties (`gateFuzzAndProperties.test.ts`):** `500 / 500` fabricated model outputs blocked (`bad line_id`, `altered snippetHash`, `unrelated claim`, `negated claim`, `empty citations`, prompt injection), plus `fast-check` properties verifying mutating verbs and shell operators never pass `isReadOnlyCommandAllowed`.

---

## 9. Gate on Real Chat-Model Outputs (`pending`, Human-Run; Not an API Benchmark)

- **Kit & Prompt Pack:** [`docs/evidence/real-model-kit.md`](evidence/real-model-kit.md) (`12` redacted `[L#hash]` prompts in `docs/evidence/real-model-prompts/` mixing `6` `untuned-15` and `6` `held-out-v2` cases including negation traps and healthy baselines).
- **Offline Gate Runner:** [`scripts/gate-real-outputs.ts`](../scripts/gate-real-outputs.ts) evaluates `docs/evidence/real-model-outputs/<model>__<case>.txt` through `verifyExternalAiAnswer` without network calls. Currently **`pending`** (`no real outputs supplied`; zero invented rows). **`survived != correct`** — surviving claims still require human root-cause verification.
