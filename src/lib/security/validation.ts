import { NextRequest } from 'next/server';
import {
  ANALYZE_LIMITS,
  MAX_PASTED_LOG_BYTES,
  MAX_UPLOADED_DOC_BYTES,
} from '@/lib/security/limits';
import {
  AnalyzeIncidentRequest,
  DocumentCategory,
  SupportedFileExtension,
} from '@/types/opstrace';

export { ANALYZE_LIMITS, MAX_PASTED_LOG_BYTES, MAX_UPLOADED_DOC_BYTES };

const VALID_FILE_TYPES = new Set<SupportedFileExtension>(['md', 'txt', 'json', 'log']);
const VALID_CATEGORIES = new Set<DocumentCategory>(['runbook', 'log', 'telemetry', 'postmortem']);

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Strips non-printable ASCII control bytes (preserving tabs and newlines) so raw logs
 * remain safely treated as untrusted text rather than control payloads.
 */
export function sanitizeLogText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export async function readBoundedJsonBody(
  request: NextRequest,
  maxBytes = ANALYZE_LIMITS.maxBodyBytes
): Promise<ValidationResult<unknown>> {
  const declaredLen = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `Request payload exceeds ${Math.round(maxBytes / 1024)}KB limit.`,
    };
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `Request payload exceeds ${Math.round(maxBytes / 1024)}KB limit.`,
    };
  }

  if (!rawText.trim()) {
    return { ok: false, status: 400, error: 'Empty request body.' };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'Malformed JSON request body.' };
  }
}

export function validateAnalyzePayload(raw: unknown): ValidationResult<AnalyzeIncidentRequest> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Request payload must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;

  if (typeof body.query !== 'string' || !body.query.trim()) {
    return { ok: false, status: 400, error: 'Incident query is required and must be a non-empty string.' };
  }

  const cleanQuery = sanitizeLogText(body.query).trim();
  if (cleanQuery.length > ANALYZE_LIMITS.maxQueryChars) {
    return {
      ok: false,
      status: 413,
      error: `Query exceeds maximum length of ${ANALYZE_LIMITS.maxQueryChars} characters.`,
    };
  }

  if (body.documents !== undefined && !Array.isArray(body.documents)) {
    return { ok: false, status: 400, error: '`documents` must be an array.' };
  }

  const rawDocs = (body.documents as unknown[]) ?? [];
  if (rawDocs.length > ANALYZE_LIMITS.maxDocuments) {
    return {
      ok: false,
      status: 413,
      error: `Document count exceeds limit of ${ANALYZE_LIMITS.maxDocuments}.`,
    };
  }

  let totalChars = 0;
  let totalLines = 0;
  const documents: AnalyzeIncidentRequest['documents'] = [];

  for (let i = 0; i < rawDocs.length; i++) {
    const item = rawDocs[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, status: 400, error: `Document at index ${i} must be an object.` };
    }
    const d = item as Record<string, unknown>;
    if (
      typeof d.id !== 'string' ||
      !d.id.trim() ||
      typeof d.fileName !== 'string' ||
      !d.fileName.trim() ||
      typeof d.content !== 'string'
    ) {
      return {
        ok: false,
        status: 400,
        error: `Document at index ${i} requires string id, fileName, and content.`,
      };
    }

    const fileType = (typeof d.fileType === 'string' ? d.fileType : 'log') as SupportedFileExtension;
    const category = (typeof d.category === 'string' ? d.category : 'log') as DocumentCategory;
    if (!VALID_FILE_TYPES.has(fileType)) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported fileType "${String(d.fileType)}" at document index ${i}.`,
      };
    }
    if (!VALID_CATEGORIES.has(category)) {
      return {
        ok: false,
        status: 400,
        error: `Invalid category "${String(d.category)}" at document index ${i}.`,
      };
    }

    const cleanContent = sanitizeLogText(d.content);
    const contentBytes = Buffer.byteLength(cleanContent, 'utf8');
    if (
      cleanContent.length > ANALYZE_LIMITS.maxDocumentChars ||
      contentBytes > ANALYZE_LIMITS.maxDocumentBytes
    ) {
      return {
        ok: false,
        status: 413,
        error: `Document "${d.fileName}" exceeds ${Math.round(ANALYZE_LIMITS.maxDocumentBytes / 1024)} KB per-artifact limit.`,
      };
    }

    totalChars += cleanContent.length;
    totalLines += cleanContent.split(/\r?\n/).length;
    if (
      totalChars > ANALYZE_LIMITS.maxTotalContentChars ||
      totalLines > ANALYZE_LIMITS.maxTotalLines
    ) {
      return {
        ok: false,
        status: 413,
        error: `Aggregate workspace content exceeds size bounds (${ANALYZE_LIMITS.maxTotalLines} lines / ${ANALYZE_LIMITS.maxTotalContentChars} chars).`,
      };
    }

    documents.push({
      id: d.id.trim().slice(0, 128),
      title:
        typeof d.title === 'string' && d.title.trim()
          ? sanitizeLogText(d.title).trim().slice(0, 200)
          : d.fileName.trim().slice(0, 200),
      fileName: sanitizeLogText(d.fileName).trim().slice(0, 200),
      fileType,
      category,
      content: cleanContent,
    });
  }

  if (body.history !== undefined && !Array.isArray(body.history)) {
    return { ok: false, status: 400, error: '`history` must be an array.' };
  }

  const rawHistory = (body.history as unknown[]) ?? [];
  const history: AnalyzeIncidentRequest['history'] = rawHistory
    .slice(-ANALYZE_LIMITS.maxHistoryItems)
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
      const h = entry as Record<string, unknown>;
      if ((h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        return [{ role: h.role, content: sanitizeLogText(h.content).slice(0, 4000) }];
      }
      return [];
    });

  return {
    ok: true,
    data: {
      workspaceId:
        typeof body.workspaceId === 'string' && body.workspaceId.trim()
          ? body.workspaceId.trim().slice(0, 128)
          : 'ws_default',
      workspaceName:
        typeof body.workspaceName === 'string' && body.workspaceName.trim()
          ? sanitizeLogText(body.workspaceName).trim().slice(0, 128)
          : 'default-workspace',
      query: cleanQuery,
      documents,
      history,
      preferLocalEngine: Boolean(body.preferLocalEngine),
      useLiveCloudWatch:
        typeof body.useLiveCloudWatch === 'boolean' ? body.useLiveCloudWatch : undefined,
      cloudWatchLogGroup:
        typeof body.cloudWatchLogGroup === 'string' && body.cloudWatchLogGroup.trim()
          ? body.cloudWatchLogGroup.trim().slice(0, 256)
          : undefined,
    },
  };
}
