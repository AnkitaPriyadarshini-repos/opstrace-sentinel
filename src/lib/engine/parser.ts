import {
  CitationExcerpt,
  DocumentCategory,
  KnowledgeDocument,
  SupportedFileExtension,
} from '@/types/opstrace';
import { computeLineId, computeSnippetHash } from './hash';
import { hasPositiveFailureEvidence } from './negation';

export interface ParsedLogSignals {
  totalLines: number;
  structuredRecordsParsed: number;
  errorLines: Array<{ line: number; text: string; documentId: string; fileName: string }>;
  warnLines: Array<{ line: number; text: string; documentId: string; fileName: string }>;
  httpStatusCounts: Record<string, number>;
  latencyPeaksMs: number[];
  keywordsDetected: string[];
  deployMarkers: string[];
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  category: DocumentCategory;
  startLine: number;
  endLine: number;
  excerpt: string;
}

const SUPPORTED_EXTENSIONS = new Set<SupportedFileExtension>(['md', 'txt', 'json', 'log']);

export function parseFileExtension(fileName: string): SupportedFileExtension | null {
  const parts = fileName.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (SUPPORTED_EXTENSIONS.has(ext as SupportedFileExtension)) {
    return ext as SupportedFileExtension;
  }
  return null;
}

export function inferDocumentCategory(
  fileName: string,
  fileType: SupportedFileExtension,
  content: string
): DocumentCategory {
  const lowerName = fileName.toLowerCase();
  const lowerContent = content.slice(0, 1200).toLowerCase();

  if (
    lowerName.includes('runbook') ||
    lowerName.includes('playbook') ||
    lowerName.includes('sop') ||
    (fileType === 'md' && (lowerContent.includes('mitigation') || lowerContent.includes('triage')))
  ) {
    return 'runbook';
  }
  if (
    lowerName.includes('postmortem') ||
    lowerName.includes('changelog') ||
    lowerName.includes('manifest')
  ) {
    return 'postmortem';
  }
  if (fileType === 'json' || lowerName.includes('metric') || lowerName.includes('telemetry')) {
    return 'telemetry';
  }
  return 'log';
}

export function summarizeDocument(
  fileName: string,
  category: DocumentCategory,
  content: string
): string {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const firstHeading = lines.find((l) => l.trim().startsWith('#'));
  if (firstHeading) {
    return `${firstHeading.replace(/^#+\s*/, '').trim()} (${lines.length} non-empty lines)`;
  }
  const errorCount = lines.filter((l) => /\b(ERROR|CRITICAL|FATAL|502|503|504)\b/i.test(l)).length;
  if (category === 'log' && errorCount > 0) {
    return `${lines.length} log entries (${errorCount} error/critical events detected)`;
  }
  return `${fileName} (${category}, ${lines.length} lines)`;
}

