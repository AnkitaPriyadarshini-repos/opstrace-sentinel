/**
 * Deterministic citation provenance helpers usable across both Node server
 * routes and browser interactive audit checks with zero external dependencies.
 */

export function normalizeSnippetText(value: string): string {
  return value.replace(/\r\n/g, '\n').trim();
}

export function computeLineId(
  documentId: string,
  startLine: number,
  endLine: number
): string {
  return `${documentId}:L${startLine}-L${endLine}`;
}

/**
 * Computes a deterministic 64-bit dual-hash digest (`fnv_<16-hex>`) of a normalized
 * log/runbook snippet so hallucinated or mutated excerpts fail validation cleanly.
 */
export function computeSnippetHash(excerpt: string): string {
  const normalized = normalizeSnippetText(excerpt);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);

    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv_${hex1}${hex2}`;
}
