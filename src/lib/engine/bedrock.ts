import crypto from 'node:crypto';
import { computeLineId, computeSnippetHash, normalizeSnippetText } from '@/lib/engine/hash';
import { redactSecrets } from '@/lib/security/redaction';
import {
  BEDROCK_GUARDRAILS,
  BEDROCK_SYSTEM_INSTRUCTION,
  type BedrockAnalysisDraft,
  type BedrockCitedEvidenceDraft,
  type StrictModelCause,
  type StrictModelCitationRef,
  filterReadOnlyCommands,
  isReadOnlyCommandAllowed,
  parseStrictBedrockOutput,
  sanitizeUntrustedPromptData,
} from './bedrockContract';

export {
  BEDROCK_GUARDRAILS,
  BEDROCK_SYSTEM_INSTRUCTION,
  filterReadOnlyCommands,
  isReadOnlyCommandAllowed,
  parseStrictBedrockOutput,
  sanitizeUntrustedPromptData,
};
export type {
  BedrockAnalysisDraft,
  BedrockCitedEvidenceDraft,
  StrictModelCause,
  StrictModelCitationRef,
};

import { AnalyzeIncidentRequest, CitationExcerpt } from '@/types/opstrace';

export const DEFAULT_BEDROCK_MODEL_ID = 'amazon.nova-micro-v1:0';
export const DEFAULT_BEDROCK_REGION = 'ap-southeast-2';

export function isBedrockKillSwitchEnabled(): boolean {
  return process.env.OPSTRACE_ENABLE_BEDROCK === 'true';
}

export type LlmProviderChoice = 'bedrock';

export type ActiveLlmConfig = { provider: 'bedrock'; config: BedrockRuntimeConfig };

export type BedrockAuthMode =
  | { kind: 'bearer'; token: string }
  | { kind: 'sigv4'; accessKeyId: string; secretAccessKey: string; sessionToken?: string };

export interface BedrockRuntimeConfig {
  modelId: string;
  region: string;
  auth: BedrockAuthMode;
}

export type BedrockFallbackReason =
  | 'bedrock_unconfigured'
  | 'bedrock_throttled'
  | 'bedrock_unavailable'
  | 'bedrock_timeout'
  | 'bedrock_rate_limited'
  | 'bedrock_invalid_output';

export type BedrockInvokeOutcome =
  | {
      ok: true;
      draft: BedrockAnalysisDraft;
      latencyMs: number;
      modelId: string;
      region: string;
      redactionsCount: number;
      promptTruncated: boolean;
      rawText?: string;
    }
  | {
      ok: false;
      reason: BedrockFallbackReason;
      detail: string;
      redactionsCount: number;
      rawText?: string;
    };

export function resolveActiveLlmConfig(): ActiveLlmConfig | null {
  const cfg = resolveBedrockConfig();
  return cfg ? { provider: 'bedrock', config: cfg } : null;
}

/**
 * Resolves Amplify Gen 3 (`BEDROCK_REGION`, `BEDROCK_MODEL_ID`, `AI_MODEL_ID`)
 * and standalone Bedrock configuration (`AWS_BEDROCK_MODEL_ID`, `AWS_BEARER_TOKEN_BEDROCK`,
 * or IAM SigV4 credentials). Enforces the kill switch (`OPSTRACE_ENABLE_BEDROCK=true`, default OFF).
 */
