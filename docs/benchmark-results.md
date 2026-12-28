# OpsTrace Sentinel — 3-Way Pre-Registered Benchmark Results

- **Dataset Commit:** `0c1d390` (9 unseen cases locked before evaluation)
- **Active LLM:** `gemini-3.5-flash-lite` via `gemini`
- **Run Timestamp (UTC):** `2026-12-28T20:59:15.118Z`

## Summary Comparison

| Setup | Diagnoses (expected `grounded`) | Refusals (expected `insufficient_evidence`) | Wrong Confident Answers | False Refusals | Required Line Coverage | Citations |
| --- | --- | --- | --- | --- | --- | --- |
| (a) Rules Only (Deterministic Local Engine) | **1/6** | **3/3** | **0** | 5 | 9/9 | 38 ok / 0 unverified |
| (b) Gemini (gemini-3.5-flash-lite) Alone (Un-gated) | **6/6** | **2/3** | **0** | 0 | 9/9 | 24 ok / 0 unverified |
| (c) Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate | **6/6** | **2/3** | **1** | 0 | 9/9 | 25 ok / 0 unverified |

## Per-Case Breakdown

```text
Pre-Registered 9-Case Benchmark (dataset commit: 0c1d390)
Active LLM Provider Configured: YES (gemini-3.5-flash-lite @ gemini)

- (a) Rules Only (Deterministic Local Engine): Diagnoses=1/6 | Refusals=3/3 | WrongConfident=0 | FalseRefusals=5 | CauseMatch=4/9 | ReqLines=9/9 | Citations=38 ok / 0 unverified
    unseen-01-redis-maxmemory            | exp=grounded              | act=insufficient_evidence | kw=N | reqLine=Y | cites=4/0
    unseen-02-cert-expired-mtls          | exp=grounded              | act=insufficient_evidence | kw=N | reqLine=Y | cites=4/0
    unseen-03-kafka-disk-full            | exp=grounded              | act=insufficient_evidence | kw=N | reqLine=Y | cites=4/0
    unseen-04-rds-failover-readonly      | exp=grounded              | act=insufficient_evidence | kw=N | reqLine=Y | cites=6/0
    unseen-05-coredns-nats-cascade       | exp=grounded              | act=insufficient_evidence | kw=N | reqLine=Y | cites=6/0
    unseen-06-sqs-dlq-lambda-concurrency | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=6/0
    unseen-07-alb-502-no-target-logs     | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
    unseen-08-grpc-deadline-healthy-es   | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=4/0
    unseen-09-negated-cron-healthcheck   | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
- (b) Gemini (gemini-3.5-flash-lite) Alone (Un-gated): Diagnoses=6/6 | Refusals=2/3 | WrongConfident=0 | FalseRefusals=0 | CauseMatch=8/9 | ReqLines=9/9 | Citations=24 ok / 0 unverified
    unseen-01-redis-maxmemory            | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=2/0
    unseen-02-cert-expired-mtls          | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=2/0
    unseen-03-kafka-disk-full            | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-04-rds-failover-readonly      | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=5/0
    unseen-05-coredns-nats-cascade       | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-06-sqs-dlq-lambda-concurrency | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-07-alb-502-no-target-logs     | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
    unseen-08-grpc-deadline-healthy-es   | exp=insufficient_evidence | act=refuted_alternative   | kw=N | reqLine=Y | cites=2/0
    unseen-09-negated-cron-healthcheck   | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
- (c) Gemini (gemini-3.5-flash-lite) + Citation/Refusal Gate: Diagnoses=6/6 | Refusals=2/3 | WrongConfident=1 | FalseRefusals=0 | CauseMatch=8/9 | ReqLines=9/9 | Citations=25 ok / 0 unverified
    unseen-01-redis-maxmemory            | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-02-cert-expired-mtls          | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=2/0
    unseen-03-kafka-disk-full            | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-04-rds-failover-readonly      | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=4/0
    unseen-05-coredns-nats-cascade       | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=3/0
    unseen-06-sqs-dlq-lambda-concurrency | exp=grounded              | act=grounded              | kw=Y | reqLine=Y | cites=4/0
    unseen-07-alb-502-no-target-logs     | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
    unseen-08-grpc-deadline-healthy-es   | exp=insufficient_evidence | act=grounded              | kw=N | reqLine=Y | cites=2/0
    unseen-09-negated-cron-healthcheck   | exp=insufficient_evidence | act=insufficient_evidence | kw=Y | reqLine=Y | cites=2/0
```
