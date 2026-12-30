import { describe, expect, it } from 'vitest';
import { HELD_OUT_V2_CASES } from '@/data/heldOutV2';
import { runHeldOutV2Evaluation } from '@/lib/eval/heldOutV2Runner';

export { runHeldOutV2Evaluation };

describe('Held-Out v2 One-Shot Runner (Frozen Engine 8704d0e)', () => {
  it('stages evaluation against src/data/heldOutV2.ts without inventing cases', async () => {
    expect(Array.isArray(HELD_OUT_V2_CASES)).toBe(true);

    if (HELD_OUT_V2_CASES.length === 0) {
      console.log(
        '[heldout-v2] Staged runner ready against frozen 8704d0e engine (0 user-authored cases in src/data/heldOutV2.ts — awaiting author-written cases).'
      );
      return;
    }

    const report = await runHeldOutV2Evaluation(HELD_OUT_V2_CASES);
    console.log(JSON.stringify(report, null, 2));

    expect(report.wrongConfidentAnswers).toBe(0);
    expect(report.strippedCitations).toBe(0);
  });
});
