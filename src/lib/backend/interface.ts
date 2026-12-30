import {
  AuthUser,
  BackendProviderId,
  DocumentCategory,
  EnvironmentTier,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  SupportedFileExtension,
  Workspace,
} from '@/types/opstrace';

export interface CreateWorkspaceInput {
  name: string;
  description?: string;
  environment?: EnvironmentTier;
}

export interface UploadDocumentInput {
  workspaceId: string;
  title: string;
  fileName: string;
  fileType: SupportedFileExtension;
  category: DocumentCategory;
  content: string;
  summary: string;
}

export interface SignUpResult {
  user: AuthUser | null;
  needsConfirmation: boolean;
}

/**
 * Single service boundary for OpsTrace auth, workspace/incident persistence,
 * and knowledge/log document storage.
 *
 * Implementations can target:
 * - Local mock storage (zero-config localhost demo)
 * - AWS Amplify Gen 2 (Cognito + AppSync/DynamoDB + S3)
 * - AWS Amplify Gen 3 (managed PostgreSQL + Auth APIs)
 */
export interface OpsTraceBackendService {
  readonly providerId: BackendProviderId;
  readonly displayName: string;

  // Authentication
  getCurrentUser(): Promise<AuthUser | null>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signUp(email: string, password: string): Promise<SignUpResult>;
  confirmSignUp(email: string, code: string): Promise<void>;
  resendVerificationEmail?(email: string): Promise<void>;
  signOut(): Promise<void>;

  // Workspaces
  listWorkspaces(): Promise<Workspace[]>;
  createWorkspace(input: CreateWorkspaceInput): Promise<Workspace>;
  deleteWorkspace(workspaceId: string): Promise<void>;

  // Documents & Storage
  listDocuments(workspaceId: string): Promise<KnowledgeDocument[]>;
  uploadDocument(input: UploadDocumentInput): Promise<KnowledgeDocument>;
  deleteDocument(workspaceId: string, documentId: string): Promise<void>;

  // Incident Sessions & Reasoning Trace Persistence
  listSessions(workspaceId: string): Promise<IncidentSession[]>;
  saveSession(session: IncidentSession): Promise<IncidentSession>;
  updateSessionStatus(sessionId: string, status: IncidentStatus): Promise<void>;
  deleteSession(workspaceId: string, sessionId: string): Promise<void>;
}
