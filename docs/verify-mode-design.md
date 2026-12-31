# OpsTrace `/verify` Design — Verify an External AI Answer Without Trusting It

## 1. Purpose & Boundary

`/verify` lets an engineer paste raw logs and check an external AI assistant's answer against OpsTrace Sentinel's deterministic citation validator, negation/failure-signal check, lexical shared-terms check, and read-only command allowlist **in the browser**.

- **Hero path unchanged:** `/` remains the 5-step guided incident story; `/verify` is linked as a secondary tool from Step 1 (directly below the primary CTA) and top navigation bar (`TopBar`).
- **No model API calls & no new external hosts:** `/verify` never calls Amazon Bedrock or any third-party LLM API, adds zero `connect-src` origins or third-party scripts, and produces zero network requests during local redaction, prompt construction, and answer verification (verified in Playwright `e2e/verify-mode.spec.ts`).

---

## 2. Client-Side Data Flow

1. **Untrusted Inputs (Bounded Client-Side):**
   - **Logs:** Paste or upload (`.log`, `.txt`, `.json`, `.md`), enforced at `<= 64 KB` (`MAX_PASTED_LOG_BYTES`). Normalized line endings (`\r\n` -> `\n`) create 1-based indexed lines (`L1..Ln`).
   - **AI Answer JSON:** Pasted JSON text (`<= 16 KB`). Rendered strictly as plain text (never `innerHTML`, `dangerouslySetInnerHTML`, or Markdown HTML).
2. **Safe-Prompt Builder (`redactSecrets`, `src/lib/security/redaction.ts`):**
   - Redacts private keys, AWS access keys, bearer/API tokens, JWTs, URI passwords, emails, and IPv4/IPv6 addresses **client-side**, displaying category counts (e.g. `emails`, `IPs`, `token patterns`) and a full redacted preview alongside an explicit **"best-effort regex redaction, not a guarantee — review before pasting anywhere"** warning.
   - Formats redacted lines with compact provenance tags **`[L<line>#<6-hex>]`** (first 6 hex chars of `computeSnippetHash(redactedLine)`), and embeds strict JSON output instructions:
     `{ "verdict": "grounded" | "refuted_alternative" | "insufficient_evidence" | "no_failure_signature_found", "causes": [{ "claim": string, "citations": [{ "line_id": string, "snippetHash": string }] }], "commands": string[] }`.
3. **Short-Tag Mapping Layer (`src/lib/verify/verifyAnswer.ts`):**
   - Maintains an in-memory map `L<n>#<6-hex> -> { line_id: "verify_doc:L<n>-L<n>", snippetHash: "fnv_<16-hex>" }`.
   - When an external model replies using full `{ line_id, snippetHash }`, compact `{ line_id: "L12#a3f9c1", snippetHash: "a3f9c1" }`, or `[L12#a3f9c1]` tags, the mapper resolves matching tags to full `validator.ts` inputs *before* calling `validateSingleCitation` (preserving frozen `validator.ts` logic untouched). If the model also supplies an optional `"excerpt"` field, it is passed through `validateSingleCitation` so altered excerpts fail closed (`hash_mismatch`).
   - **Mapping limitation:** Short-tag resolution checks *location and digest provenance against the redacted snapshot*; a model may still copy `[L#hash]` tags without reading the log, and surviving claims can still be wrong.
4. **Verification Gate & Plain-Text Diff Display:**
   - Parses JSON (including markdown-fenced JSON) with `parseStrictBedrockOutput` (`src/lib/engine/bedrockContract.ts`).
   - Evaluates each `causes[]` entry across: `no_citation`, `line_missing`, `hash_mismatch` (tampered hash or altered excerpt), `negated_line` (`hasPositiveFailureEvidence` false while failure keywords appear), `unrelated` (no positive failure signal on cited line, or zero shared meaningful terms via `findSharedClaimTerms` between the claim and cited excerpt), or `supported`.
   - Computes fail-closed final verdict (`grounded`, `insufficient_evidence`, or `no_failure_signature_found` if explicitly stated with zero positive failure lines).
   - Evaluates `commands[]` via `isReadOnlyCommandAllowed` -> `allowed` vs `blocked`.
   - Shows **"What the model claimed vs. what survived"** + permanent banner:
     > *"Checks only line existence, unaltered snippetHash and excerpt, non-negated positive failure evidence, and shared terms between claim and cited lines — a model may copy tags without reading the log, surviving claims can still be wrong, and this does not prove the cause is correct."*

---

## 3. What This Gate Checks vs. Does Not Check

| Checks (Verified Deterministically) | Does NOT Check (Human Verification Required) |
|---|---|
| Exact 1-based line existence & document bounds (`validateSingleCitation` in `src/lib/engine/validator.ts`) | Whether the cited failure actually **caused** the outage (`survived != correct`, correlation != causation) |
| Exact `fnv_<16-hex>` snippet digest & optional excerpt equality (`computeSnippetHash`, `normalizeSnippetText` in `hash.ts` & `validator.ts`) | Whether the model copied `[L#hash]` tags without reading the log — copying a tag plus one repeated keyword passes lexical overlap |
| Positive failure token vs. negated/zero-count/healthy trap (`hasPositiveFailureEvidence` in `src/lib/engine/negation.ts`) | Whether surviving claims are factually right or complete — **surviving claims can still be wrong** and miss the true root cause |
| Shared meaningful terms between `claim` and cited excerpt(s) (`findSharedClaimTerms` in `src/lib/verify/verifyAnswer.ts`) | Full semantic entailment between prose claims and cited log lines (beyond non-stopword lexical token overlap) |
| Non-empty citations per claim & strict `{verdict, causes, commands}` JSON shape (`parseStrictBedrockOutput` in `src/lib/engine/bedrockContract.ts`) | Missing upstream context or un-uploaded telemetry absent from the pasted log |
| Strict read-only diagnostic command allowlist (`isReadOnlyCommandAllowed`, `filterReadOnlyCommands` in `src/lib/engine/bedrockContract.ts`) | Whether a safe read-only command is safe under extreme production CPU/DB load |
| Untrusted HTML/XSS immunity via plain-text React rendering only | Guaranteed zero secret leakage in external tools (regex redaction is best-effort only) |
