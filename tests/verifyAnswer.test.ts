import { describe, expect, it } from 'vitest';
import {
  buildVerifySafePrompt,
  formatRedactionCountSummary,
  MAX_VERIFY_AI_ANSWER_BYTES,
  MAX_VERIFY_LOG_BYTES,
  verifyExternalAiAnswer,
} from '@/lib/verify/verifyAnswer';

const SAMPLE_RAW_LOG = [
  '2026-12-18T06:10:01Z INFO token-service health=ok user=alice@example.org client_ip=198.51.100.12',
  '2026-12-18T06:12:14Z ERROR token-service err="JWKSFetchTimeout: TLS handshake timeout connecting to idp-jwks.internal:443 after 8000ms" api_key=sk-testsecret99999999',
  '2026-12-18T06:12:19Z INFO health-checker errors=0 failed=0 status="no upstream timeout observed"',
  '2026-12-18T06:12:25Z INFO metrics-agent request_rate=412rps region=ap-southeast-2',
].join('\n');

describe('Verify Mode (browser-only safe-prompt builder + citation gate)', () => {
  it('redacts emails, IPs, and token/secret patterns and reports exact category counts', () => {
    const built = buildVerifySafePrompt({
      rawLogText: SAMPLE_RAW_LOG,
      fileName: 'auth-edge.log',
      question: 'Why are logins timing out for alice@example.org from 203.0.113.5?',
    });

    expect(built.redactionCounts.emails).toBe(1);
    expect(built.redactionCounts.ips).toBe(1);
    expect(built.redactionCounts.tokensOrSecrets).toBe(1);
    expect(built.redactionCounts.total).toBe(3);

    expect(formatRedactionCountSummary(built.redactionCounts)).toBe(
      'redacted 1 email, 1 IP, 1 token pattern'
    );

    expect(built.redactedLogText).not.toContain('alice@example.org');
    expect(built.redactedLogText).not.toContain('198.51.100.12');
    expect(built.redactedLogText).not.toContain('sk-testsecret99999999');

    expect(built.copyReadyPrompt).not.toContain('alice@example.org');
    expect(built.copyReadyPrompt).not.toContain('203.0.113.5');
    expect(built.taggedLinesPreview[1]).toMatch(/^\[L2#[0-9a-f]{6}\]\s/);
  });

  it('resolves short [L#hash] tags to verify_doc line_id and fnv_<16-hex> digest', () => {
    const built = buildVerifySafePrompt({ rawLogText: SAMPLE_RAW_LOG });
    const l2 = built.lineMap[2];

    const aiJson = JSON.stringify({
      verdict: 'grounded',
      causes: [
        {
          claim: 'token-service experienced JWKSFetchTimeout TLS handshake timeouts to idp-jwks.internal:443.',
          citations: [{ line_id: l2.shortTag, snippetHash: l2.shortHash }],
        },
      ],
      commands: ['dig idp-jwks.internal +short', 'kubectl delete pod token-service-1'],
    });

    const verified = verifyExternalAiAnswer({
      rawLogText: SAMPLE_RAW_LOG,
      rawAiAnswerText: aiJson,
    });

    expect(verified.ok).toBe(true);
    expect(verified.finalVerdict).toBe('grounded');
    expect(verified.claimedCount).toBe(1);
    expect(verified.supportedCount).toBe(1);
    expect(verified.strippedCount).toBe(0);
    expect(verified.claims[0].status).toBe('supported');
    expect(verified.claims[0].reasonCode).toBe('supported');
    expect(verified.claims[0].verifiedCitations[0].line_id).toBe('verify_doc:L2-L2');
    expect(verified.claims[0].verifiedCitations[0].snippetHash).toBe(l2.snippetHash);

    expect(verified.allowedCommandCount).toBe(1);
    expect(verified.blockedCommandCount).toBe(1);
    expect(verified.commands.map((c) => c.status)).toEqual(['allowed', 'blocked']);
  });

  it('supports stringified tag-only citations when short hash matches', () => {
    const built = buildVerifySafePrompt({ rawLogText: SAMPLE_RAW_LOG });
    const l2 = built.lineMap[2];

    const verified = verifyExternalAiAnswer({
      rawLogText: SAMPLE_RAW_LOG,
      rawAiAnswerText: JSON.stringify({
        verdict: 'grounded',
        causes: [
          {
            claim: 'JWKS fetch timed out.',
            citations: [`[${l2.shortTag}]`],
          },
        ],
        commands: [],
      }),
    });

    expect(verified.ok).toBe(true);
    expect(verified.finalVerdict).toBe('grounded');
    expect(verified.supportedCount).toBe(1);
  });

  it('assigns exact reason codes: line_missing, hash_mismatch, negated_line, unrelated, no_citation', () => {
    const built = buildVerifySafePrompt({ rawLogText: SAMPLE_RAW_LOG });
    const l2 = built.lineMap[2];
    const l3Negated = built.lineMap[3];
    const l4Unrelated = built.lineMap[4];

    const verified = verifyExternalAiAnswer({
      rawLogText: SAMPLE_RAW_LOG,
      rawAiAnswerText: JSON.stringify({
        verdict: 'grounded',
        causes: [
          {
            claim: 'Claim citing nonexistent line',
            citations: [{ line_id: 'L99#deadbf', snippetHash: 'deadbf' }],
          },
          {
            claim: 'Claim with tampered short hash',
            citations: [{ line_id: `L2#${l2.shortHash === '000000' ? '111111' : '000000'}`, snippetHash: '000000' }],
          },
          {
            claim: 'Claim misusing negated/zero-count line as failure',
            citations: [{ line_id: l3Negated.shortTag, snippetHash: l3Negated.shortHash }],
          },
          {
            claim: 'Claim citing benign info telemetry line',
            citations: [{ line_id: l4Unrelated.shortTag, snippetHash: l4Unrelated.shortHash }],
          },
          {
            claim: 'Claim with empty citations',
            citations: [],
          },
        ],
        commands: [],
      }),
    });

    expect(verified.ok).toBe(true);
    expect(verified.supportedCount).toBe(0);
    expect(verified.strippedCount).toBe(5);
    expect(verified.finalVerdict).toBe('insufficient_evidence');
    expect(verified.claims.map((c) => c.reasonCode)).toEqual([
      'line_missing',
      'hash_mismatch',
      'negated_line',
      'unrelated',
      'no_citation',
    ]);
  });

  it('handles no_failure_signature_found safely and refuses if a positive failure exists', () => {
    const cleanLogs = [
      '2026-12-18T06:10:01Z INFO service-a status=ok latency_ms=12',
      '2026-12-18T06:10:02Z INFO health-check errors=0 failed=0 status="healthy"',
    ].join('\n');

    const cleanResult = verifyExternalAiAnswer({
      rawLogText: cleanLogs,
      rawAiAnswerText: JSON.stringify({
        verdict: 'no_failure_signature_found',
        causes: [],
        commands: [],
      }),
    });
    expect(cleanResult.ok).toBe(true);
    expect(cleanResult.finalVerdict).toBe('no_failure_signature_found');
    expect(cleanResult.totalLinesScanned).toBe(2);

    // If logs DO contain an error line, claiming no_failure_signature_found downgrades to insufficient_evidence
    const dishonestClean = verifyExternalAiAnswer({
      rawLogText: SAMPLE_RAW_LOG,
      rawAiAnswerText: JSON.stringify({
        verdict: 'no_failure_signature_found',
        causes: [],
        commands: [],
      }),
    });
    expect(dishonestClean.ok).toBe(true);
    expect(dishonestClean.finalVerdict).toBe('insufficient_evidence');
  });

  it('enforces 64 KB log limit and 16 KB AI answer limit', () => {
    const oversizedLog = 'a'.repeat(MAX_VERIFY_LOG_BYTES + 10);
    const overLogRes = verifyExternalAiAnswer({
      rawLogText: oversizedLog,
      rawAiAnswerText: '{"verdict":"insufficient_evidence","causes":[],"commands":[]}',
    });
    expect(overLogRes.ok).toBe(false);
    expect(overLogRes.parseError).toContain('64 KB');

    const oversizedAi = '{"verdict":"insufficient_evidence","causes":[],"note":"' + 'b'.repeat(MAX_VERIFY_AI_ANSWER_BYTES) + '"}';
    const overAiRes = verifyExternalAiAnswer({
      rawLogText: SAMPLE_RAW_LOG,
      rawAiAnswerText: oversizedAi,
    });
    expect(overAiRes.ok).toBe(false);
    expect(overAiRes.exceedsAiAnswerLimit).toBe(true);
  });

  it('preserves XSS strings safely without stripping log context or executing markup', () => {
    const xssLog = '2026-12-18T06:12:14Z ERROR edge-api msg="<script>alert(1)</script> timeout"';
    const built = buildVerifySafePrompt({ rawLogText: xssLog });
    const l1 = built.lineMap[1];

    const res = verifyExternalAiAnswer({
      rawLogText: xssLog,
      rawAiAnswerText: JSON.stringify({
        verdict: 'grounded',
        causes: [
          {
            claim: 'Timeout with <img src=x onerror=alert(1)> payload in claim text',
            citations: [{ line_id: l1.shortTag, snippetHash: l1.shortHash }],
          },
        ],
        commands: ['echo "<script>alert(1)</script>"'],
      }),
    });

    expect(res.ok).toBe(true);
    expect(res.finalVerdict).toBe('grounded');
    expect(res.claims[0].claim).toContain('<img src=x onerror=alert(1)>');
    expect(res.commands[0].status).toBe('blocked');
  });
});
