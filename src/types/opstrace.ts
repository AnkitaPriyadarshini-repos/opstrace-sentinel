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

export type TraceStepStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'refuted'
  | 'insufficient_evidence'
  | 'failed';

export type AnalysisVerdict =
  | 'grounded'
  | 'refuted_alternative'
  | 'insufficient_evidence'
  | 'no_failure_signature_found';

export type BackendProviderId = 'local' | 'amplify-gen2' | 'amplify-gen3';

export type ExecutionMode = 'local' | 'aws';

export type IngestionMode = 'LIVE' | 'SIMULATED';

export type EscalationReviewStatus = 'needs_review' | 'approved' | 'edited' | 'runbook_gap';

export interface EscalationTrailStepSnapshot {
  stepOrder: number;
  title: string;
  status: TraceStepStatus;
  summary: string;
}

export interface EscalationQueueItem {
  id: string;
  source: 'workspace' | 'verify';
  sessionId?: string;
  workspaceId?: string;
  title: string;
  query: string;
  verdict: AnalysisVerdict;
  confidenceScore: number;
  missingEvidence: string[];
  refutedSummary: string[];
  trailSteps: EscalationTrailStepSnapshot[];
  reviewerNote?: string;
  runbookGapTopic?: string;
  reviewStatus: EscalationReviewStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RunbookGapSummary {
  topic: string;
  count: number;
  latestQuery: string;
  sources: string[];
}

export interface CoeSectionOverrides {
  executiveSummary?: string;
  remediationActions?: string;
  preventionChecklist?: string;
}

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
  line_id?: string;
  snippetHash?: string;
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

export interface RejectedCitation {
  id: string;
  documentId: string;
  fileName: string;
  startLine: number;
  endLine: number;
  reason: string;
}

export interface RefutedHypothesis {
  hypothesis: string;
  counterEvidence: string;
  citationIds: string[];
}

export interface ConfidenceBreakdown {
  sourceDiversityCount: number;
  diversityScore: number;
  citationCount: number;
  citationCoverageScore: number;
  verificationFactor: number;
  contradictionPenalty: number;
  capApplied: number | null;
  finalScore: number;
  rationale: string;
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
  verdict: AnalysisVerdict;
  query: string;
  summary: string;
  totalLatencyMs: number;
  overallConfidence: number;
  confidenceBreakdown?: ConfidenceBreakdown;
  refutedHypotheses?: RefutedHypothesis[];
  missingEvidence?: string[];
  rejectedCitations?: RejectedCitation[];
  causalityWarning?: string;
  fallbackReason?: string;
  fallbackDetail?: string;
  redactedSecretsCount?: number;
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
  gen3Configured?: boolean;
  backendProvider?: BackendProviderId;
  backendStatus?: 'ready' | 'waking' | 'unconfigured';
  llmConfigured: boolean;
  llmProvider: 'bedrock' | 'local-engine';
  cloudwatchConfigured: boolean;
  ingestionMode: IngestionMode;
  allowDemoMode: boolean;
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
  useLiveCloudWatch?: boolean;
  cloudWatchLogGroup?: string;
}

export interface AnalyzeIncidentResponse {
  sessionTitle: string;
  severity: IncidentSeverity;
  verdict: AnalysisVerdict;
  ingestionMode?: IngestionMode;
  ingestionWarning?: string;
  answer: string;
  summary: string;
  totalLatencyMs: number;
  overallConfidence: number;
  confidenceBreakdown: ConfidenceBreakdown;
  refutedHypotheses: RefutedHypothesis[];
  missingEvidence: string[];
  rejectedCitations: RejectedCitation[];
  causalityWarning?: string;
  fallbackReason?: string;
  fallbackDetail?: string;
  redactedSecretsCount?: number;
  engineUsed: 'bedrock' | 'local-engine';
  traceSteps: Omit<TraceStep, 'id' | 'sessionId'>[];
  citations: CitationExcerpt[];
}