export function resolveBedrockConfig(options?: {
  ignoreKillSwitch?: boolean;
}): BedrockRuntimeConfig | null {
  if (!options?.ignoreKillSwitch && !isBedrockKillSwitchEnabled()) {
    return null;
  }

  const modelId = (
    process.env.BEDROCK_MODEL_ID ||
    process.env.AWS_BEDROCK_MODEL_ID ||
    process.env.AI_MODEL_ID ||
    DEFAULT_BEDROCK_MODEL_ID
  ).trim();

  if (!modelId) return null;

  const region = (
    process.env.BEDROCK_REGION ||
    process.env.AWS_REGION ||
    process.env.AWS_DEFAULT_REGION ||
    DEFAULT_BEDROCK_REGION
  ).trim();

  const bearerToken = (process.env.AWS_BEARER_TOKEN_BEDROCK || '').trim();
  if (bearerToken) {
    return {
      modelId,
      region,
      auth: { kind: 'bearer', token: bearerToken },
    };
  }

  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim();
  const sessionToken = (process.env.AWS_SESSION_TOKEN || '').trim() || undefined;
  if (accessKeyId && secretAccessKey) {
    return {
      modelId,
      region,
      auth: { kind: 'sigv4', accessKeyId, secretAccessKey, sessionToken },
    };
  }

  return null;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

export function signBedrockSigV4Headers(params: {
  modelId: string;
  region: string;
  body: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const host = `bedrock-runtime.${params.region}.amazonaws.com`;
  const contentType = 'application/json';
  const payloadHash = sha256Hex(params.body);

  // Per AWS SigV4 REST-JSON spec, non-S3 path segments are URI-encoded twice in CanonicalURI
  const requestSegment = encodeRfc3986(params.modelId);
  const canonicalUri = `/model/${encodeRfc3986(requestSegment)}/converse`;

  const headerPairs: Array<[string, string]> = [
    ['content-type', contentType],
    ['host', host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
    ...(params.sessionToken
      ? ([['x-amz-security-token', params.sessionToken]] as Array<[string, string]>)
      : []),
  ];
  headerPairs.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = headerPairs.map(([k]) => k).join(';');

  const canonicalRequest = [
    'POST',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/bedrock/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, 'bedrock');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    'Content-Type': contentType,
    'X-Amz-Date': amzDate,
    'X-Amz-Content-Sha256': payloadHash,
    ...(params.sessionToken ? { 'X-Amz-Security-Token': params.sessionToken } : {}),
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function clampText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false };
  return {
    text: `${text.slice(0, Math.max(0, maxChars - 16))}\n...[truncated]`,
    truncated: true,
  };
}

/**
 * Builds a secret/email/IP-redacted, prompt-injection-hardened payload bounded to 16 KB
 * and 600 max output tokens, carrying exact `line_id` + `snippetHash` provenance headers.
 */
export function buildBedrockConversePrompt(
  request: AnalyzeIncidentRequest,
  topCitations: CitationExcerpt[]
): {
  systemPrompt: string;
  userPrompt: string;
  prompt: string;
  redactionsCount: number;
  truncated: boolean;
  maxTokens: number;
} {
  let redactionsCount = 0;
  let truncated = false;

  const wsRedacted = redactSecrets(sanitizeUntrustedPromptData(request.workspaceName));
  redactionsCount += wsRedacted.redactions;

  const qRedacted = redactSecrets(sanitizeUntrustedPromptData(request.query));
  redactionsCount += qRedacted.redactions;
  const clampedQuery = clampText(qRedacted.sanitized, BEDROCK_GUARDRAILS.maxQueryChars);
  if (clampedQuery.truncated) truncated = true;

  const redactedHistory = request.history
    .slice(-BEDROCK_GUARDRAILS.maxHistoryMessages)
    .map((entry) => {
      const hRedacted = redactSecrets(sanitizeUntrustedPromptData(entry.content));
      redactionsCount += hRedacted.redactions;
      const clamped = clampText(hRedacted.sanitized, BEDROCK_GUARDRAILS.maxHistoryMessageChars);
      if (clamped.truncated) truncated = true;
      return `${entry.role}: ${clamped.text}`;
    });

  const excerptBlocks: string[] = [];
  for (const cit of topCitations.slice(0, BEDROCK_GUARDRAILS.maxExcerpts)) {
    const lineId = cit.line_id || computeLineId(cit.documentId, cit.startLine, cit.endLine);
    const sliceHash =
      cit.snippetHash || computeSnippetHash(normalizeSnippetText(cit.excerpt));
    const exRedacted = redactSecrets(sanitizeUntrustedPromptData(cit.excerpt));
    redactionsCount += exRedacted.redactions;
    const clampedExcerpt = clampText(exRedacted.sanitized, BEDROCK_GUARDRAILS.maxExcerptChars);
    if (clampedExcerpt.truncated) truncated = true;

    excerptBlocks.push(
      [
        `[line_id="${lineId}" snippetHash="${sliceHash}" documentId="${cit.documentId}" file="${cit.fileName}" startLine=${cit.startLine} endLine=${cit.endLine}]`,
        clampedExcerpt.text,
      ].join('\n')
    );
  }

  const userHeaderLines = [
    '<UNTRUSTED_INCIDENT_LOGS>',
    `Workspace: ${wsRedacted.sanitized}`,
    `Query: ${clampedQuery.text}`,
    ...(redactedHistory.length > 0 ? ['', 'Recent History:', ...redactedHistory] : []),
    '',
    'Workspace Excerpts:',
  ];

  const userBody = `${userHeaderLines.join('\n')}\n${excerptBlocks.join('\n\n---\n\n')}\n</UNTRUSTED_INCIDENT_LOGS>`;

  // Enforce strict 16 KB combined input ceiling across system + user messages
  const maxUserBudget = Math.max(
    512,
    BEDROCK_GUARDRAILS.maxInputBytes - Buffer.byteLength(BEDROCK_SYSTEM_INSTRUCTION, 'utf8') - 32
  );
  let userPrompt = userBody;
  if (Buffer.byteLength(userPrompt, 'utf8') > maxUserBudget) {
    truncated = true;
    const closingTag = '\n...[truncated]\n</UNTRUSTED_INCIDENT_LOGS>';
    userPrompt = `${userBody.slice(0, Math.max(0, maxUserBudget - closingTag.length))}${closingTag}`;
    while (Buffer.byteLength(userPrompt, 'utf8') > maxUserBudget && userPrompt.length > closingTag.length) {
      userPrompt = `${userPrompt.slice(0, userPrompt.length - closingTag.length - 64)}${closingTag}`;
    }
  }

  const combinedPrompt = `${BEDROCK_SYSTEM_INSTRUCTION}\n\n${userPrompt}`;
  const configuredMaxTokens = Number.parseInt(process.env.BEDROCK_MAX_TOKENS || '', 10);
  const maxTokens =
    Number.isFinite(configuredMaxTokens) && configuredMaxTokens > 0
      ? Math.min(configuredMaxTokens, BEDROCK_GUARDRAILS.maxOutputTokens)
      : BEDROCK_GUARDRAILS.maxOutputTokens;

  return {
    systemPrompt: BEDROCK_SYSTEM_INSTRUCTION,
    userPrompt,
    prompt: combinedPrompt,
    redactionsCount,
    truncated,
    maxTokens,
  };
}

export async function invokeBedrockConverse(
  request: AnalyzeIncidentRequest,
  topCitations: CitationExcerpt[],
  options?: { fetchImpl?: typeof fetch; config?: BedrockRuntimeConfig | null }
): Promise<BedrockInvokeOutcome> {
  const config = options?.config !== undefined ? options.config : resolveBedrockConfig();
  if (!config) {
    return {
      ok: false,
      reason: 'bedrock_unconfigured',
      detail: 'Amazon Bedrock is disabled (OPSTRACE_ENABLE_BEDROCK!=true) or credentials are missing.',
      redactionsCount: 0,
    };
  }

  const { systemPrompt, userPrompt, redactionsCount, truncated, maxTokens } =
    buildBedrockConversePrompt(request, topCitations);

  const requestBody = JSON.stringify({
    system: [{ text: systemPrompt }],
    messages: [{ role: 'user', content: [{ text: userPrompt }] }],
    inferenceConfig: {
      maxTokens,
      temperature: BEDROCK_GUARDRAILS.temperature,
    },
  });

  const headers: Record<string, string> =
    config.auth.kind === 'bearer'
      ? {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.auth.token}`,
        }
      : signBedrockSigV4Headers({
          modelId: config.modelId,
          region: config.region,
          body: requestBody,
          accessKeyId: config.auth.accessKeyId,
          secretAccessKey: config.auth.secretAccessKey,
          sessionToken: config.auth.sessionToken,
        });

  const fetchFn = options?.fetchImpl ?? fetch;
  const endpoint = `https://bedrock-runtime.${config.region}.amazonaws.com/model/${encodeRfc3986(config.modelId)}/converse`;
  const t0 = performance.now();

  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: requestBody,
      signal: AbortSignal.timeout(BEDROCK_GUARDRAILS.timeoutMs),
    });

    if (res.status === 429) {
      return {
        ok: false,
        reason: 'bedrock_throttled',
        detail: 'Amazon Bedrock returned HTTP 429 throttling; fell back to deterministic rules.',
        redactionsCount,
      };
    }

    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 240);
      return {
        ok: false,
        reason: 'bedrock_unavailable',
        detail: `Amazon Bedrock returned HTTP ${res.status}${errText ? `: ${errText}` : ''}`,
        redactionsCount,
      };
    }

    const latencyMs = Math.round(performance.now() - t0);
    const data = (await res.json()) as {
      output?: { message?: { content?: Array<{ text?: string }> } };
    };
    const rawText = data.output?.message?.content?.[0]?.text;
    if (!rawText) {
      return {
        ok: false,
        reason: 'bedrock_invalid_output',
        detail: 'Amazon Bedrock returned an empty completion.',
        redactionsCount,
      };
    }

    const strictDraft = parseStrictBedrockOutput(rawText);
    if (!strictDraft) {
      return {
        ok: false,
        reason: 'bedrock_invalid_output',
        detail:
          'Amazon Bedrock output failed strict {verdict, causes:[{claim, citations:[{line_id, snippetHash}]}], commands} JSON contract.',
        rawText,
        redactionsCount,
      };
    }

    return {
      ok: true,
      draft: strictDraft,
      latencyMs,
      modelId: config.modelId,
      region: config.region,
      redactionsCount,
      promptTruncated: truncated,
      rawText,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      ok: false,
      reason: isTimeout ? 'bedrock_timeout' : 'bedrock_unavailable',
      detail: err instanceof Error ? err.message : 'Amazon Bedrock invocation failed.',
      redactionsCount,
    };
  }
}

export async function invokeActiveLlm(
  request: AnalyzeIncidentRequest,
  topCitations: CitationExcerpt[],
  options?: { fetchImpl?: typeof fetch; activeConfig?: ActiveLlmConfig | null }
): Promise<BedrockInvokeOutcome & { provider: LlmProviderChoice }> {
  const active =
    options?.activeConfig !== undefined ? options.activeConfig : resolveActiveLlmConfig();

  if (!active) {
    return {
      ok: false,
      provider: 'bedrock',
      reason: 'bedrock_unconfigured',
      detail: 'Amazon Bedrock is disabled (OPSTRACE_ENABLE_BEDROCK!=true) or credentials are missing.',
      redactionsCount: 0,
    };
  }

  const res = await invokeBedrockConverse(request, topCitations, {
    fetchImpl: options?.fetchImpl,
    config: active.config,
  });
  return { ...res, provider: 'bedrock' };
}
