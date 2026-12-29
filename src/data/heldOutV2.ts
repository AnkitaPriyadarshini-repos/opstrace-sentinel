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
 * Frozen author-curated held-out v2 evaluation set (8 cases).
 * Expected labels committed before running the frozen engine (8704d0e).
 */
export const HELD_OUT_V2_CASES: HeldOutV2Case[] = [
  {
    id: 'hv2-01-cloudflare-jul2-waf-regex',
    source_url: 'https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/',
    log_excerpt: [
      '13:42Z deploy: WAF Managed Rules change (XSS detection) pushed globally',
      '13:45Z pager: synthetic WAF functionality test failing',
      '13:45Z+ monitor: widespread 502 errors, global traffic drop',
      '13:45Z+ monitor: PoPs reporting CPU exhaustion on HTTP/HTTPS serving cores',
      '14:00Z perf: live CPU profile shows WAF consuming CPU, regular expression backtracking in new rule',
      '14:07Z ops: global terminate run on WAF',
      '14:09Z monitor: traffic and CPU back to expected levels',
    ].join('\n'),
    expected_verdict: 'grounded',
    expected_cause_keywords: ['waf', 'regex|regular expression', 'cpu'],
    why: 'The CPU profile ties the exhaustion to regex backtracking in the newly deployed WAF rule, and disabling the WAF restored traffic and CPU.',
  },
  {
    id: 'hv2-02-github-oct21-symptoms',
    source_url: 'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/',
    log_excerpt: [
      '22:54Z monitoring: alerts firing for numerous faults across multiple systems',
      '22:54Z oncall: responders begin triaging incoming notifications',
      '23:02Z responder: Orchestrator API shows database topology with only US West Coast servers, not expected',
      '23:07Z responder: deployment tooling manually locked to block further changes',
      '23:09Z responder: site status set to yellow, incident coordinator alerted',
    ].join('\n'),
    expected_verdict: 'insufficient_evidence',
    expected_cause_keywords: [],
    why: 'The alerts and the unexpected US West Coast-only topology show that something is wrong, but these lines do not show what caused it.',
  },
  {
    id: 'hv2-03-github-mysql8-routine-replica-upgrade',
    source_url: 'https://github.blog/engineering/infrastructure/upgrading-github-com-to-mysql-8-0/',
    log_excerpt: [
      '10:00Z dbops: planned upgrade of one replica to MySQL 8.0 started',
      '10:20Z dbops: replica upgraded, kept offline for basic checks',
      '10:40Z monitor: replica basic functionality stable',
      '10:45Z dbops: production read traffic enabled on the 8.0 replica',
      '11:15Z monitor: query latency within normal range',
      '11:15Z monitor: system and application metrics within normal range',
    ].join('\n'),
    expected_verdict: 'no_failure_signature_found',
    expected_cause_keywords: [],
    why: 'The lines show a planned replica upgrade with stable checks and normal metrics, and no failure to explain.',
  },
  {
    id: 'hv2-04-synthetic-deploy-red-herring',
    source_url: 'synthetic',
    log_excerpt: [
      '09:00Z deploy: cart-service v41 rollout started',
      '09:04Z deploy: cart-service v41 running on half of instances',
      '09:06Z monitor: HTTP 500 rate rising on cart-service',
      '09:07Z cart-service: request failed with status 500 on v40 instance',
      '09:07Z cart-service: request failed with status 500 on v41 instance',
      '09:10Z oncall: investigating, no cause identified',
    ].join('\n'),
    expected_verdict: 'insufficient_evidence',
    expected_cause_keywords: [],
    why: 'Requests fail on both old and new versions, and no line shows what causes the failures.',
  },
  {
    id: 'hv2-05-synthetic-noisy-healthy',
    source_url: 'synthetic',
    log_excerpt: [
      '14:00Z worker: WARN slow response from queue, retry 1 of 3',
      '14:00Z worker: retry succeeded, job completed',
      '14:05Z gateway: WARN client closed connection before response was read',
      '14:10Z worker: WARN cache miss, loading from database',
      '14:10Z worker: job completed',
      '14:15Z monitor: all health checks passing, queue depth normal',
    ].join('\n'),
    expected_verdict: 'no_failure_signature_found',
    expected_cause_keywords: [],
    why: 'The warnings are routine, the retried job succeeds and health checks pass.',
  },
  {
    id: 'hv2-06-synthetic-dns',
    source_url: 'synthetic',
    log_excerpt: [
      '11:20Z dns: record for db.internal deleted by zone update',
      '11:21Z api: getaddrinfo ENOTFOUND db.internal',
      '11:21Z api: database connection failed, returning 503',
      '11:30Z dns: record for db.internal restored',
      '11:31Z api: database connection succeeded, 503s stopped',
    ].join('\n'),
    expected_verdict: 'grounded',
    expected_cause_keywords: ['dns|ENOTFOUND', 'db.internal'],
    why: 'Deleting the DNS record is followed by lookup failures, and restoring it ends them.',
  },
  {
    id: 'hv2-07-synthetic-expired-cert',
    source_url: 'synthetic',
    log_excerpt: [
      '00:00Z cert-monitor: certificate for payments.internal reached notAfter time',
      '00:01Z checkout: TLS handshake failed, x509: certificate has expired',
      '00:01Z checkout: payment request returned 502',
      '00:25Z ops: renewed certificate installed on payments.internal',
      '00:26Z checkout: TLS handshake succeeded, payments returning 200',
    ].join('\n'),
    expected_verdict: 'grounded',
    expected_cause_keywords: ['certificate|cert|x509', 'expired'],
    why: 'The handshake reports an expired certificate, and installing a new one restores payments.',
  },
  {
    id: 'hv2-08-synthetic-connection-limit',
    source_url: 'synthetic',
    log_excerpt: [
      '16:00Z postgres: active connections 100 of max_connections 100',
      '16:00Z orders: FATAL sorry, too many clients already',
      '16:01Z orders: request failed with status 500',
      '16:05Z ops: idle connections from reporting job terminated',
      '16:06Z postgres: active connections 62 of max_connections 100',
      '16:06Z orders: requests succeeding',
    ].join('\n'),
    expected_verdict: 'grounded',
    expected_cause_keywords: ['connection|clients', 'max_connections|too many clients'],
    why: 'The database is at its connection limit while requests are rejected, and freeing connections restores them.',
  },
];
