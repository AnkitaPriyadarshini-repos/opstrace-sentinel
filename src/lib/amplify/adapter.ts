import {
  confirmSignUp as amplifyConfirmSignUp,
  fetchUserAttributes,
  getCurrentUser as amplifyGetCurrentUser,
  signIn as amplifySignIn,
  signOut as amplifySignOut,
  signUp as amplifySignUp,
} from 'aws-amplify/auth';
import { downloadData, remove as removeStorageObject, uploadData } from 'aws-amplify/storage';
import {
  CreateWorkspaceInput,
  OpsTraceBackendService,
  SignUpResult,
  UploadDocumentInput,
} from '@/lib/backend/interface';
import { slugify } from '@/lib/utils';
import {
  AuthUser,
  CitationExcerpt,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  TraceStep,
  Workspace,
} from '@/types/opstrace';
import { ensureAmplifyConfigured, getAmplifyDataClient } from './client';

/**
 * AWS Amplify Gen 2 adapter (Cognito + AppSync/DynamoDB + S3).
 * Implements the unified OpsTraceBackendService interface so UI & reasoning
 * layers remain decoupled from the underlying cloud persistence provider.
 */
export class AmplifyGen2BackendAdapter implements OpsTraceBackendService {
  readonly providerId = 'amplify-gen2' as const;
  readonly displayName = 'AWS Amplify Gen 2 (Cognito + Data + S3)';

  private async requireConfigured(): Promise<void> {
    const ok = await ensureAmplifyConfigured();
    if (!ok) {
      throw new Error(
        'AWS Amplify Gen 2 outputs (amplify_outputs.json) are not configured. Switch to Local Demo Mode or run `npx ampx sandbox`.'
      );
    }
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const ok = await ensureAmplifyConfigured();
    if (!ok) return null;

    try {
      const current = await amplifyGetCurrentUser();
      const attrs = await fetchUserAttributes().catch(() => ({} as Record<string, string>));
      const email = attrs.email ?? current.signInDetails?.loginId ?? current.username;
      return {
        id: current.userId,
        email,
        displayName: email.split('@')[0] || current.username,
        provider: 'amplify-gen2',
      };
    } catch {
      return null;
    }
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    await this.requireConfigured();
    const result = await amplifySignIn({ username: email, password });
    if (!result.isSignedIn) {
      throw new Error(`Sign-in requires next step: ${result.nextStep.signInStep}`);
    }
    const user = await this.getCurrentUser();
    if (!user) {
      throw new Error('Signed in with Cognito, but failed to load user profile.');
    }
    return user;
  }

  async signUp(email: string, password: string): Promise<SignUpResult> {
    await this.requireConfigured();
    const res = await amplifySignUp({
      username: email,
      password,
      options: { userAttributes: { email } },
    });
    if (res.isSignUpComplete) {
      const user = await this.signIn(email, password);
      return { user, needsConfirmation: false };
    }
    return { user: null, needsConfirmation: true };
  }

  async confirmSignUp(email: string, code: string): Promise<void> {
    await this.requireConfigured();
    await amplifyConfirmSignUp({ username: email, confirmationCode: code });
  }

  async signOut(): Promise<void> {
    const ok = await ensureAmplifyConfigured();
    if (!ok) return;
    await amplifySignOut();
  }