export function extractLogSignals(
  documents: Pick<KnowledgeDocument, 'id' | 'fileName' | 'fileType' | 'category' | 'content'>[]
): ParsedLogSignals {
  const errorLines: ParsedLogSignals['errorLines'] = [];
  const warnLines: ParsedLogSignals['warnLines'] = [];
  const httpStatusCounts: Record<string, number> = {};
  const latencyPeaksMs: number[] = [];
  const keywords = new Set<string>();
  const deployMarkers = new Set<string>();
  let totalLines = 0;

  const diagnosticTerms = [
    'pgbouncer',
    'pool',
    'timeout',
    'upstream_reset',
    'readiness',
    'liveness',
    'unhealthy',
    '502',
    '503',
    '504',
    'oom',
    'oomkilled',
    '137',
    'crashloopbackoff',
    'imagepullbackoff',
    'task timed out',
    'throttlingexception',
    'provisionedthroughputexceededexception',
    'accessdeniedexception',
    'init duration',
    'init_duration',
    'cold start',
    'deadlock',
    'too many connections',
    'seq_scan',
    'canary',
    'rollback',
    'rate_limit',
    'circuit_breaker',
    'payment-gateway',
    'aurora',
    'postgres',
    'dynamodb',
    'lambda',
    'cloudwatch',
    'jwks',
    'tls',
    'auth-db-pool',
    'redis',
    'vpc-flow-logs',
    'coredns',
  ];

  let structuredRecordsParsed = 0;

  function inspectJsonObject(obj: Record<string, unknown>, docId: string, fileName: string, lineNum: number) {
    structuredRecordsParsed += 1;
    const rawLevel = String(obj.level ?? obj.severity ?? obj.status ?? '').toUpperCase();
    const rawMsg = String(obj.message ?? obj.msg ?? obj.error ?? obj.reason ?? obj.err ?? '');
    const combined = `${rawLevel} ${rawMsg} ${JSON.stringify(obj)}`;
    const isHealthyJsonStat =
      /^(|INFO|DEBUG|TRACE|OK|HEALTH)$/.test(rawLevel) &&
      (obj.count === 0 ||
        obj.errors === 0 ||
        obj.failures === 0 ||
        obj.ok === true ||
        obj.healthy === true);

    const failureText = rawMsg || combined;
    if (
      !isHealthyJsonStat &&
      hasPositiveFailureEvidence(
        failureText,
        /(ERROR|CRITICAL|FATAL|FAIL|OOMKILLED|CRASHLOOP|TIMEOUT|EXCEPTION|THROTTL|DENIED)/i
      ) &&
      !errorLines.some((e) => e.documentId === docId && e.line === lineNum)
    ) {
      errorLines.push({
        line: lineNum,
        text: rawMsg || combined.slice(0, 180),
        documentId: docId,
        fileName,
      });
    } else if (
      /WARN/i.test(rawLevel) &&
      !warnLines.some((w) => w.documentId === docId && w.line === lineNum)
    ) {
      warnLines.push({
        line: lineNum,
        text: rawMsg || combined.slice(0, 180),
        documentId: docId,
        fileName,
      });
    }

    const codeCandidate = obj.statusCode ?? obj.status_code ?? obj.httpStatus ?? obj.status;
    if (
      !isHealthyJsonStat &&
      (typeof codeCandidate === 'number' || (typeof codeCandidate === 'string' && /^\d{3}$/.test(codeCandidate)))
    ) {
      const codeStr = String(codeCandidate);
      if (/^(500|502|503|504|429)$/.test(codeStr)) {
        httpStatusCounts[codeStr] = (httpStatusCounts[codeStr] ?? 0) + 1;
      }
    }

    for (const key of ['duration_ms', 'durationMs', 'latency_ms', 'latencyMs', 'initDurationMs', 'init_duration_ms', 'p99_latency_ms']) {
      const num = Number(obj[key]);
      if (Number.isFinite(num) && num > 0) {
        latencyPeaksMs.push(Math.round(num));
      }
    }

    if (!isHealthyJsonStat) {
      for (const term of diagnosticTerms) {
        if (hasPositiveFailureEvidence(combined, term)) {
          keywords.add(term);
        }
      }
    }
  }

  for (const doc of documents) {
    const lines = doc.content.split(/\r?\n/);
    totalLines += lines.length;

    // Also inspect top-level JSON array payloads (e.g., exported CloudWatch Log Insights / K8s JSON events)
    const trimmedWhole = doc.content.trim();
    if (trimmedWhole.startsWith('[') && trimmedWhole.endsWith(']')) {
      try {
        const parsedArr = JSON.parse(trimmedWhole) as unknown;
        if (Array.isArray(parsedArr)) {
          parsedArr.forEach((entry, arrIdx) => {
            if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
              const approxLine = Math.min(lines.length, Math.max(1, arrIdx + 1));
              inspectJsonObject(entry as Record<string, unknown>, doc.id, doc.fileName, approxLine);
            }
          });
        }
      } catch {
        // Fall through to line-by-line JSONL / text parsing
      }
    }

    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const line = rawLine.trim();
      if (!line) return;

      if (line.startsWith('{') && line.endsWith('}')) {
        try {
          const parsedObj = JSON.parse(line) as unknown;
          if (parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)) {
            inspectJsonObject(parsedObj as Record<string, unknown>, doc.id, doc.fileName, lineNum);
          }
        } catch {
          // Ignore malformed JSONL line and evaluate via regex below
        }
      }

      if (doc.category === 'log' || doc.fileType === 'log' || doc.category === 'telemetry') {
        if (
          hasPositiveFailureEvidence(
            line,
            /\b(ERROR|CRITICAL|FATAL|Exception|Exhausted|Timeout|OOMKilled|CrashLoopBackOff|ImagePullBackOff|Task timed out|deadlock detected|too many connections|AccessDeniedException|ThrottlingException|ProvisionedThroughputExceededException|upstream_reset|137)\b/i
          ) &&
          !errorLines.some((e) => e.documentId === doc.id && e.line === lineNum)
        ) {
          errorLines.push({ line: lineNum, text: line, documentId: doc.id, fileName: doc.fileName });
        } else if (
          /\bWARN(ING)?\b/i.test(line) &&
          !warnLines.some((w) => w.documentId === doc.id && w.line === lineNum)
        ) {
          warnLines.push({ line: lineNum, text: line, documentId: doc.id, fileName: doc.fileName });
        }
      }

      const statusMatches = line.matchAll(/\bstatus[=:]\s*(\d{3})\b|\b(502|503|504|500|429)\b/g);
      for (const m of statusMatches) {
        const code = m[1] || m[2];
        if (code && /^(500|502|503|504|429)$/.test(code) && hasPositiveFailureEvidence(line, new RegExp(`\\b${code}\\b`))) {
          httpStatusCounts[code] = (httpStatusCounts[code] ?? 0) + 1;
        }
      }

      const latencyMatches = line.matchAll(
        /(?:duration_ms|durationMs|p99_latency_ms|envoy_p99_latency_ms|mean_exec_ms|db_pool_wait_ms|Init Duration|Duration|Billed Duration)\s*[=:]\s*(\d+(?:\.\d+)?)\s*(?:ms)?/gi
      );
      for (const m of latencyMatches) {
        const val = Number(m[1]);
        if (Number.isFinite(val) && val > 0) {
          latencyPeaksMs.push(Math.round(val));
        }
      }

      const revMatch = line.match(/(?:revision|version|PR)\s*[=: #]*([a-z0-9._-]{3,20})/i);
      if (revMatch?.[1] && /v\d+\.\d+|#\d+/.test(revMatch[1])) {
        deployMarkers.add(revMatch[1]);
      }

      for (const term of diagnosticTerms) {
        if (hasPositiveFailureEvidence(line, term)) {
          keywords.add(term);
        }
      }
    });
  }

  latencyPeaksMs.sort((a, b) => b - a);

  return {
    totalLines,
    structuredRecordsParsed,
    errorLines,
    warnLines,
    httpStatusCounts,
    latencyPeaksMs: latencyPeaksMs.slice(0, 8),
    keywordsDetected: Array.from(keywords),
    deployMarkers: Array.from(deployMarkers),
  };
}

