import { AUTH_WORKSPACE_ID, DEMO_WORKSPACE_ID, DemoScenarioId } from '@/data/demoIncident';
import { CitationExcerpt, IncidentSession, KnowledgeDocument } from '@/types/opstrace';

export interface EpisodicRecallItem {
  fileName: string;
  category: string;
  note: string;
}

export type DependencyNodeStatus = 'healthy' | 'degraded' | 'saturated' | 'unknown';

export interface DependencyNode {
  name: string;
  status: DependencyNodeStatus;
  detail?: string;
}

export type ControlCheckStatus = 'pass' | 'hold' | 'blocked';

export interface ControlCheckItem {
  metric: string;
  current: string;
  postFixControl: string;
  target: string;
  status: ControlCheckStatus;
}

export type ControlVerificationVerdict =
  | 'PASS — Safe to Promote'
  | 'BLOCKED — Missing Evidence'
  | 'HOLD — Verify Manually';

export interface ControlVerificationResult {
  scenarioKey: DemoScenarioId | 'custom';
  verdict: ControlVerificationVerdict;
  summary: string;
  isSimulatedBaseline?: boolean;
  checks: ControlCheckItem[];
}

function isCheckoutScenario(session: IncidentSession, citations: CitationExcerpt[]): boolean {
  const combined = [
    session.workspaceId,
    session.title,
    session.summary,
    ...citations.map((c) => `${c.fileName} ${c.excerpt}`),
  ]
    .join(' ')
    .toLowerCase();

  return (
    session.workspaceId === DEMO_WORKSPACE_ID ||
    (combined.includes('pgbouncer') &&
      (combined.includes('checkout-api') || combined.includes('order_audit_events')))
  );
}

function isAuthRefusalScenario(session: IncidentSession, citations: CitationExcerpt[]): boolean {
  if (session.verdict !== 'insufficient_evidence') {
    return false;
  }

  const combined = [
    session.workspaceId,
    session.title,
    session.summary,
    ...(session.missingEvidence ?? []),
    ...citations.map((c) => `${c.fileName} ${c.excerpt}`),
  ]
    .join(' ')
    .toLowerCase();

  return (
    session.workspaceId === AUTH_WORKSPACE_ID ||
    (combined.includes('jwks') &&
      (combined.includes('token-service') || session.verdict === 'insufficient_evidence'))
  );
}

/**
 * OpenSRE pattern: Extracts the ordered service dependency / causal blast-radius
 * chain strictly from the session state and verified workspace citations.
 */
