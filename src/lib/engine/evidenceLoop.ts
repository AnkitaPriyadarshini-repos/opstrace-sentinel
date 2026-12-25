import { KnowledgeDocument } from '@/types/opstrace';

export interface DiagnosticCommandSuggestion {
  id: string;
  label: string;
  targetEvidence: string;
  command: string;
  note: string;
}

export const SAMPLE_EVIDENCE_FOLLOWUPS = {
  dnsTimeoutOutput: [
    '; <<>> DiG 9.18.24 <<>> +time=2 idp-jwks.internal',
    '2026-12-25T12:04:11Z ERROR coredns plugin/forward: i/o timeout connecting to upstream DNS 10.0.0.2:53 for idp-jwks.internal (udp/53)',
    ';; connection timed out; no servers could be reached (SERVFAIL)',
  ].join('\n'),
  noisyUnrelatedOutput: [
    '2026-12-25T12:04:05Z INFO node-metrics uptime=184210s load_avg=0.42',
    '2026-12-25T12:04:08Z INFO kube-dns healthcheck status=ok SERVFAIL count=0',
    '2026-12-25T12:04:10Z DEBUG background-cron synced 12 cache entries in 9ms',
  ].join('\n'),
} as const;

function extractWorkspaceHints(docs: Pick<KnowledgeDocument, 'content' | 'fileName'>[]): {
  jwksHost: string;
  podName: string;
  serviceApp: string;
  tableName: string;
} {
  const combined = docs.map((d) => d.content).join('\n');

  const jwksMatch = /\b(idp[-a-z0-9.]*\.(?:internal|local|[a-z]{2,}))\b/i.exec(combined);
  const podMatch =
    /\bpod[=/]([a-z0-9][a-z0-9-]{2,})\b/i.exec(combined) ??
    /\bin pod ([a-z0-9][a-z0-9-]{2,})\b/i.exec(combined);
  const appMatch = /\b(?:app|service|svc)[=:]([a-z0-9][a-z0-9-]{2,})\b/i.exec(combined);
  const tableMatch = /\brelation "([a-z0-9_]+)"/i.exec(combined);

  return {
    jwksHost: jwksMatch?.[1] ?? '<upstream-host>',
    podName: podMatch?.[1] ?? '<pod-name>',
    serviceApp: appMatch?.[1] ?? '<upstream-service>',
    tableName: tableMatch?.[1] ?? '<target-table>',
  };
}

/**
 * Derives strictly read-only diagnostic commands from detected `missingEvidence` entries.
 * Never emits mutating commands (no delete, drop, restart, apply, undo, rollback, or SET).
 */
export function buildReadOnlyDiagnosticCommands(
  missingEvidence: string[],
  docs: Pick<KnowledgeDocument, 'content' | 'fileName'>[] = []
): DiagnosticCommandSuggestion[] {
  const hints = extractWorkspaceHints(docs);
  const suggestions: DiagnosticCommandSuggestion[] = [];
  const seenIds = new Set<string>();

  function pushUnique(item: DiagnosticCommandSuggestion) {
    if (seenIds.has(item.id)) return;
    seenIds.add(item.id);
    suggestions.push(item);
  }

  for (const rawItem of missingEvidence) {
    const item = rawItem.trim();
    const lower = item.toLowerCase();

    if (/coredns|dns/.test(lower)) {
      pushUnique({
        id: 'diag-coredns',
        label: 'Check CoreDNS & lookup latency (read-only)',
        targetEvidence: item,
        command: `dig +time=2 ${hints.jwksHost} && kubectl logs -n kube-system -l k8s-app=kube-dns --tail=100`,
        note: 'Verifies DNS resolution and CoreDNS forwarder timeouts without restarting pods.',
      });
      continue;
    }

    if (/vpc|nat|flow|packet/.test(lower)) {
      pushUnique({
        id: 'diag-vpc-flow',
        label: 'Inspect VPC Flow Logs / NAT drops (read-only)',
        targetEvidence: item,
        command:
          'aws logs filter-log-events --log-group-name <vpc-flow-log-group> --filter-pattern "REJECT" --limit 50',
        note: 'Checks for security group, NACL, or NAT packet drops cleanly.',
      });
      continue;
    }

    if (/idp|jwks|tls|x509|cert/.test(lower)) {
      pushUnique({
        id: 'diag-idp-tls',
        label: 'Probe IdP JWKS TLS handshake (read-only)',
        targetEvidence: item,
        command: `curl -sS -o /dev/null -w "dns=%{time_namelookup}s tls=%{time_appconnect}s code=%{http_code}\\n" https://${hints.jwksHost}/.well-known/jwks.json`,
        note: 'Measures DNS vs TLS handshake vs HTTP response latency from the caller VPC.',
      });
      continue;
    }

    if (/pg_stat_activity|sql|db-pool|max_connections|pool/.test(lower)) {
      pushUnique({
        id: 'diag-pg-activity',
        label: 'Inspect active DB queries & lock waits (read-only)',
        targetEvidence: item,
        command: `psql -h <db-host> -c "SELECT pid, state, wait_event_type, wait_event, left(query, 80) FROM pg_stat_activity WHERE state <> 'idle' ORDER BY query_start;"`,
        note: `Captures active blockers touching ${hints.tableName} without altering pool settings.`,
      });
      continue;
    }

    if (/redis/.test(lower)) {
      pushUnique({
        id: 'diag-redis',
        label: 'Check Redis stats & p99 latency (read-only)',
        targetEvidence: item,
        command: 'redis-cli -h <redis-host> --intrinsic-latency 2 && redis-cli -h <redis-host> INFO stats',
        note: 'Confirms cache latency and connection rejections without flushing keys.',
      });
      continue;
    }

    if (/handler|sdk|x-ray|lambda|downstream/.test(lower)) {
      pushUnique({
        id: 'diag-lambda-cw',
        label: 'Filter Lambda pre-timeout SDK errors (read-only)',
        targetEvidence: item,
        command:
          'aws logs filter-log-events --log-group-name /aws/lambda/<function-name> --filter-pattern "?ERROR ?ETIMEDOUT ?ECONNREFUSED" --limit 50',
        note: 'Finds the downstream socket/SDK failure immediately preceding Task timed out.',
      });
      continue;
    }

    if (/kubelet|previous|pod|limits\.memory|yaml|stderr/.test(lower)) {
      pushUnique({
        id: 'diag-k8s-inspect',
        label: 'Inspect pod spec & previous container logs (read-only)',
        targetEvidence: item,
        command: `kubectl describe pod ${hints.podName} -n <namespace> && kubectl logs ${hints.podName} --previous -n <namespace> --tail=100`,
        note: 'Fetches configured memory limits and previous termination stderr safely.',
      });
      continue;
    }

    if (/upstream/.test(lower)) {
      pushUnique({
        id: 'diag-upstream-logs',
        label: 'Read upstream service logs (read-only)',
        targetEvidence: item,
        command: `kubectl logs -l app=${hints.serviceApp} -n <namespace> --tail=150`,
        note: 'Retrieves backend error/keepalive logs behind the ingress proxy.',
      });
      continue;
    }

    pushUnique({
      id: `diag-generic-${suggestions.length + 1}`,
      label: `Collect logs for ${item} (read-only)`,
      targetEvidence: item,
      command: `kubectl get events -n <namespace> --sort-by='.lastTimestamp' && kubectl logs -l app=${hints.serviceApp} -n <namespace> --tail=100`,
      note: 'Read-only event and log collection for the missing signal.',
    });
  }

  return suggestions.slice(0, 3);
}