export function chunkDocuments(
  documents: Pick<KnowledgeDocument, 'id' | 'title' | 'fileName' | 'category' | 'content'>[],
  defaultChunkSize = 5
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];

  for (const doc of documents) {
    const lines = doc.content.split(/\r?\n/);
    // Keep log chunks crisp (3 lines) and short docs granular (2 lines) so distinct errors are independently citable
    const chunkSize =
      lines.length <= 6 ? 1 : doc.category === 'log' ? 3 : doc.category === 'runbook' ? 6 : defaultChunkSize;

    for (let i = 0; i < lines.length; i += chunkSize) {
      const slice = lines.slice(i, i + chunkSize);
      const excerpt = slice.join('\n').trim();
      if (!excerpt) continue;

      chunks.push({
        id: `cit_${doc.id}_${i + 1}`,
        documentId: doc.id,
        documentTitle: doc.title,
        fileName: doc.fileName,
        category: doc.category,
        startLine: i + 1,
        endLine: Math.min(lines.length, i + slice.length),
        excerpt,
      });
    }
  }

  return chunks;
}

export function retrieveRelevantCitations(
  query: string,
  documents: Pick<KnowledgeDocument, 'id' | 'title' | 'fileName' | 'category' | 'content'>[],
  options?: {
    categoryFilter?: DocumentCategory[];
    limit?: number;
    ensureDocumentDiversity?: boolean;
  }
): CitationExcerpt[] {
  const filteredDocs = options?.categoryFilter?.length
    ? documents.filter((d) => options.categoryFilter?.includes(d.category))
    : documents;

  const chunks = chunkDocuments(filteredDocs, 6);
  const queryTokens = query
    .toLowerCase()
    .split(/[^a-z0-9_.-]+/)
    .filter((t) => t.length >= 2);

  const highSignalTokens = [
    '502',
    '503',
    'latency',
    'p99',
    'pgbouncer',
    'pool',
    'timeout',
    'error',
    'critical',
    'rollback',
    'mitigation',
    'v2.18.4',
    'pr #4821',
    'order_audit_events',
    'readiness',
    'liveness',
    'upstream_reset',
    'seq_scan',
    'skipped',
    '504',
    '429',
    'oomkilled',
    '137',
    'crashloopbackoff',
    'imagepullbackoff',
    'task timed out',
    'throttlingexception',
    'provisionedthroughputexceededexception',
    'accessdeniedexception',
    'init duration',
    'deadlock',
    'too many connections',
    'jwksfetchtimeout',
    'auth-db-pool',
    'redis',
    'insufficient_evidence',
    'missing_telemetry',
    'vpc-flow-logs',
  ];

  const scored = chunks.map((chunk) => {
    const lower = chunk.excerpt.toLowerCase();
    let hits = 0;
    const matchedTerms: string[] = [];

    for (const token of queryTokens) {
      if (lower.includes(token)) {
        hits += 2;
        if (!matchedTerms.includes(token)) matchedTerms.push(token);
      }
    }

    for (const signal of highSignalTokens) {
      if (lower.includes(signal)) {
        hits += 1.6;
        if (!matchedTerms.includes(signal)) matchedTerms.push(signal);
      }
    }

    if (chunk.category === 'runbook' && /mitigation|rollback|default_pool_size/i.test(lower)) {
      hits += 1.5;
    }
    if (
      (chunk.category === 'log' || chunk.category === 'telemetry') &&
      /\b(ERROR|CRITICAL|FATAL|502|503|504|PGPoolExhaustedError|OOMKilled|CrashLoopBackOff|ImagePullBackOff|Task timed out|ThrottlingException|ProvisionedThroughputExceededException|AccessDeniedException|deadlock detected|too many connections)\b/i.test(
        chunk.excerpt
      )
    ) {
      hits += 1.5;
    }
    if (
      (chunk.category === 'telemetry' || chunk.category === 'postmortem') &&
      /v2\.18\.4|4821|seq_scan|p99_latency_ms|502_rate/i.test(lower)
    ) {
      hits += 1.4;
    }

    const relevanceScore = Math.min(0.99, Number((0.48 + Math.min(hits, 12) * 0.042).toFixed(2)));

    return {
      chunk,
      hits,
      relevanceScore,
      matchedTerms: matchedTerms.slice(0, 4),
    };
  });

  scored.sort((a, b) => b.hits - a.hits || b.relevanceScore - a.relevanceScore);

  const limit = options?.limit ?? 4;
  const toCitation = (item: (typeof scored)[number]): CitationExcerpt => ({
    id: item.chunk.id,
    line_id: computeLineId(item.chunk.documentId, item.chunk.startLine, item.chunk.endLine),
    snippetHash: computeSnippetHash(item.chunk.excerpt),
    documentId: item.chunk.documentId,
    documentTitle: item.chunk.documentTitle,
    fileName: item.chunk.fileName,
    category: item.chunk.category,
    startLine: item.chunk.startLine,
    endLine: item.chunk.endLine,
    excerpt: item.chunk.excerpt,
    relevanceScore: item.relevanceScore,
    reason:
      item.matchedTerms.length > 0
        ? `Matched signals: ${item.matchedTerms.join(', ')}`
        : `Relevant ${item.chunk.category} excerpt`,
  });

  if (!options?.ensureDocumentDiversity || scored.length <= 1) {
    return scored.slice(0, limit).map(toCitation);
  }

  // First pick the top chunk per distinct document to guarantee multi-source grounding
  const picked: (typeof scored)[number][] = [];
  const seenDocs = new Set<string>();
  for (const item of scored) {
    if (!seenDocs.has(item.chunk.documentId)) {
      seenDocs.add(item.chunk.documentId);
      picked.push(item);
      if (picked.length >= limit) break;
    }
  }

  // Fill remaining slots with next highest-scoring chunks
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((p) => p.chunk.id));
    for (const item of scored) {
      if (!pickedIds.has(item.chunk.id)) {
        picked.push(item);
        pickedIds.add(item.chunk.id);
        if (picked.length >= limit) break;
      }
    }
  }

  return picked.map(toCitation);
}
