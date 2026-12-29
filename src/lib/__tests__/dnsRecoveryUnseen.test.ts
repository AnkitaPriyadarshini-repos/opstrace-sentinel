import { describe, expect, it } from 'vitest';
import { DEMO_SCENARIOS } from '@/data/demoIncident';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';

async function runCase(fileName: string, content: string) {
  const scenario = DEMO_SCENARIOS['auth-timeout-ambiguous'];
  const doc = {
    id: `doc_unseen_${fileName}`,
    title: fileName,
    fileName,
    fileType: 'log' as const,
    category: 'log' as const,
    content,
  };
  const docs = [doc, ...scenario.documents];
  const raw = await analyzeIncident({
    workspaceId: scenario.workspace.id,
    workspaceName: scenario.workspace.name,
    query: 'Re-evaluate root cause with newly pasted DNS diagnostic output.',
    documents: docs,
    history: [],
    preferLocalEngine: true,
  });
  return enforceGroundedOutput(raw, docs);
}

describe('Fresh Unseen DNS Recovery Edge Cases (Run Once, Unedited)', () => {
  it('u-1: "failed to resolve" failure phrasing on affected host -> grounded', async () => {
    const gated = await runCase(
      'u1-failed-to-resolve.log',
      '2026-12-18T06:12:30Z ERROR dnsmasq failed to resolve idp-jwks.internal via 10.0.0.2:53: upstream query failed'
    );
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.strippedCount).toBe(0);
  });

  it('u-2: interleaved recovery -> failure -> newer recovery ends in refusal', async () => {
    const gated = await runCase(
      'u2-interleaved-final-recovery.log',
      [
        '2026-12-18T06:10:00Z INFO dig idp-jwks.internal status=NOERROR DNS lookup recovered',
        '2026-12-18T06:12:10Z ERROR coredns plugin/forward: i/o timeout connecting to upstream DNS 10.0.0.2:53 for idp-jwks.internal (udp/53)',
        '2026-12-18T06:13:05Z INFO coredns idp-jwks.internal dns restored status=NOERROR',
      ].join('\n')
    );
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
  });

  it('u-3: NXDOMAIN via nslookup on affected host within window -> grounded', async () => {
    const gated = await runCase(
      'u3-nxdomain.log',
      "2026-12-18T06:12:32Z ERROR token-service nslookup idp-jwks.internal: server can't find idp-jwks.internal: NXDOMAIN"
    );
    expect(gated.safeResponse.verdict).toBe('grounded');
    expect(gated.strippedCount).toBe(0);
  });

  it('u-4: same-second recovery and failure for same host fails closed -> insufficient_evidence', async () => {
    const gated = await runCase(
      'u4-same-second-recovery.log',
      [
        '2026-12-18T06:12:25Z ERROR coredns idp-jwks.internal udp/53 timed out',
        '2026-12-18T06:12:25Z INFO coredns idp-jwks.internal resolved ok',
      ].join('\n')
    );
    expect(gated.safeResponse.verdict).toBe('insufficient_evidence');
  });
});
