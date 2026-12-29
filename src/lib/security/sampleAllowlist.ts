import crypto from 'node:crypto';
import { AUTH_TIMEOUT_DOCUMENTS, DEMO_DOCUMENTS } from '@/data/demoIncident';
import { CUSTOM_LOG_SAMPLES } from '@/data/sampleLogs';

function sha256Normalized(content: string): string {
  const normalized = content.replace(/\r\n/g, '\n').trim();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

const BUNDLED_SAMPLE_HASHES: ReadonlySet<string> = new Set([
  ...DEMO_DOCUMENTS.map((d) => sha256Normalized(d.content)),
  ...AUTH_TIMEOUT_DOCUMENTS.map((d) => sha256Normalized(d.content)),
  ...CUSTOM_LOG_SAMPLES.map((s) => sha256Normalized(s.content)),
]);

/**
 * Guests may invoke Bedrock ONLY on bundled sample logs/scenarios.
 * Any pasted or uploaded free-text log returns false so unauthenticated callers
 * stay on the deterministic local engine cleanly.
 */
export function isBundledSampleDocuments(
  documents: ReadonlyArray<{ content: string }>
): boolean {
  if (!documents || documents.length === 0) return false;
  return documents.every((doc) => BUNDLED_SAMPLE_HASHES.has(sha256Normalized(doc.content)));
}
