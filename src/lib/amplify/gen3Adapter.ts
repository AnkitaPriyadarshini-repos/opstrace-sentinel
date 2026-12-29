import {
  CreateWorkspaceInput,
  OpsTraceBackendService,
  SignUpResult,
  UploadDocumentInput,
} from '@/lib/backend/interface';
import { createId, slugify } from '@/lib/utils';
import {
  AnalysisVerdict,
  AuthUser,
  CitationExcerpt,
  ConfidenceBreakdown,
  DocumentCategory,
  EnvironmentTier,
  IncidentMessage,
  IncidentSession,
  IncidentSeverity,
  IncidentStatus,
  KnowledgeDocument,
  RefutedHypothesis,
  RejectedCitation,
  SupportedFileExtension,
  TraceStage,
  TraceStep,
  TraceStepStatus,
  Workspace,
} from '@/types/opstrace';

export interface Gen3RuntimeConfig {
  apiUrl: string;
  apiKey?: string;
  authUrl?: string;
}

export interface Gen3DocumentRow {
  id: string;
  workspace_id: string;
  owner_id: string;
  name: string;
  title: string;
  file_type: SupportedFileExtension;
  kind: DocumentCategory;
  content: string;
  summary: string;
  line_count: number;
  size_bytes: number;
  created_at: string;
}

interface Gen3WorkspaceRow {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description?: string | null;
  environment?: EnvironmentTier | null;
  created_at: string;
  updated_at?: string | null;
}

interface Gen3SessionRow {
  id: string;
  workspace_id: string;
  owner_id: string;
  title: string;
  verdict: AnalysisVerdict;
  severity: IncidentSeverity;
  status?: IncidentStatus | null;
  query?: string | null;
  summary?: string | null;
  total_latency_ms?: number | null;
  confidence?: number | null;
  confidence_breakdown_json?: ConfidenceBreakdown | null;
  messages_json?: IncidentMessage[] | null;
  refuted_hypotheses_json?: RefutedHypothesis[] | null;
  missing_evidence_json?: string[] | null;
  rejected_citations_json?: RejectedCitation[] | null;
  created_at: string;
  updated_at?: string | null;
}

interface Gen3TraceStepRow {
  id: string;
  session_id: string;
  owner_id: string;
  step_order?: number | null;
  stage: TraceStage;
  summary: string;
  details_json?: {
    title?: string;
    status?: TraceStepStatus;
    latencyMs?: number;
    confidence?: number;
    details?: string;
    findings?: string[];
    citations?: CitationExcerpt[];
  } | null;
  created_at: string;
}

const SESSION_STORAGE_KEY = 'opstrace_gen3_session_v1';

