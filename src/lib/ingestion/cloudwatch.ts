import crypto from 'node:crypto';
import { AnalyzeIncidentRequest, IngestionMode } from '@/types/opstrace';

export type IngestedDocumentInput = AnalyzeIncidentRequest['documents'][number];

export interface CloudWatchConfig {
  logGroupName: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

export interface LogIngestionParams {
  workspaceName: string;
  query: string;
  documents: IngestedDocumentInput[];
  preferLive?: boolean;
  logGroupOverride?: string;
  lookbackMinutes?: number;
  fetchImpl?: typeof fetch;
}

export interface LogIngestionResult {
  mode: IngestionMode;
  documents: IngestedDocumentInput[];
  sourceLabel: string;
  eventsFetched: number;
  warning?: string;
}

export interface LogIngestionAdapter {
  readonly mode: IngestionMode;
  ingest(params: LogIngestionParams): Promise<LogIngestionResult>;
}

export function getAllowedCloudWatchLogGroups(): string[] {
  return (process.env.ALLOWED_CLOUDWATCH_LOG_GROUPS || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function validateRequestedCloudWatchLogGroup(
  requestedLogGroup?: string
): { ok: true; logGroup?: string } | { ok: false; status: 403; error: string } {
  const trimmed = requestedLogGroup?.trim();
  if (!trimmed) {
    return { ok: true };
  }

  const allowed = getAllowedCloudWatchLogGroups();
  if (allowed.length === 0 || !allowed.includes(trimmed)) {
    return {
      ok: false,
      status: 403,
      error:
        'Requested CloudWatch logGroupName is not permitted by server ALLOWED_CLOUDWATCH_LOG_GROUPS allowlist.',
    };
  }

  return { ok: true, logGroup: trimmed };
}

export function resolveCloudWatchConfig(logGroupOverride?: string): CloudWatchConfig | null {
  const overrideCheck = validateRequestedCloudWatchLogGroup(logGroupOverride);
  if (!overrideCheck.ok) {
    return null;
  }

  const logGroupName = (overrideCheck.logGroup || process.env.CLOUDWATCH_LOG_GROUP || '').trim();
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim();
  const sessionToken = (process.env.AWS_SESSION_TOKEN || '').trim() || undefined;
  const region = (
    process.env.AWS_REGION ||
    process.env.AWS_DEFAULT_REGION ||
    'us-east-1'
  ).trim();

  if (!logGroupName || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    logGroupName,
    region,
    accessKeyId,
    secretAccessKey,
    sessionToken,
  };
}

export function getLogIngestionStatus(): {
  cloudwatchConfigured: boolean;
  ingestionMode: IngestionMode;
} {
  const cfg = resolveCloudWatchConfig();
  return {
    cloudwatchConfigured: Boolean(cfg),
    ingestionMode: cfg ? 'LIVE' : 'SIMULATED',
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

export function signAwsSigV4Headers(params: {
  method: 'POST';
  host: string;
  region: string;
  service: string;
  target: string;
  body: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const contentType = 'application/x-amz-json-1.1';
  const payloadHash = sha256Hex(params.body);

  const headerPairs: Array<[string, string]> = [
    ['content-type', contentType],
    ['host', params.host],
    ['x-amz-date', amzDate],
    ...(params.sessionToken ? ([['x-amz-security-token', params.sessionToken]] as Array<[string, string]>) : []),
    ['x-amz-target', params.target],
  ];
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');

  const canonicalRequest = [
    params.method,
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${params.service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, params.service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return {
    'Content-Type': contentType,
    'X-Amz-Date': amzDate,
    'X-Amz-Target': params.target,
    ...(params.sessionToken ? { 'X-Amz-Security-Token': params.sessionToken } : {}),
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export class SimulatedLogIngestionAdapter implements LogIngestionAdapter {
  readonly mode: IngestionMode = 'SIMULATED';

  async ingest(params: LogIngestionParams): Promise<LogIngestionResult> {
    return {
      mode: 'SIMULATED',
      documents: params.documents,
      sourceLabel: `simulated:${params.workspaceName}`,
      eventsFetched: 0,
    };
  }
}

export class LiveCloudWatchIngestionAdapter implements LogIngestionAdapter {
  readonly mode: IngestionMode = 'LIVE';

  constructor(private readonly config: CloudWatchConfig) {}

  async ingest(params: LogIngestionParams): Promise<LogIngestionResult> {
    const fetchFn = params.fetchImpl ?? fetch;
    const lookbackMs = Math.max(1, Math.min(180, params.lookbackMinutes ?? 30)) * 60_000;
    const startTime = Date.now() - lookbackMs;

    const host = `logs.${this.config.region}.amazonaws.com`;
    const body = JSON.stringify({
      logGroupName: this.config.logGroupName,
      startTime,
      limit: 50,
    });

    const headers = signAwsSigV4Headers({
      method: 'POST',
      host,
      region: this.config.region,
      service: 'logs',
      target: 'Logs_20140328.FilterLogEvents',
      body,
      accessKeyId: this.config.accessKeyId,
      secretAccessKey: this.config.secretAccessKey,
      sessionToken: this.config.sessionToken,
    });

    const res = await fetchFn(`https://${host}/`, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        `CloudWatch FilterLogEvents failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`
      );
    }

    const payload = (await res.json()) as {
      events?: Array<{ timestamp?: number; logStreamName?: string; message?: string }>;
    };

    const events = Array.isArray(payload.events) ? payload.events : [];
    const lines = events
      .map((ev) => {
        const ts = typeof ev.timestamp === 'number' ? new Date(ev.timestamp).toISOString() : '';
        const stream = ev.logStreamName ? `[${ev.logStreamName}]` : '';
        const msg = (ev.message ?? '').replace(/[\r\n]+/g, ' ').trim();
        return [ts, stream, msg].filter(Boolean).join(' ');
      })
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      return {
        mode: 'LIVE',
        documents: params.documents,
        sourceLabel: `cloudwatch:${this.config.logGroupName}`,
        eventsFetched: 0,
        warning: `No CloudWatch events matched in ${this.config.logGroupName} within the last ${params.lookbackMinutes ?? 30}m; retained workspace artifacts.`,
      };
    }

    const liveDoc: IngestedDocumentInput = {
      id: `doc_cw_${sha256Hex(this.config.logGroupName).slice(0, 8)}`,
      title: `CloudWatch Stream (${this.config.logGroupName})`,
      fileName: `cloudwatch-${this.config.logGroupName.replace(/[^a-z0-9._-]+/gi, '_')}.log`,
      fileType: 'log',
      category: 'log',
      content: lines.join('\n'),
    };

    const existingWithoutSameId = params.documents.filter((d) => d.id !== liveDoc.id);
    return {
      mode: 'LIVE',
      documents: [liveDoc, ...existingWithoutSameId],
      sourceLabel: `cloudwatch:${this.config.logGroupName}`,
      eventsFetched: lines.length,
    };
  }
}

/**
 * Selects Live CloudWatch ingestion when configured (and not opted out) or falls back
 * honestly to SIMULATED mode if credentials/permissions/streams are unavailable.
 */
export async function ingestIncidentLogs(params: LogIngestionParams): Promise<LogIngestionResult> {
  const simulated = new SimulatedLogIngestionAdapter();
  const shouldTryLive = params.preferLive !== false;
  const cwConfig = shouldTryLive ? resolveCloudWatchConfig(params.logGroupOverride) : null;

  if (!cwConfig) {
    const base = await simulated.ingest(params);
    if (params.preferLive) {
      return {
        ...base,
        warning:
          'CloudWatch credentials or CLOUDWATCH_LOG_GROUP are not configured; fell back to SIMULATED mode.',
      };
    }
    return base;
  }

  try {
    const liveAdapter = new LiveCloudWatchIngestionAdapter(cwConfig);
    return await liveAdapter.ingest(params);
  } catch (err) {
    const base = await simulated.ingest(params);
    return {
      ...base,
      warning: `Live CloudWatch pull unavailable (${err instanceof Error ? err.message : 'unknown error'}); fell back to SIMULATED mode.`,
    };
  }
}
