import { describe, expect, it } from 'vitest';
import { analyzeIncident } from '@/lib/engine/analyzer';
import { KnowledgeDocument } from '@/types/opstrace';

function makeDoc(id: string, fileName: string, content: string): KnowledgeDocument {
  return {
    id,
    workspaceId: 'ws_unfamiliar_probe',
    title: fileName,
    fileName,
    fileType: 'log',
    category: 'log',
    storageKey: `local/${fileName}`,
    content,
    lineCount: content.split(/\r?\n/).length,
    sizeBytes: content.length,
    summary: `Unfamiliar public snippet fixture (${fileName})`,
    createdAt: '2026-12-29T00:00:00Z',
  };
}

const UNFAMILIAR_PUBLIC_SNIPPETS = [
  {
    id: 'unf-01-kafka-rebalance',
    fileName: 'kafka-consumer.log',
    query: 'Why did orders consumer lag spike?',
    content: [
      '2026-12-29T02:10:01Z WARN [Consumer clientId=orders-1, groupId=orders-cg] Asynchronous auto-commit of offsets failed: CommitFailedException: Offset commit cannot be completed since the consumer is not part of an active group for auto partition assignment.',
      '2026-12-29T02:10:02Z ERROR [Consumer clientId=orders-1, groupId=orders-cg] Revoking previously assigned partitions [orders-events-0, orders-events-1]',
    ].join('\n'),
  },
  {
    id: 'unf-02-redis-readonly-replica',
    fileName: 'redis-client.log',
    query: 'Why are session writes failing?',
    content: [
      '2026-12-29T02:14:11Z ERROR session-store redis command SET failed: ReplyError: READONLY You can\'t write against a read only replica.',
      '2026-12-29T02:14:12Z WARN sentinel-watcher endpoint=redis-session.internal:6379 topology unchanged in local config',
    ].join('\n'),
  },
  {
    id: 'unf-03-rabbitmq-heartbeat',
    fileName: 'rabbitmq-worker.log',
    query: 'Why did AMQP worker drop connections?',
    content: [
      '2026-12-29T02:19:04Z ERROR amqp-connection closing AMQP connection <0.8421.3> (10.4.2.18:54120 -> 10.4.0.9:5672): missed heartbeats from client, timeout: 60s',
      '2026-12-29T02:19:05Z ERROR billing-publisher ChannelClosedByBroker: (406) PRECONDITION_FAILED',
    ].join('\n'),
  },
  {
    id: 'unf-04-elasticsearch-circuit-breaker',
    fileName: 'elasticsearch-search.log',
    query: 'Why are search queries returning 429 from Elasticsearch?',
    content: [
      '2026-12-29T02:25:44Z ERROR search-api [es-node-03] CircuitBreakingException: [parent] Data too large, data for [<http_request>] would be [1029482712/981.7mb], which is larger than the limit of [981467136/936mb]',
      '2026-12-29T02:25:44Z WARN search-api real usage: [994812000/948.7mb], new bytes reserved: [34670712/33mb]',
    ].join('\n'),
  },
  {
    id: 'unf-05-etcd-nospace',
    fileName: 'etcd-server.log',
    query: 'Why are Kubernetes control-plane writes failing?',
    content: [
      '2026-12-29T02:31:09Z CRITICAL etcdserver: mvcc: database space exceeded (quota_bytes=2147483648)',
      '2026-12-29T02:31:10Z ERROR kube-apiserver EtcdStorageError: rpc error: code = ResourceExhausted desc = etcdserver: mvcc: database space exceeded',
    ].join('\n'),
  },
  {
    id: 'unf-06-grpc-deadline-exceeded',
    fileName: 'pricing-grpc.log',
    query: 'Why is pricing-service throwing DeadlineExceeded?',
    content: [
      '2026-12-29T02:36:12Z ERROR checkout-bff gRPC call PricingService/Quote failed: StatusCode.DEADLINE_EXCEEDED deadline=250ms peer=10.8.14.32:50051',
      '2026-12-29T02:36:13Z INFO pricing-client retry_budget_remaining=42%',
    ].join('\n'),
  },
  {
    id: 'unf-07-coredns-standalone',
    fileName: 'coredns-standalone.log',
    query: 'What caused the CoreDNS forwarder errors?',
    content: [
      '2026-12-29T02:41:50Z ERROR [ERROR] plugin/errors: 2 api.payments.example. AAAA: read udp 10.96.0.10:49112->169.254.20.10:53: i/o timeout',
      '2026-12-29T02:41:51Z WARN [WARNING] plugin/forward: upstream 169.254.20.10:53 dropped 3 UDP packets',
    ].join('\n'),
  },
  {
    id: 'unf-08-go-concurrent-map-write',
    fileName: 'ledger-go.log',
    query: 'Why did the ledger process panic?',
    content: [
      '2026-12-29T02:47:19Z FATAL fatal error: concurrent map writes',
      'goroutine 148 [running]: internal/runtime/maps.fatal({0x10a2f40?, 0x4?})',
    ].join('\n'),
  },
  {
    id: 'unf-09-java-metaspace-oom',
    fileName: 'invoice-jvm.log',
    query: 'Why is the invoice JVM service failing requests?',
    content: [
      '2026-12-29T02:52:03Z ERROR http-nio-8080-exec-12 Servlet.service() threw exception: java.lang.OutOfMemoryError: Metaspace',
      '2026-12-29T02:52:04Z WARN jvm-metrics metaspace_used_mb=511.9 metaspace_max_mb=512.0',
    ].join('\n'),
  },
  {
    id: 'unf-10-haproxy-nosrv',
    fileName: 'haproxy-edge.log',
    query: 'Why did HAProxy return 503 NOSRV?',
    content: [
      '2026-12-29T02:58:22Z ERROR haproxy[412]: 198.51.100.22:51002 bk_api/<NOSRV> 0/-1/-1/-1/0 503 217 - - SC-- 18/18/0/0/0 0/0 "POST /v1/orders HTTP/1.1"',
      '2026-12-29T02:58:23Z ALERT backend bk_api has no server available!',
    ].join('\n'),
  },
] as const;

describe('Unfamiliar Logs Probe (10 Unmatched Public-Style Snippets)', () => {
  it.each(UNFAMILIAR_PUBLIC_SNIPPETS)(
    'never returns grounded on unfamiliar snippet $id',
    async ({ id, fileName, query, content }) => {
      const result = await analyzeIncident({
        workspaceId: `ws_${id}`,
        workspaceName: id,
        query,
        documents: [makeDoc(`doc_${id}`, fileName, content)],
        history: [],
        preferLocalEngine: true,
      });

      expect(['insufficient_evidence', 'no_failure_signature_found']).toContain(result.verdict);
      expect(result.verdict).not.toBe('grounded');
      expect(result.rejectedCitations).toHaveLength(0);
      expect(result.answer).not.toMatch(/\b(kubectl argo rollouts undo|rollback|restart)\b/i);
    }
  );
});
