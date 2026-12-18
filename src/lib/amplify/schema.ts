import { type ClientSchema, a } from '@aws-amplify/data-schema';

/**
 * Shared OpsTrace data schema built with @aws-amplify/data-schema so frontend
 * TypeScript clients stay strictly typed without pulling CDK/OpenTelemetry
 * bundled dependencies into the Next.js root install.
 */
export const opsTraceSchema = a.schema({
  Workspace: a
    .model({
      name: a.string().required(),
      slug: a.string().required(),
      description: a.string(),
      environment: a.enum(['production', 'staging', 'development']),
      documents: a.hasMany('Document', 'workspaceId'),
      sessions: a.hasMany('IncidentSession', 'workspaceId'),
    })
    .authorization((allow) => [allow.owner()]),

  Document: a
    .model({
      workspaceId: a.id().required(),
      workspace: a.belongsTo('Workspace', 'workspaceId'),
      title: a.string().required(),
      fileName: a.string().required(),
      fileType: a.enum(['md', 'txt', 'json', 'log']),
      category: a.enum(['runbook', 'log', 'telemetry', 'postmortem']),
      storageKey: a.string().required(),
      sizeBytes: a.integer().required(),
      lineCount: a.integer().required(),
      summary: a.string(),
    })
    .authorization((allow) => [allow.owner()]),

  IncidentSession: a
    .model({
      workspaceId: a.id().required(),
      workspace: a.belongsTo('Workspace', 'workspaceId'),
      title: a.string().required(),
      severity: a.enum(['sev1', 'sev2', 'sev3']),
      status: a.enum(['investigating', 'mitigated', 'resolved']),
      verdict: a.enum(['grounded', 'refuted_alternative', 'insufficient_evidence']),
      query: a.string().required(),
      summary: a.string(),
      totalLatencyMs: a.integer(),
      overallConfidence: a.float(),
      traceSteps: a.hasMany('TraceStep', 'sessionId'),
    })
    .authorization((allow) => [allow.owner()]),

  TraceStep: a
    .model({
      sessionId: a.id().required(),
      session: a.belongsTo('IncidentSession', 'sessionId'),
      stepOrder: a.integer().required(),
      stage: a.enum([
        'LOG_PARSING',
        'RUNBOOK_RETRIEVAL',
        'ROOT_CAUSE_HYPOTHESIS',
        'VERIFICATION_CHECK',
        'ACTIONABLE_MITIGATION',
      ]),
      title: a.string().required(),
      status: a.enum([
        'pending',
        'running',
        'completed',
        'refuted',
        'insufficient_evidence',
        'failed',
      ]),
      latencyMs: a.integer().required(),
      confidence: a.float().required(),
      summary: a.string().required(),
      details: a.string(),
      citationsJson: a.json(),
    })
    .authorization((allow) => [allow.owner()]),
});

export type Schema = ClientSchema<typeof opsTraceSchema>;