export function getGen3Config(): Gen3RuntimeConfig | null {
  const amplifyBackendUrl = (
    process.env.AMPLIFY_BACKEND_URL ||
    process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const publishableKey = (
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY ||
    ''
  ).trim();

  const apiUrl = (
    process.env.AMPLIFY_GEN3_API_URL ||
    process.env.NEXT_PUBLIC_AMPLIFY_GEN3_API_URL ||
    (amplifyBackendUrl ? `${amplifyBackendUrl}/rest` : '')
  ).trim();
  const apiKey = (process.env.AMPLIFY_GEN3_API_KEY || publishableKey).trim();
  const authUrl = (
    process.env.AMPLIFY_GEN3_AUTH_URL ||
    process.env.NEXT_PUBLIC_AMPLIFY_GEN3_AUTH_URL ||
    (amplifyBackendUrl ? `${amplifyBackendUrl}/auth` : '')
  ).trim();

  if (!apiUrl) return null;
  return {
    apiUrl: apiUrl.replace(/\/+$/, ''),
    apiKey: apiKey || undefined,
    authUrl: authUrl ? authUrl.replace(/\/+$/, '') : undefined,
  };
}

export function isGen3Configured(): boolean {
  const cfg = getGen3Config();
  return Boolean(cfg && (cfg.apiKey || cfg.authUrl));
}

export function mapDocumentInputToGen3Row(
  input: UploadDocumentInput,
  ownerId: string,
  options?: { id?: string; createdAt?: string }
): Gen3DocumentRow {
  const createdAt = options?.createdAt ?? new Date().toISOString();
  const lineCount = input.content ? input.content.split(/\r?\n/).length : 0;
  const sizeBytes = new TextEncoder().encode(input.content).byteLength;

  return {
    id: options?.id ?? createId('doc'),
    workspace_id: input.workspaceId,
    owner_id: ownerId,
    name: input.fileName,
    title: input.title,
    file_type: input.fileType,
    kind: input.category,
    content: input.content,
    summary: input.summary,
    line_count: lineCount,
    size_bytes: sizeBytes,
    created_at: createdAt,
  };
}

/**
 * AWS Amplify Gen 3 backend adapter targeting managed PostgreSQL via the
 * PostgREST Data API and Better Auth session tokens.
 */
export class AmplifyGen3BackendAdapter implements OpsTraceBackendService {
  readonly providerId = 'amplify-gen3' as const;
  readonly displayName = 'AWS Amplify Gen 3 (PostgreSQL + Better Auth + PostgREST)';

  private activeUser: AuthUser | null = null;
  private bearerToken: string | null = null;

  private loadStoredAuth(): { user: AuthUser | null; token: string | null } {
    if (this.activeUser || this.bearerToken) {
      return { user: this.activeUser, token: this.bearerToken };
    }
    if (typeof window === 'undefined') {
      return { user: null, token: null };
    }
    try {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return { user: null, token: null };
      const parsed = JSON.parse(raw) as { user?: AuthUser; token?: string };
      this.activeUser = parsed.user ?? null;
      this.bearerToken = parsed.token ?? null;
      return { user: this.activeUser, token: this.bearerToken };
    } catch {
      return { user: null, token: null };
    }
  }

  private persistStoredAuth(user: AuthUser | null, token: string | null): void {
    this.activeUser = user;
    this.bearerToken = token;
    if (typeof window === 'undefined') return;
    try {
      if (!user && !token) {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user, token }));
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private requireConfig(): Gen3RuntimeConfig {
    const cfg = getGen3Config();
    const { token } = this.loadStoredAuth();
    if (!cfg || (!cfg.apiKey && !token && !cfg.authUrl)) {
      throw new Error(
        'Amplify Gen 3 persistence is not configured: set AMPLIFY_GEN3_API_URL and AMPLIFY_GEN3_API_KEY (or configure Better Auth session token).'
      );
    }
    return cfg;
  }

  private async resolveOwnerId(cfg: Gen3RuntimeConfig): Promise<string> {
    const current = await this.getCurrentUser();
    if (current) return current.id;
    if (cfg.apiKey) return 'service-account';
    throw new Error('Amplify Gen 3 authentication required: sign in with Better Auth first.');
  }

  private async rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const cfg = this.requireConfig();
    const { token } = this.loadStoredAuth();
    const hasLegacyGen3Key = Boolean(process.env.AMPLIFY_GEN3_API_KEY?.trim());
    const bearer = token || (hasLegacyGen3Key ? cfg.apiKey : undefined);
    if (!bearer && !cfg.apiKey) {
      throw new Error(
        'Amplify Gen 3 request blocked: missing AMPLIFY_BACKEND_PUBLISHABLE_KEY / AMPLIFY_GEN3_API_KEY or Better Auth bearer token.'
      );
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(cfg.apiKey ? { apikey: cfg.apiKey } : {}),
      ...(init.headers as Record<string, string> | undefined),
    };

    const res = await fetch(`${cfg.apiUrl}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Amplify Gen 3 Data API error (HTTP ${res.status}): ${detail.slice(0, 200) || res.statusText}`
      );
    }

    if (res.status === 204) {
      return undefined as T;
    }
    const text = await res.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const cfg = getGen3Config();
    if (!cfg) return null;

    const stored = this.loadStoredAuth();
    if (stored.user && stored.token) {
      return stored.user;
    }

    if (!cfg.authUrl) {
      return stored.user;
    }

    try {
      const res = await fetch(`${cfg.authUrl}/get-session`, {
        credentials: 'include',
        headers: stored.token ? { Authorization: `Bearer ${stored.token}` } : undefined,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        user?: { id?: string; email?: string; name?: string };
        session?: { token?: string };
      };
      if (!data.user?.id || !data.user.email) return null;
      const user: AuthUser = {
        id: data.user.id,
        email: data.user.email,
        displayName: data.user.name || data.user.email.split('@')[0],
        provider: 'amplify-gen3',
      };
      this.persistStoredAuth(user, data.session?.token ?? stored.token);
      return user;
    } catch {
      return null;
    }
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const cfg = this.requireConfig();
    const authBase = cfg.authUrl ?? `${cfg.apiUrl}/auth`;
    const res = await fetch(`${authBase}/sign-in/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { apikey: cfg.apiKey } : {}),
      },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new Error(`Better Auth sign-in failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      token?: string;
      user?: { id: string; email: string; name?: string };
    };
    if (!data.user?.id) {
      throw new Error('Better Auth sign-in succeeded without a user payload.');
    }
    const user: AuthUser = {
      id: data.user.id,
      email: data.user.email,
      displayName: data.user.name || data.user.email.split('@')[0],
      provider: 'amplify-gen3',
    };
    this.persistStoredAuth(user, data.token ?? null);
    return user;
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    const cfg = this.requireConfig();
    const authBase = cfg.authUrl ?? `${cfg.apiUrl}/auth`;
    const res = await fetch(`${authBase}/sign-up/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { apikey: cfg.apiKey } : {}),
      },
      credentials: 'include',
      body: JSON.stringify({
        email,
        password,
        name: email.split('@')[0] || 'engineer',
      }),
    });
    if (!res.ok) {
      throw new Error(`Better Auth sign-up failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      token?: string;
      user?: { id: string; email: string; name?: string };
    };
    if (!data.user?.id) {
      return { user: null, needsConfirmation: true };
    }
    const user: AuthUser = {
      id: data.user.id,
      email: data.user.email,
      displayName: data.user.name || data.user.email.split('@')[0],
      provider: 'amplify-gen3',
    };
    this.persistStoredAuth(user, data.token ?? null);
    return { user, needsConfirmation: false };
  }

  async confirmSignUp(email: string, code: string): Promise<void> {
    const cfg = this.requireConfig();
    const authBase = cfg.authUrl ?? `${cfg.apiUrl}/auth`;
    const res = await fetch(`${authBase}/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
    if (!res.ok) {
      throw new Error(`Better Auth verification failed (HTTP ${res.status}).`);
    }
  }

  async signOut(): Promise<void> {
    const cfg = getGen3Config();
    const { token } = this.loadStoredAuth();
    this.persistStoredAuth(null, null);
    if (!cfg?.authUrl) return;
    await fetch(`${cfg.authUrl}/sign-out`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => undefined);
  }

  async listWorkspaces(): Promise<Workspace[]> {
    this.requireConfig();
    const rows = await this.rest<Gen3WorkspaceRow[]>(
      '/workspaces?select=*&order=updated_at.desc'
    );
    return (rows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? '',
      environment: row.environment ?? 'production',
      createdAt: row.created_at,
      updatedAt: row.updated_at ?? row.created_at,
    }));
  }

  async createWorkspace(input: CreateWorkspaceInput): Promise<Workspace> {
    const cfg = this.requireConfig();
    const ownerId = await this.resolveOwnerId(cfg);
    const now = new Date().toISOString();
    const payload = {
      id: createId('ws'),
      owner_id: ownerId,
      name: input.name,
      slug: slugify(input.name),
      description: input.description ?? `${input.environment ?? 'production'} incident workspace`,
      environment: input.environment ?? 'production',
      created_at: now,
      updated_at: now,
    };

    const rows = await this.rest<Gen3WorkspaceRow[]>('/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const saved = rows?.[0];
    return {
      id: saved?.id ?? payload.id,
      name: saved?.name ?? payload.name,
      slug: saved?.slug ?? payload.slug,
      description: saved?.description ?? payload.description,
      environment: saved?.environment ?? payload.environment,
      createdAt: saved?.created_at ?? payload.created_at,
      updatedAt: saved?.updated_at ?? payload.updated_at,
    };
  }

  async listDocuments(workspaceId: string): Promise<KnowledgeDocument[]> {
    this.requireConfig();
    const rows = await this.rest<Gen3DocumentRow[]>(
      `/documents?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=*&order=created_at.desc`
    );
    return (rows ?? []).map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      title: row.title || row.name,
      fileName: row.name,
      fileType: row.file_type,
      category: row.kind,
      storageKey: `pg://documents/${row.id}`,
      sizeBytes: row.size_bytes,
      lineCount: row.line_count,
      content: row.content,
      summary: row.summary,
      createdAt: row.created_at,
    }));
  }

  async uploadDocument(input: UploadDocumentInput): Promise<KnowledgeDocument> {
    const cfg = this.requireConfig();
    const ownerId = await this.resolveOwnerId(cfg);
    const rowPayload = mapDocumentInputToGen3Row(input, ownerId);

    const rows = await this.rest<Gen3DocumentRow[]>('/documents', {
      method: 'POST',
      body: JSON.stringify(rowPayload),
    });
    const saved = rows?.[0] ?? rowPayload;

    return {
      id: saved.id,
      workspaceId: saved.workspace_id,
      title: saved.title || saved.name,
      fileName: saved.name,
      fileType: saved.file_type,
      category: saved.kind,
      storageKey: `pg://documents/${saved.id}`,
      sizeBytes: saved.size_bytes,
      lineCount: saved.line_count,
      content: saved.content,
      summary: saved.summary,
      createdAt: saved.created_at,
    };
  }

  async deleteDocument(workspaceId: string, documentId: string): Promise<void> {
    this.requireConfig();
    await this.rest<void>(
      `/documents?id=eq.${encodeURIComponent(documentId)}&workspace_id=eq.${encodeURIComponent(workspaceId)}`,
      { method: 'DELETE' }
    );
  }

  async listSessions(workspaceId: string): Promise<IncidentSession[]> {
    this.requireConfig();
    const sessionRows = await this.rest<Gen3SessionRow[]>(
      `/incident_sessions?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=*&order=updated_at.desc`
    );

    const sessions: IncidentSession[] = [];
    for (const row of sessionRows ?? []) {
      const stepRows = await this.rest<Gen3TraceStepRow[]>(
        `/trace_steps?session_id=eq.${encodeURIComponent(row.id)}&select=*&order=step_order.asc`
      );
      const traceSteps: TraceStep[] = (stepRows ?? []).map((st, idx) => ({
        id: st.id,
        sessionId: row.id,
        stepOrder: st.step_order ?? idx + 1,
        stage: st.stage,
        title: st.details_json?.title ?? st.stage,
        status: st.details_json?.status ?? 'completed',
        latencyMs: st.details_json?.latencyMs ?? 0,
        confidence: st.details_json?.confidence ?? 0,
        summary: st.summary,
        details: st.details_json?.details ?? '',
        findings: st.details_json?.findings ?? [],
        citations: st.details_json?.citations ?? [],
      }));

      sessions.push({
        id: row.id,
        workspaceId: row.workspace_id,
        title: row.title,
        severity: row.severity,
        status: row.status ?? 'investigating',
        verdict: row.verdict,
        query: row.query ?? '',
        summary: row.summary ?? '',
        totalLatencyMs: row.total_latency_ms ?? 0,
        overallConfidence: row.confidence ?? 0,
        confidenceBreakdown: row.confidence_breakdown_json ?? undefined,
        refutedHypotheses: row.refuted_hypotheses_json ?? undefined,
        missingEvidence: row.missing_evidence_json ?? undefined,
        rejectedCitations: row.rejected_citations_json ?? undefined,
        traceSteps,
        messages: row.messages_json ?? [],
        createdAt: row.created_at,
        updatedAt: row.updated_at ?? row.created_at,
      });
    }

    return sessions;
  }

  async saveSession(session: IncidentSession): Promise<IncidentSession> {
    const cfg = this.requireConfig();
    const ownerId = await this.resolveOwnerId(cfg);
    const now = new Date().toISOString();

    const sessionPayload: Gen3SessionRow = {
      id: session.id,
      workspace_id: session.workspaceId,
      owner_id: ownerId,
      title: session.title,
      verdict: session.verdict,
      severity: session.severity,
      status: session.status,
      query: session.query,
      summary: session.summary,
      total_latency_ms: session.totalLatencyMs,
      confidence: session.overallConfidence,
      confidence_breakdown_json: session.confidenceBreakdown ?? null,
      messages_json: session.messages,
      refuted_hypotheses_json: session.refutedHypotheses ?? [],
      missing_evidence_json: session.missingEvidence ?? [],
      rejected_citations_json: session.rejectedCitations ?? [],
      created_at: session.createdAt,
      updated_at: now,
    };

    await this.rest<Gen3SessionRow[]>('/incident_sessions', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(sessionPayload),
    });

    if (session.traceSteps.length > 0) {
      const stepRows: Gen3TraceStepRow[] = session.traceSteps.map((step) => ({
        id: step.id,
        session_id: session.id,
        owner_id: ownerId,
        step_order: step.stepOrder,
        stage: step.stage,
        summary: step.summary,
        details_json: {
          title: step.title,
          status: step.status,
          latencyMs: step.latencyMs,
          confidence: step.confidence,
          details: step.details,
          findings: step.findings,
          citations: step.citations,
        },
        created_at: now,
      }));

      await this.rest<Gen3TraceStepRow[]>('/trace_steps', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(stepRows),
      });
    }

    return {
      ...session,
      updatedAt: now,
    };
  }

  async updateSessionStatus(sessionId: string, status: IncidentStatus): Promise<void> {
    this.requireConfig();
    await this.rest<void>(
      `/incident_sessions?id=eq.${encodeURIComponent(sessionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
      }
    );
  }
}