  async listWorkspaces(): Promise<Workspace[]> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const { data, errors } = await client.models.Workspace.list();
    if (errors?.length) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }
    return (data ?? []).map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      description: w.description ?? '',
      environment: w.environment ?? 'production',
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    }));
  }

  async createWorkspace(input: CreateWorkspaceInput): Promise<Workspace> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const { data, errors } = await client.models.Workspace.create({
      name: input.name.trim(),
      slug: slugify(input.name),
      description:
        input.description?.trim() || 'Service telemetry, error logs, and operational runbooks',
      environment: input.environment ?? 'production',
    });
    if (errors?.length || !data) {
      throw new Error(errors?.map((e) => e.message).join('; ') || 'Failed to create workspace');
    }
    return {
      id: data.id,
      name: data.name,
      slug: data.slug,
      description: data.description ?? '',
      environment: data.environment ?? 'production',
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    await client.models.Workspace.delete({ id: workspaceId });
  }

  async listDocuments(workspaceId: string): Promise<KnowledgeDocument[]> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const { data, errors } = await client.models.Document.list({
      filter: { workspaceId: { eq: workspaceId } },
    });
    if (errors?.length) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }

    const docs = await Promise.all(
      (data ?? []).map(async (item): Promise<KnowledgeDocument> => {
        let content = '';
        try {
          const downloaded = await downloadData({ path: item.storageKey }).result;
          content = await downloaded.body.text();
        } catch {
          content = item.summary ?? '';
        }

        return {
          id: item.id,
          workspaceId: item.workspaceId,
          title: item.title,
          fileName: item.fileName,
          fileType: item.fileType ?? 'txt',
          category: item.category ?? 'log',
          storageKey: item.storageKey,
          sizeBytes: item.sizeBytes,
          lineCount: item.lineCount,
          content,
          summary: item.summary ?? '',
          createdAt: item.createdAt,
        };
      })
    );

    return docs;
  }

  async uploadDocument(input: UploadDocumentInput): Promise<KnowledgeDocument> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const user = await this.getCurrentUser();
    const entityPrefix = user?.id ?? 'shared';
    const storageKey = `knowledge/${entityPrefix}/${input.workspaceId}/${Date.now()}-${input.fileName}`;

    await uploadData({
      path: storageKey,
      data: input.content,
      options: { contentType: 'text/plain; charset=utf-8' },
    }).result;

    const lineCount = input.content.split(/\r?\n/).length;
    const sizeBytes = new Blob([input.content]).size;

    const { data, errors } = await client.models.Document.create({
      workspaceId: input.workspaceId,
      title: input.title,
      fileName: input.fileName,
      fileType: input.fileType,
      category: input.category,
      storageKey,
      sizeBytes,
      lineCount,
      summary: input.summary,
    });

    if (errors?.length || !data) {
      throw new Error(errors?.map((e) => e.message).join('; ') || 'Failed to save document metadata');
    }

    return {
      id: data.id,
      workspaceId: data.workspaceId,
      title: data.title,
      fileName: data.fileName,
      fileType: data.fileType ?? input.fileType,
      category: data.category ?? input.category,
      storageKey: data.storageKey,
      sizeBytes: data.sizeBytes,
      lineCount: data.lineCount,
      content: input.content,
      summary: data.summary ?? input.summary,
      createdAt: data.createdAt,
    };
  }

  async deleteDocument(_workspaceId: string, documentId: string): Promise<void> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const { data } = await client.models.Document.get({ id: documentId });
    if (data?.storageKey) {
      await removeStorageObject({ path: data.storageKey }).catch(() => undefined);
    }
    await client.models.Document.delete({ id: documentId });
  }

  async listSessions(workspaceId: string): Promise<IncidentSession[]> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    const { data, errors } = await client.models.IncidentSession.list({
      filter: { workspaceId: { eq: workspaceId } },
    });
    if (errors?.length) {
      throw new Error(errors.map((e) => e.message).join('; '));
    }

    const sessions = await Promise.all(
      (data ?? []).map(async (session): Promise<IncidentSession> => {
        const stepsRes = await client.models.TraceStep.list({
          filter: { sessionId: { eq: session.id } },
        });

        const traceSteps: TraceStep[] = (stepsRes.data ?? [])
          .sort((a, b) => a.stepOrder - b.stepOrder)
          .map((step) => {
            let parsedCitations: CitationExcerpt[] = [];
            try {
              if (typeof step.citationsJson === 'string') {
                parsedCitations = JSON.parse(step.citationsJson) as CitationExcerpt[];
              } else if (Array.isArray(step.citationsJson)) {
                parsedCitations = step.citationsJson as unknown as CitationExcerpt[];
              }
            } catch {
              parsedCitations = [];
            }

            return {
              id: step.id,
              sessionId: step.sessionId,
              stepOrder: step.stepOrder,
              stage: step.stage ?? 'LOG_PARSING',
              title: step.title,
              status: step.status ?? 'completed',
              latencyMs: step.latencyMs,
              confidence: step.confidence,
              summary: step.summary,
              details: step.details ?? '',
              findings: [],
              citations: parsedCitations,
            };
          });

        return {
          id: session.id,
          workspaceId: session.workspaceId,
          title: session.title,
          severity: session.severity ?? 'sev2',
          status: session.status ?? 'investigating',
          verdict: session.verdict ?? 'grounded',
          query: session.query,
          summary: session.summary ?? '',
          totalLatencyMs: session.totalLatencyMs ?? 0,
          overallConfidence: session.overallConfidence ?? 0.85,
          traceSteps,
          messages: [
            {
              id: `${session.id}_q`,
              role: 'user',
              content: session.query,
              timestamp: session.createdAt,
              citations: [],
              sessionId: session.id,
            },
            {
              id: `${session.id}_a`,
              role: 'assistant',
              content: session.summary ?? '',
              timestamp: session.updatedAt,
              citations: traceSteps.flatMap((s) => s.citations),
              sessionId: session.id,
            },
          ],
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
        };
      })
    );

    return sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveSession(session: IncidentSession): Promise<IncidentSession> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();

    const { data, errors } = await client.models.IncidentSession.create({
      workspaceId: session.workspaceId,
      title: session.title,
      severity: session.severity,
      status: session.status,
      verdict:
        session.verdict === 'no_failure_signature_found'
          ? 'insufficient_evidence'
          : session.verdict,
      query: session.query,
      summary: session.summary,
      totalLatencyMs: session.totalLatencyMs,
      overallConfidence: session.overallConfidence,
    });

    if (errors?.length || !data) {
      throw new Error(errors?.map((e) => e.message).join('; ') || 'Failed to persist session');
    }

    await Promise.all(
      session.traceSteps.map((step) =>
        client.models.TraceStep.create({
          sessionId: data.id,
          stepOrder: step.stepOrder,
          stage: step.stage,
          title: step.title,
          status: step.status,
          latencyMs: step.latencyMs,
          confidence: step.confidence,
          summary: step.summary,
          details: step.details,
          citationsJson: JSON.stringify(step.citations),
        })
      )
    );

    return {
      ...session,
      id: data.id,
    };
  }

  async updateSessionStatus(sessionId: string, status: IncidentStatus): Promise<void> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    await client.models.IncidentSession.update({
      id: sessionId,
      status,
    });
  }

  async deleteSession(_workspaceId: string, sessionId: string): Promise<void> {
    await this.requireConfigured();
    const client = getAmplifyDataClient();
    await client.models.IncidentSession.delete({ id: sessionId });
  }
}
