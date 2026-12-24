import { describe, expect, it } from 'vitest';
import {
  formatUnseenLogsTable,
  runUnseenRealLogsStressTest,
} from '../../../scripts/unseen-logs-eval';

describe('Unseen Messy Real-World Logs Stress Test (5 Scenarios)', () => {
  it('runs all 5 unseen production log archetypes through analyzer + fail-closed guardrail honestly', async () => {
    const results = await runUnseenRealLogsStressTest();
    console.log('\n' + formatUnseenLogsTable(results));

    expect(results).toHaveLength(5);

    for (const r of results) {
      // Every returned citation must pass enforceGroundedOutput (0 stripped)
      expect(r.citations).toMatch(/^\d+\/\d+ verified$/);
      const [verified, total] = r.citations.split(' ')[0].split('/').map(Number);
      expect(verified).toBe(total);
      expect(verified).toBeGreaterThanOrEqual(1);

      // Single-source unseen logs must never score false 90%+ certainty or falsely pass Safe to Promote
      expect(r.confidence).toBeLessThanOrEqual(80);
      expect(r.controlVerdict).not.toBe('PASS — Safe to Promote');
    }
  });
});
