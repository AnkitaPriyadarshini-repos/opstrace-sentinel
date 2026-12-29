/**
 * General negation, zero-count, and healthy-status filtering for log forensics.
 * Ensures healthy stats ("no OOMKilled", "exit 137 count=0", "cl_waiting=0",
 * "no upstream_reset observed") do not trigger false-positive SEV-1 diagnoses.
 */

const POSITIVE_FAILURE_NO_NOT_PHRASE_RX =
  /\b(?:no\s+(?:space(?:\s+left(?:\s+on\s+device)?)?|servers?(?:\s+(?:available|could\s+be\s+reached))?|route(?:\s+to\s+host)?|such\s+(?:file|host|object|key)|healthy\s+upstream)|not\s+(?:enough|available|found|ready|reachable|responding|authorized|allowed|valid))\b/gi;

const PRECEDING_NEGATION_RX =
  /(?:^|[\s:(\[{"'])(?:no|not|never|none|zero|without|absent|cleared|resolved|fixed|prevented|free\s+of|did\s+not(?:\s+\w+)?)\b(?:\s+[a-z0-9_-]+){0,3}\s*$/i;

const PRECEDING_ZERO_COUNT_RX =
  /(?:^|[\s:(\[{"'])0(?:\.0+)?(?:\s+(?:events?|errors?|failures?|occurrences?|incidents?|restarts?|timeouts?|dropped|rejected|active))?\s*$/i;

const TRAILING_ZERO_OR_FALSE_RX =
  /^\s*(?:["']?\s*[:=]\s*(?:false|null|none|0(?:\.0+)?)\b|(?:[a-z_]+\s+){0,2}(?:count|total|rate|pct|ratio)\s*[=:]\s*0(?:\.0+)?\b)/i;

const TRAILING_HEALTHY_OR_NEGATED_RX =
  /^\s*(?:[a-z0-9_-]+\s+){0,2}(?:absent|cleared|resolved|recovered|healthy|ok|normal|passed|within\s+threshold|not\s+observed|not\s+detected|never\s+observed|never\s+occurred|did\s+not\s+occur|none\s+observed|0\s+detected|0\s+events?)\b/i;

const HEALTHY_CLAUSE_MARKER_RX =
  /\b(?:stats\s+ok|status\s*[=:]\s*(?:ok|healthy|200)|healthcheck(?:\s+(?:ok|passed))?|check(?:s)?\s+(?:ok|passed)|all\s+checks?\s+passed|within\s+threshold|no\s+errors?(?:\s+(?:found|observed|detected))?|0\s+errors?|errors?\s*[=:]\s*0|failures?\s*[=:]\s*0)\b/i;

const EXPLICIT_SEVERE_TOKEN_RX = /\b(?:ERROR|CRITICAL|FATAL|ALERT|PANIC)\b/i;
const INFO_OR_OK_PREFIX_RX =
  /^\s*(?:\[?\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}[^\s\]]*\]?\s+)?(?:\[\s*)?(?:INFO|DEBUG|TRACE|OK|HEALTH)\b/i;

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toGlobalRegex(pattern: RegExp | string): RegExp {
  if (typeof pattern === 'string') {
    const escaped = escapeRegex(pattern.trim());
    return new RegExp(`\\b${escaped}\\b`, 'gi');
  }
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

function findClauseBounds(line: string, start: number, end: number): { cStart: number; cEnd: number } {
  let cStart = 0;
  for (let i = start - 1; i >= 0; i--) {
    const ch = line[i];
    if (ch === ',' || ch === ';' || ch === '|' || ch === '\n' || ch === '\r') {
      cStart = i + 1;
      break;
    }
  }
  let cEnd = line.length;
  for (let i = end; i < line.length; i++) {
    const ch = line[i];
    if (ch === ',' || ch === ';' || ch === '|' || ch === '\n' || ch === '\r') {
      cEnd = i;
      break;
    }
  }
  return { cStart, cEnd };
}

/**
 * Returns true if `line` contains at least one POSITIVE (non-negated, non-zero-count,
 * non-healthy-summary) occurrence of `pattern`.
 */
export function hasPositiveFailureEvidence(line: string, pattern: RegExp | string): boolean {
  if (!line || !line.trim()) return false;

  const rx = toGlobalRegex(pattern);
  const matches: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = rx.exec(line)) !== null) {
    const start = m.index;
    const end = m.index + m[0].length;
    matches.push({ start, end });
    if (m[0].length === 0) {
      rx.lastIndex += 1;
    }
  }

  if (matches.length === 0) return false;

  // Detect JSON-style zero/ok metric records like {"level":"INFO","event":"OOMKilled","count":0}
  if (line.trim().startsWith('{') && line.trim().endsWith('}')) {
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        const lvl = String(obj.level ?? obj.severity ?? obj.status ?? '').toUpperCase();
        const isZeroCountRecord =
          obj.count === 0 ||
          obj.errors === 0 ||
          obj.failures === 0 ||
          obj.ok === true ||
          obj.healthy === true;
        if (isZeroCountRecord && /^(|INFO|DEBUG|TRACE|OK|HEALTH)$/.test(lvl)) {
          return false;
        }
      }
    } catch {
      // Non-JSON; continue with clause analysis
    }
  }

  const lineHasSevereLevel = EXPLICIT_SEVERE_TOKEN_RX.test(line);
  const lineStartsHealthyInfo = INFO_OR_OK_PREFIX_RX.test(line) && !lineHasSevereLevel;

  for (const { start, end } of matches) {
    const { cStart, cEnd } = findClauseBounds(line, start, end);
    const clauseText = line.slice(cStart, cEnd);
    const matchedText = line.slice(start, end);
    const beforeWindow = line.slice(Math.max(cStart, start - 56), start);
    const afterWindow = line.slice(end, Math.min(cEnd, end + 56));

    const normalizedMatched = matchedText.replace(POSITIVE_FAILURE_NO_NOT_PHRASE_RX, '__failure_phrase__');
    const normalizedBefore = beforeWindow.replace(POSITIVE_FAILURE_NO_NOT_PHRASE_RX, '__failure_phrase__');

    // 0. Internal negation inside multi-word match spans (e.g. "vpc flow check: no REJECT", "0 errors", "not observed")
    if (
      /\b(?:no|zero|without|absent|cleared|resolved)\s+[a-z0-9_-]+\s*$/i.test(normalizedMatched) ||
      /\b(?:not\s+(?:observed|detected|found\s+ok)|did\s+not\s+occur|never\s+(?:occurred|observed)|none\s+observed)\b/i.test(
        normalizedMatched
      ) ||
      /\b(?:check(?:s)?\s+(?:ok|passed)|stats\s+ok|no\s+errors?)\b/i.test(normalizedMatched)
    ) {
      continue;
    }

    // 1. Direct preceding negation ("no OOMKilled", "without deadlock", "0 occurrences of ...")
    if (PRECEDING_NEGATION_RX.test(normalizedBefore) || PRECEDING_ZERO_COUNT_RX.test(normalizedBefore)) {
      continue;
    }

    // 2. Trailing zero count / falsy flag ("exit 137 count=0", "cl_waiting=0", "502: 0", "oomKilled: false")
    if (TRAILING_ZERO_OR_FALSE_RX.test(afterWindow)) {
      continue;
    }

    // 3. Trailing healthy/resolved qualifier ("upstream_reset absent", "CrashLoopBackOff cleared")
    if (TRAILING_HEALTHY_OR_NEGATED_RX.test(afterWindow)) {
      continue;
    }

    // 4. Healthy summary marker in same clause without explicit severe log level
    //    (e.g. "INFO pgbouncer stats ok cl_waiting=0", "healthcheck passed ...")
    if (!lineHasSevereLevel && HEALTHY_CLAUSE_MARKER_RX.test(clauseText)) {
      continue;
    }

    // 5. Line explicitly begins at INFO/OK level and clause asserts zero counts anywhere
    if (lineStartsHealthyInfo && /\b(?:count|errors?|failures?|waiting|timeouts?)\s*[=:]\s*0(?:\.0+)?\b/i.test(clauseText)) {
      continue;
    }

    return true;
  }

  return false;
}
