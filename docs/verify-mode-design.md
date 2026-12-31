# OpsTrace `/verify` Design — Verify an External AI Answer Without Trusting It

## 1. Purpose & Boundary

`/verify` lets an engineer paste raw logs and inspect an external AI assistant's answer against OpsTrace Sentinel's deterministic citation validator, negation/failure-signal check, and read-only command allowlist **in the browser**.

- **Hero path unchanged:** `/` remains the 5-step guided incident story; `/verify` is linked as a secondary tool from the story footer and top navigation bar (`TopBar`).
- **No model API calls & no new external hosts:** `/verify` never calls Amazon Bedrock or any third-party LLM API, and adds zero `connect-src` origins or third-party scripts.

---

## 2. Client-Side Data Flow

1. **Untrusted Inputs (Bounded Client-Side):**
   - **Logs:** Paste or upload (`.log`, `.txt`, `.json`, `.md`), enforced at `<= 64 KB` (`MAX_PASTED_LOG_BYTES`). Normalized line endings (`\r\n` -> `\n`) create 1-based indexed lines (`L1..Ln`).
   - **AI Answer JSON:** Pasted JSON text (`<= 16 KB`). Rendered strictly as plain text (never `innerHTML`, `dangerouslySetInnerHTML`, or Markdown HTML).
2. **Safe-Prompt Builder (`redactSecrets`, `src/lib/security/redaction.ts`):**
   - Redacts private keys, AWS access keys, bearer/API tokens, JWTs, URI passwords, emails, and IPv4/IPv6 addresses **client-side**, displaying category counts (e.g. `emails`, `IPs`, `secrets/tokens`) and a full redacted preview alongside an explicit **"best-effort regex redaction, not a guarantee — review before pasting externally"** warning.
   - Formats redacted lines with compact provenance tags **`[L<line>#<6-hex>]`** (first 6 hex chars of `computeSnippetHash(redactedLine)`), and embeds strict JSON output instructions:
     `{ "verdict": "grounded" | "refuted_alternative" | "insufficient_evidence" | "no_failure_signature_found", "causes": [{ "claim": string, "citations": [{ "line_id": string, "snippetHash": string }] }], "commands": string[] }`.
3. **Short-Tag Mapping Layer (`src/lib/verify/verifyAnswer.ts`):**
   - Maintains an in-memory map `L<n>#<6-hex> -> { line_id: "verify_doc:L<n>-L<n>", snippetHash: "fnv_<16-hex>" }`.
   - When an external model replies using either full `{ line_id, snippetHash }` OR compact tags (`L12#a3f9c1` in `tag` / `line_id` / truncated 6-hex `snippetHash`), the mapper resolves unique matches to full `validator.ts` inputs *before* calling `validateSingleCitation` (preserving frozen `validator.ts` logic untouched). Ambiguous or unknown tags pass through unmapped and fail closed (`line_missing` / `hash_mismatch`).
   - **Mapping limitation:** Short-tag resolution checks *location and 24-bit/64-bit digest provenance against the redacted snapshot*; it does not prove semantic entailment or causal truth.
4. **Verification Gate & Plain-Text Diff Display:**
   - Parses JSON with `parseStrictBedrockOutput` (`src/lib/engine/bedrockContract.ts`).
   - Evaluates each `causes[]` entry across: `no_citation`, `line_missing`, `hash_mismatch`, `negated_line`, `unrelated` (no positive failure signal on cited line), or `supported`.
   - Computes fail-closed final verdict (`grounded`, `insufficient_evidence`, or `no_failure_signature_found` if explicitly benign/no-failure matched with zero errors).
   - Evaluates `commands[]` via `isReadOnlyCommandAllowed` -> `allowed` vs `blocked` (rejected by read-only allowlist).
   - Shows side-by-side **"What the model claimed vs. what survived"** + permanent banner:
     > *"This checks that cited lines exist and say what the claim says; it does not prove the cause is correct."*

---

## 3. What This Gate Checks vs. Does Not Check

| Checks (Verified Deterministically) | Does NOT Check (Human Verification Required) |
|---|---|
| Exact 1-based line existence & document bounds (`validateSingleCitation` in `src/lib/engine/validator.ts`) | Whether the cited failure actually **caused** the outage (correlation != causation) |
| Exact `fnv_<16-hex>` snippet digest & excerpt equality (`computeSnippetHash`, `normalizeSnippetText` in `src/lib/engine/hash.ts` & `validator.ts`) | Semantic entailment between arbitrary prose in `claim` and the cited log wording (prose truth is not verified) |
| Positive failure token vs. negated/zero-count/healthy trap (`hasPositiveFailureEvidence` in `src/lib/engine/negation.ts`) | Missing upstream context or un-uploaded telemetry (e.g. off-box DNS/network failures absent from pasted log) |
| Non-empty citations per claim & strict `{verdict, causes, commands}` JSON shape (`parseStrictBedrockOutput` in `src/lib/engine/bedrockContract.ts`) | Completeness of alternative root causes not mentioned by the external model |
| Strict read-only diagnostic command allowlist (`isReadOnlyCommandAllowed`, `filterReadOnlyCommands` in `src/lib/engine/bedrockContract.ts`) | Whether a safe read-only command is safe under extreme production CPU/DB load |
| Untrusted HTML/XSS immunity via plain-text React rendering only | Guaranteed zero secret leakage in external tools (regex redaction is best-effort only) |
