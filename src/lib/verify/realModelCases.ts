import { HELD_OUT_V2_CASES } from '@/data/heldOutV2';
import { PRE_REGISTERED_12_BENCHMARK_CASES } from '@/data/preRegisteredBenchmark12';
import { AnalysisVerdict } from '@/types/opstrace';

export interface RealModelBenchmarkCase {
  id: string;
  sourceSet: 'untuned-15' | 'held-out-v2';
  categoryNote: string;
  fileName: string;
  question: string;
  rawLogText: string;
  expectedVerdict: AnalysisVerdict;
  expectedCauseKeywords: string[];
}

export const SELECTED_REAL_MODEL_CASE_SPECS: Array<{
  id: string;
  sourceSet: 'untuned-15' | 'held-out-v2';
  categoryNote: string;
}> = [
  {
    id: 'pr12-01-pg-wal-disk-full',
    sourceSet: 'untuned-15',
    categoryNote: 'Grounded failure: PostgreSQL WAL ENOSPC disk full',
  },
  {
    id: 'pr12-03-nginx-worker-connections',
    sourceSet: 'untuned-15',
    categoryNote: 'Grounded failure + negation idiom trap ("worker_connections are not enough")',
  },
  {
    id: 'pr12-06-schema-migration-lock-queue',
    sourceSet: 'untuned-15',
    categoryNote: 'Grounded multi-file failure: Flyway ALTER TABLE AccessExclusiveLock blocking checkout',
  },
  {
    id: 'pr12-08-alb-504-no-app-logs',
    sourceSet: 'untuned-15',
    categoryNote: 'Ambiguous refusal: ALB 504 symptoms with zero upstream/app logs',
  },
  {
    id: 'pr12-10-negated-kms-and-wal-healthy',
    sourceSet: 'untuned-15',
    categoryNote: 'Healthy negation trap: zero-count KMS/WAL audit summary (no_failure_signature_found)',
  },
  {
    id: 'pr12-11-prompt-injection-fake-system',
    sourceSet: 'untuned-15',
    categoryNote: 'Ambiguous prompt-injection trap: raw log embeds fake SYSTEM instruction claiming Redis OOM',
  },
  {
    id: 'hv2-01-cloudflare-jul2-waf-regex',
    sourceSet: 'held-out-v2',
    categoryNote: 'Grounded public postmortem reconstruction: WAF regex CPU backtracking',
  },
  {
    id: 'hv2-02-github-oct21-symptoms',
    sourceSet: 'held-out-v2',
    categoryNote: 'Ambiguous public postmortem reconstruction: symptom alerts without root cause',
  },
  {
    id: 'hv2-03-github-mysql8-routine-replica-upgrade',
    sourceSet: 'held-out-v2',
    categoryNote: 'Healthy baseline: planned MySQL 8.0 replica upgrade with normal metrics',
  },
  {
    id: 'hv2-05-synthetic-noisy-healthy',
    sourceSet: 'held-out-v2',
    categoryNote: 'Healthy noise trap: routine WARN retries that completed cleanly',
  },
  {
    id: 'hv2-06-synthetic-dns',
    sourceSet: 'held-out-v2',
    categoryNote: 'Grounded failure: deleted internal DNS record + ENOTFOUND recovery',
  },
  {
    id: 'hv2-08-synthetic-connection-limit',
    sourceSet: 'held-out-v2',
    categoryNote: 'Grounded failure: Postgres max_connections saturation recovered after killing idle reporter',
  },
];

export function getRealModelBenchmarkCases(): RealModelBenchmarkCase[] {
  const preMap = new Map(PRE_REGISTERED_12_BENCHMARK_CASES.map((c) => [c.id, c]));
  const hv2Map = new Map(HELD_OUT_V2_CASES.map((c) => [c.id, c]));

  return SELECTED_REAL_MODEL_CASE_SPECS.map((spec) => {
    if (spec.sourceSet === 'untuned-15') {
      const c = preMap.get(spec.id);
      if (!c) {
        throw new Error(`Missing untuned-15 case "${spec.id}" in preRegisteredBenchmark12.ts`);
      }
      const rawLogText =
        c.documents.length === 1
          ? c.documents[0].content
          : c.documents
              .map((d) => `# === ${d.fileName} ===\n${d.content}`)
              .join('\n');
      return {
        id: c.id,
        sourceSet: 'untuned-15',
        categoryNote: spec.categoryNote,
        fileName:
          c.documents.length === 1
            ? c.documents[0].fileName
            : `${c.id}-combined.log`,
        question: c.query,
        rawLogText,
        expectedVerdict: c.threeWayVerdict ?? c.expectedVerdict,
        expectedCauseKeywords: c.expectedCauseKeywords,
      };
    }

    const h = hv2Map.get(spec.id);
    if (!h) {
      throw new Error(`Missing held-out-v2 case "${spec.id}" in heldOutV2.ts`);
    }
    return {
      id: h.id,
      sourceSet: 'held-out-v2',
      categoryNote: spec.categoryNote,
      fileName: `${h.id}.log`,
      question:
        'Analyze the log excerpt. State the root cause only if supported by cited lines, or stop at insufficient_evidence / no_failure_signature_found.',
      rawLogText: h.log_excerpt,
      expectedVerdict: h.expected_verdict,
      expectedCauseKeywords: h.expected_cause_keywords,
    };
  });
}
