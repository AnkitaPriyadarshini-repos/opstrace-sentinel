import { ThreeWayExpectedVerdict } from '@/data/preRegisteredBenchmark';

export interface HeldOutV2Case {
  id: string;
  source_url: string;
  log_excerpt: string;
  expected_verdict: ThreeWayExpectedVerdict;
  expected_cause_keywords: string[];
  why: string;
}

/**
 * Empty author-curated held-out v2 stub.
 * Cases will be authored and committed by the project owner separately (see docs/heldout-v2-template.md).
 */
export const HELD_OUT_V2_CASES: HeldOutV2Case[] = [];
