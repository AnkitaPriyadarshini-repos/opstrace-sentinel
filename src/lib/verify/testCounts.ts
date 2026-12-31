import { BENCHMARK_METRICS } from '@/data/benchmarkScorecard';

export const VERIFY_MODE_SUITES = 1;
export const VERIFY_MODE_TESTS = 12;

export const TOTAL_VITEST_SUITES = BENCHMARK_METRICS.vitestSuites + VERIFY_MODE_SUITES;
export const TOTAL_VITEST_TESTS = BENCHMARK_METRICS.vitestPassed + VERIFY_MODE_TESTS;