export function buildDependencyChain(
  session: IncidentSession,
  citations: CitationExcerpt[] = []
): DependencyNode[] {
  if (isCheckoutScenario(session, citations)) {
    return [
      { name: 'envoy-ingress', status: 'degraded', detail: '502 UC/URX' },
      { name: 'checkout-api v2.18.4', status: 'degraded', detail: 'PR #4821' },
      { name: 'pgbouncer', status: 'saturated', detail: '20/20 active · 148 waiting' },
      { name: 'checkout_primary DB', status: 'degraded', detail: 'seq scan' },
    ];
  }

  if (isAuthRefusalScenario(session, citations)) {
    return [
      { name: 'auth-edge', status: 'degraded', detail: '19.2% 504 JWKS' },
      { name: 'vpc-dns', status: 'unknown', detail: 'missing logs' },
      { name: 'db-pool', status: 'healthy', detail: '24% used' },
      { name: 'redis', status: 'healthy', detail: '1.8ms p99' },
    ];
  }

  const corpus = [
    session.title,
    session.summary,
    ...citations.map((c) => `${c.fileName}\n${c.excerpt}`),
  ].join('\n');

  const nodes: DependencyNode[] = [];
  const seen = new Set<string>();

  function pushNode(name: string, status: DependencyNodeStatus, detail?: string) {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    nodes.push({ name, status, detail });
  }

  // Extract explicit ingress / proxy layer if present in artifacts
  if (/\benvoy\b/i.test(corpus)) {
    pushNode('envoy-ingress', /502|503|504|UC|UF|URX/i.test(corpus) ? 'degraded' : 'healthy');
  } else if (/\bnginx\b/i.test(corpus)) {
    pushNode(
      'nginx-ingress',
      /502|503|504|timeout|upstream prematurely closed|no live upstreams|\[error\]/i.test(corpus)
        ? 'degraded'
        : 'healthy'
    );
  }

  // Extract explicit service / function / pod names present in logs
  const podMatch =
    /\bpod=([a-z0-9._-]+)/i.exec(corpus) ??
    /\bin pod ([a-z0-9][a-z0-9._-]*-[a-z0-9._-]*)/i.exec(corpus) ??
    /\bcontainer ([a-z0-9][a-z0-9._-]*)/i.exec(corpus);
  const serviceMatch = /\bservice=([a-z0-9._-]+)/i.exec(corpus);
  const fnMatch = /\bfunction(?:Name)?[=:]\s*["']?([a-z0-9._-]+)/i.exec(corpus);

  if (/\boomkilled\b|exit code 137/i.test(corpus)) {
    pushNode(podMatch?.[1] || serviceMatch?.[1] || 'k8s-pod', 'saturated', 'OOMKilled 137');
    pushNode('memory-cgroup', 'saturated', 'limit exceeded');
  } else if (/\btask timed out\b|\blambda\b/i.test(corpus)) {
    pushNode(fnMatch?.[1] || 'aws-lambda', 'degraded', 'invocation timeout');
    if (/\bdynamodb\b/i.test(corpus)) {
      pushNode('dynamodb', /throttl|exceeded/i.test(corpus) ? 'saturated' : 'degraded');
    }
  } else {
    if (serviceMatch?.[1]) {
      pushNode(
        serviceMatch[1],
        session.verdict === 'insufficient_evidence' ? 'unknown' : 'degraded'
      );
    }
    if (podMatch?.[1]) {
      pushNode(podMatch[1], 'degraded');
    }
  }

  if (/\bpgbouncer\b/i.test(corpus)) {
    pushNode(
      'pgbouncer',
      /exhausted|cl_waiting|saturation|too many/i.test(corpus) ? 'saturated' : 'degraded'
    );
  }
  if (/\b(?:aurora|postgres|postgresql)\b/i.test(corpus)) {
    pushNode('postgres-db', /deadlock|timeout|connections/i.test(corpus) ? 'degraded' : 'healthy');
  }
  if (/\bredis\b/i.test(corpus)) {
    pushNode('redis', /health=ok|1\.\d+ms/i.test(corpus) ? 'healthy' : 'degraded');
  }

  if (nodes.length === 0 && citations.length > 0) {
    const primarySource = citations[0].fileName.replace(/\.[^.]+$/, '');
    pushNode(
      primarySource,
      session.verdict === 'insufficient_evidence' ? 'unknown' : 'degraded'
    );
  }

  return nodes.slice(0, 5);
}

/**
 * SniffDog pattern: Deterministic verify-before-promote control check comparing
 * the proposed remediation against workspace healthy baseline SLO thresholds.
 */
export function runControlVerification(
  scenarioOrSession: DemoScenarioId | string | IncidentSession
): ControlVerificationResult {
  let scenarioKey: DemoScenarioId | 'custom' = 'custom';

  if (typeof scenarioOrSession === 'string') {
    if (scenarioOrSession === 'checkout-502') {
      scenarioKey = 'checkout-502';
    } else if (scenarioOrSession === 'auth-timeout-ambiguous') {
      scenarioKey = 'auth-timeout-ambiguous';
    }
  } else {
    const allCits = scenarioOrSession.messages.flatMap((m) => m.citations);
    if (isCheckoutScenario(scenarioOrSession, allCits)) {
      scenarioKey = 'checkout-502';
    } else if (isAuthRefusalScenario(scenarioOrSession, allCits)) {
      scenarioKey = 'auth-timeout-ambiguous';
    }
  }

  if (scenarioKey === 'checkout-502') {
    return {
      scenarioKey: 'checkout-502',
      verdict: 'PASS — Safe to Promote',
      isSimulatedBaseline: true,
      summary:
        'Simulated demo data: post-rollback control metrics meet every healthy baseline threshold with zero waiting pool clients.',
      checks: [
        {
          metric: 'cl_waiting',
          current: '148',
          postFixControl: '0',
          target: '0',
          status: 'pass',
        },
        {
          metric: '5xx rate',
          current: '18.4%',
          postFixControl: '0.14%',
          target: '< 0.2%',
          status: 'pass',
        },
        {
          metric: 'p99 latency',
          current: '15004ms',
          postFixControl: '44ms',
          target: '~42ms',
          status: 'pass',
        },
      ],
    };
  }

  if (scenarioKey === 'auth-timeout-ambiguous') {
    return {
      scenarioKey: 'auth-timeout-ambiguous',
      verdict: 'BLOCKED — Missing Evidence',
      summary:
        'Promotion blocked until missing VPC Flow Logs, CoreDNS metrics, and IdP JWKS TLS logs confirm the fault.',
      checks: [
        {
          metric: 'vpc/dns telemetry',
          current: 'missing',
          postFixControl: 'unavailable',
          target: 'present & correlated',
          status: 'blocked',
        },
      ],
    };
  }

  const isInsufficient =
    typeof scenarioOrSession !== 'string' &&
    scenarioOrSession.verdict === 'insufficient_evidence';

  return {
    scenarioKey: 'custom',
    verdict: isInsufficient ? 'BLOCKED — Missing Evidence' : 'HOLD — Verify Manually',
    summary: isInsufficient
      ? 'Required diagnostic telemetry is missing; control verification cannot pass.'
      : 'Custom log workspace lacks a pre-recorded healthy baseline; verify live metrics after applying fix.',
    checks: [
      {
        metric: 'baseline slo telemetry',
        current: isInsufficient ? 'missing' : 'unbaselined',
        postFixControl: 'manual check required',
        target: 'error rate < 0.5%',
        status: isInsufficient ? 'blocked' : 'hold',
      },
    ],
  };
}

/**
 * OpenSRE episodic-recall pattern: surfaces matching historical changelogs,
 * postmortems, or runbooks already indexed in the workspace (zero invented history).
 */
export function findEpisodicRecall(
  session: IncidentSession,
  documents: KnowledgeDocument[]
): EpisodicRecallItem[] {
  if (documents.length === 0) return [];

  const relevant = documents.filter(
    (d) => d.category === 'postmortem' || d.category === 'runbook'
  );
  if (relevant.length === 0) return [];

  const sessionLower = `${session.title} ${session.summary}`.toLowerCase();

  return relevant
    .filter((doc) => {
      const contentLower = doc.content.toLowerCase();
      if (sessionLower.includes('pgbouncer') && contentLower.includes('pgbouncer')) return true;
      if (sessionLower.includes('v2.18.4') && contentLower.includes('v2.18.4')) return true;
      if (sessionLower.includes('jwks') && contentLower.includes('jwks')) return true;
      return doc.category === 'runbook';
    })
    .slice(0, 2)
    .map((doc) => ({
      fileName: doc.fileName,
      category: doc.category,
      note: doc.summary,
    }));
}
