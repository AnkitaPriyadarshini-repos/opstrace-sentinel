# Held-Out v2 Evaluation Case Template

Use this template when authoring new human-curated held-out cases (`src/data/heldOutV2.ts`).
Commit expected labels **before** running the engine on any case in this set.

```ts
{
  id: 'hv2-01-short-kebab-slug',
  source_url: 'https://public-docs-or-issue-capture-url.example.com/...',
  log_excerpt: [
    '2026-12-29T00:00:00Z ...',
  ].join('\n'),
  expected_verdict: 'grounded' | 'no_failure_signature_found' | 'insufficient_evidence',
  expected_cause_keywords: ['keyword1', 'keyword2'],
  why: '1-2 sentence explanation of why this verdict and evidence boundary hold.',
}
```

## Field Definitions

- **`id`**: Unique identifier (`hv2-NN-...`).
- **`source_url`**: Public documentation URL, issue tracker reference, or sanitized capture origin.
- **`log_excerpt`**: Exact multi-line raw log/JSON/config snippet (must keep timestamps and structure intact; zero secrets/PII).
- **`expected_verdict`**:
  - `grounded`: causal fault is explicitly proven in `log_excerpt`.
  - `no_failure_signature_found`: log lines contain zero active error/timeout/failure signals (never labeled "healthy").
  - `insufficient_evidence`: symptom/partial error/recovery exists, but root cause is unverified.
- **`expected_cause_keywords`**: Case-insensitive substrings expected in the ground-truth explanation (empty/refusal keywords for non-grounded cases).
- **`why`**: Author rationale documented prior to running the engine.
