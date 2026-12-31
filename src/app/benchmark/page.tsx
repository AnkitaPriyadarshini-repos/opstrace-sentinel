import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { BenchmarkDashboard } from '@/components/benchmark/BenchmarkDashboard';
import type { RealModelGateReport } from '@/lib/verify/realModelGate';

export const metadata: Metadata = {
  title: 'Evaluation & Reliability Scorecard — OpsTrace Sentinel',
  description:
    'Reproducible 15-log incident benchmark scorecard: 5/5 correct diagnoses, 10/10 safe refusals, 0 wrong confident answers, and 32/32 verified line citations.',
};

function readRealModelGateResults(): RealModelGateReport | null {
  const resultsPath = path.join(process.cwd(), 'docs', 'evidence', 'real-model-gate-results.json');
  try {
    if (!fs.existsSync(resultsPath)) return null;
    const raw = fs.readFileSync(resultsPath, 'utf8');
    const parsed = JSON.parse(raw) as RealModelGateReport;
    if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export default function BenchmarkPage() {
  const realModelGateResults = readRealModelGateResults();
  return <BenchmarkDashboard realModelGateResults={realModelGateResults} />;
}
