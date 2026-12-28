import type { Metadata } from 'next';
import { BenchmarkDashboard } from '@/components/benchmark/BenchmarkDashboard';

export const metadata: Metadata = {
  title: 'Evaluation & Reliability Scorecard — OpsTrace Sentinel',
  description:
    'Reproducible 15-log incident benchmark scorecard: 5/5 correct diagnoses, 10/10 safe refusals, 0 wrong confident answers, and 32/32 verified line citations.',
};

export default function BenchmarkPage() {
  return <BenchmarkDashboard />;
}
