/**
 * Secret & credential redaction before sending untrusted incident logs, queries,
 * or conversation history to external LLM providers (Amazon Bedrock / OpenAI).
 */

export interface RedactionResult {
  sanitized: string;
  redactions: number;
}

const REDACTION_RULES: Array<{ pattern: RegExp; replace: string }> = [
  // PEM private key blocks (preserve line structure by redacting key body)
  {
    pattern:
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: '[REDACTED_PRIVATE_KEY]',
  },
  // AWS Access Key IDs (AKIA / ASIA / AROA / AIDA / ABIA / ACCA)
  {
    pattern: /\b(?:AKIA|ASIA|AROA|AIDA|ABIA|ACCA)[A-Z0-9]{16}\b/g,
    replace: '[REDACTED_AWS_ACCESS_KEY]',
  },
  // AWS Bedrock API bearer tokens (bedrock-api-key-... / ABSK...)
  {
    pattern: /\b(?:bedrock-api-key-[A-Za-z0-9+/=_-]{16,}|ABSK[A-Za-z0-9+/=_-]{16,})\b/g,
    replace: '[REDACTED_BEDROCK_TOKEN]',
  },
  // HTTP Authorization headers (Bearer / Basic / AWS4-HMAC-SHA256)
  {
    pattern: /\b(Authorization\s*:\s*)(?:Bearer|Basic|AWS4-HMAC-SHA256)\s+[^\r\n]+/gi,
    replace: '$1[REDACTED_AUTH_HEADER]',
  },
  // Standalone Bearer tokens
  {
    pattern: /\b(Bearer\s+)[A-Za-z0-9._+/=-]{16,}\b/gi,
    replace: '$1[REDACTED_TOKEN]',
  },
  // JSON Web Tokens (three dot-separated base64url segments starting with eyJ)
  {
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: '[REDACTED_JWT]',
  },
  // Common SaaS / GitHub / Slack / OpenAI / Anthropic tokens
  {
    pattern: /\b(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    replace: '[REDACTED_API_KEY]',
  },
  // Embedded credentials in connection URIs (e.g. postgres://user:pass@host)
  {
    pattern:
      /((?:postgres(?:ql)?|mysql|redis|rediss|mongodb(?:\+srv)?|amqps?|https?):\/\/[^:\s/@]+:)([^@\s]+)(@)/gi,
    replace: '$1[REDACTED_PASSWORD]$3',
  },
  // Email addresses (must run after URI password extraction cleanly)
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replace: '[REDACTED_EMAIL]',
  },
  // IPv4 addresses (leave timestamps unaffected)
  {
    pattern:
      /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
    replace: '[REDACTED_IP]',
  },
  // IPv6 addresses (>=3 colons or :: compressed so HH:MM:SS timestamps never match)
  {
    pattern:
      /(?<![A-Za-z0-9:])(?:(?:[0-9a-fA-F]{1,4}:){3,7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{0,4}:){1,6}:[0-9a-fA-F]{0,4})\b/g,
    replace: '[REDACTED_IP]',
  },
  // Explicit key=value / key: value credential fields (avoid re-matching [REDACTED...)
  {
    pattern:
      /(\b(?:aws_secret_access_key|aws_session_token|aws_bearer_token_bedrock|secret_access_key|secret_key|private_key|api_key|apikey|access_token|refresh_token|client_secret|password|passwd|pwd|db_pass|db_password|signing_secret)\b\s*[:=]\s*)(?!\[REDACTED)(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s,;}\]]+)/gi,
    replace: '$1[REDACTED_SECRET]',
  },
];

/**
 * Redacts credentials, tokens, private keys, and URL passwords from arbitrary log text.
 */
export function redactSecrets(input: string): RedactionResult {
  if (!input) return { sanitized: '', redactions: 0 };

  let sanitized = input;
  let redactions = 0;

  for (const rule of REDACTION_RULES) {
    sanitized = sanitized.replace(rule.pattern, (...args) => {
      redactions += 1;
      // Support $1/$3 capture replacement cleanly
      const groups = args.slice(1, -2);
      return rule.replace.replace(/\$(\d+)/g, (_, idxStr: string) => {
        const idx = Number(idxStr) - 1;
        return typeof groups[idx] === 'string' ? groups[idx] : '';
      });
    });
  }

  return { sanitized, redactions };
}

export function redactLinesPreservingCount(content: string): {
  lines: string[];
  redactions: number;
} {
  const rawLines = content.split(/\r?\n/);
  let redactions = 0;
  const lines = rawLines.map((line) => {
    const res = redactSecrets(line);
    redactions += res.redactions;
    return res.sanitized;
  });
  return { lines, redactions };
}
