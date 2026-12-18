export type EnvironmentTier = 'production' | 'staging' | 'development';

export type SupportedFileExtension = 'md' | 'txt' | 'json' | 'log';

export type DocumentCategory = 'runbook' | 'log' | 'telemetry' | 'postmortem';

export type IncidentSeverity = 'sev1' | 'sev2' | 'sev3';

export type IncidentStatus = 'investigating' | 'mitigated' | 'resolved';

export type TraceStage =
  | 'LOG_PARSING'
  | 'RUNBOOK_RETRIEVAL'
  | 'ROOT_CAUSE_HYPOTHESIS'
  | 'VERIFICATION_CHECK'
  | 'ACTIONABLE_MITIGATION';

export type TraceStepStatus = 'pending' | 'running' | 'completed' | 'failed';

export type BackendProviderId = 'local' | 'amplify-gen2' | 'amplify-gen3';

export type ExecutionMode = 'local' | 'aws';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  environment: EnvironmentTier;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  workspaceId: string;
  title: string;
  fileName: string;
  fileType: SupportedFileExtension;
  category: DocumentCategory;
  storageKey: string;
  sizeBytes: number;
  lineCount: number;
  content: string;
  summary: string;
  createdAt: string;
}

export interface CitationExcerpt {
  id: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  category: DocumentCategory;
  startLine: number;
  endLine: number;
  excerpt: string;
  relevanceScore: number;
  reason: string;
}

export interface TraceStep {
  id: string;
  sessionId: string;
  stepOrder: number;
  stage: TraceStage;
  title: string;
  status: TraceStepStatus;
  latencyMs: number;
  confidence: number;
  summary: string;
  details: string;
  findings: string[];
  citations: CitationExcerpt[];
}

export interface IncidentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  citations: CitationExcerpt[];
  sessionId?: string;
}

export interface IncidentSession {
  id: string;
  workspaceId: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  query: string;
  summary: string;
  totalLatencyMs: number;
  overallConfidence: number;
  traceSteps: TraceStep[];
  messages: IncidentMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  provider: BackendProviderId;
}

export interface RuntimeHealth {
  amplifyConfigured: boolean;
  llmConfigured: boolean;
  llmProvider: 'openai' | 'anthropic' | 'local-engine';
  forceLocalMode: boolean;
  recommendedMode: ExecutionMode;
}

export interface AnalyzeIncidentRequest {
  workspaceId: string;
  workspaceName: string;
  query: string;
  documents: Pick<
    KnowledgeDocument,
    'id' | 'title' | 'fileName' | 'fileType' | 'category' | 'content'
  >[];
  history: Pick<IncidentMessage, 'role' | 'content'>[];
  preferLocalEngine?: boolean;
}

export interface AnalyzeIncidentResponse {
  sessionTitle: string;
  severity: IncidentSeverity;
  answer: string;
  summary: string;
  totalLatencyMs: number;
  overallConfidence: number;
  engineUsed: 'openai' | 'anthropic' | 'local-engine';
  traceSteps: Omit<TraceStep, 'id' | 'sessionId'>[];
  citations: CitationExcerpt[];
}
