import { DocumentCategory, SupportedFileExtension } from '@/types/opstrace';

export interface CustomLogSample {
  id: 'k8s-oomkilled' | 'lambda-timeout' | 'envoy-502-uc';
  label: string;
  fileName: string;
  fileType: SupportedFileExtension;
  category: DocumentCategory;
  query: string;
  content: string;
}

export const CUSTOM_LOG_SAMPLES: CustomLogSample[] = [
  {
    id: 'k8s-oomkilled',
    label: 'K8s OOMKilled',
    fileName: 'k8s-pod-oomkilled.log',
    fileType: 'log',
    category: 'log',
    query: 'Why did billing-worker-7d9c restart in EKS prod?',
    content: [
      '2026-12-18T02:09:44Z INFO kubelet Created container billing-worker in pod billing-worker-7d9c',
      '2026-12-18T02:11:12Z WARN node-exporter container_memory_working_set_bytes=531628032 limit=536870912 (99.0%)',
      '2026-12-18T02:11:18Z ERROR kernel Memory cgroup out of memory: Killed process 412 (node) total-vm:812400kB, anon-rss:524100kB',
      '2026-12-18T02:11:19Z CRITICAL kubelet Container billing-worker terminated with Reason=OOMKilled (Exit Code 137)',
      '2026-12-18T02:11:25Z WARN kubelet Back-off restarting failed container billing-worker in pod billing-worker-7d9c',
    ].join('\n'),
  },
  {
    id: 'lambda-timeout',
    label: 'Lambda Timeout',
    fileName: 'cloudwatch-lambda-orders.json',
    fileType: 'json',
    category: 'telemetry',
    query: 'Diagnose the CloudWatch Lambda timeout spike on orders-processor.',
    content: [
      '{"timestamp":"2026-12-18T04:00:01Z","level":"INFO","requestId":"req-901","duration_ms":185,"message":"Validated order payload"}',
      '{"timestamp":"2026-12-18T04:00:15Z","level":"ERROR","requestId":"req-902","duration_ms":15000,"message":"2026-12-18T04:00:15Z req-902 Task timed out after 15.00 seconds"}',
      '{"timestamp":"2026-12-18T04:00:16Z","level":"REPORT","requestId":"req-902","Init Duration":1640,"Billed Duration":15000,"message":"REPORT RequestId: req-902 Duration: 15000.00 ms Init Duration: 1640.00 ms Memory Size: 512 MB"}',
      '{"timestamp":"2026-12-18T04:00:29Z","level":"ERROR","requestId":"req-903","duration_ms":15000,"message":"2026-12-18T04:00:29Z req-903 Task timed out after 15.00 seconds"}',
    ].join('\n'),
  },
  {
    id: 'envoy-502-uc',
    label: 'Envoy 502 UC',
    fileName: 'envoy-edge-502.log',
    fileType: 'log',
    category: 'log',
    query: 'Analyze Envoy 502 UC upstream reset errors on checkout-edge.',
    content: [
      '[2026-12-18T05:14:02Z] "POST /v1/authorize HTTP/1.1" 200 - 0 128 34 33 "-" "EdgeClient/3.1"',
      '[2026-12-18T05:14:19Z] "POST /v1/authorize HTTP/1.1" 502 UC upstream_reset_before_response_started{connection_termination} 0 87 15012 - "-"',
      '[2026-12-18T05:14:21Z] ERROR upstream-svc worker keepalive_timeout=5000ms closed idle socket concurrently with Envoy idle_timeout=60000ms',
      '[2026-12-18T05:14:24Z] "POST /v1/authorize HTTP/1.1" 502 UC upstream_reset_before_response_started{connection_termination} 0 87 14890 - "-"',
    ].join('\n'),
  },
];
