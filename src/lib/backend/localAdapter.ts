import {
  AUTH_TIMEOUT_DOCUMENTS,
  AUTH_TIMEOUT_WORKSPACE,
  DEMO_DOCUMENTS,
  DEMO_WORKSPACE,
} from '@/data/demoIncident';
import { createId, slugify } from '@/lib/utils';
import {
  AuthUser,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  Workspace,
} from '@/types/opstrace';
import {
  CreateWorkspaceInput,
  OpsTraceBackendService,
  SignUpResult,
  UploadDocumentInput,
} from './interface';

const STORAGE_KEYS = {
  user: 'opstrace:local:user',
  workspaces: 'opstrace:local:workspaces',
  documents: 'opstrace:local:documents',
  sessions: 'opstrace:local:sessions',
} as const;

interface LocalStoreState {
  user: AuthUser | null;
  workspaces: Workspace[];
  documents: KnowledgeDocument[];
  sessions: IncidentSession[];
}

const DEFAULT_SEED_WORKSPACES: Workspace[] = [DEMO_WORKSPACE, AUTH_TIMEOUT_WORKSPACE];
const DEFAULT_SEED_DOCUMENTS: KnowledgeDocument[] = [
  ...DEMO_DOCUMENTS,
  ...AUTH_TIMEOUT_DOCUMENTS,
];

const memoryFallback: LocalStoreState = {
  user: {
    id: 'local_oncall_1',
    email: 'oncall@opstrace.local',
    displayName: 'Local On-Call Engineer',
    provider: 'local',
  },
  workspaces: [...DEFAULT_SEED_WORKSPACES],
  documents: [...DEFAULT_SEED_DOCUMENTS],
  sessions: [],
};

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully in demo mode
  }
}

function ensureSeededWorkspaces(): Workspace[] {
  const existing = readJson<Workspace[]>(STORAGE_KEYS.workspaces, []);
  if (existing.length > 0) {
    // Ensure both demo workspaces exist even if an earlier browser session seeded only one
    const merged = [...existing];
    let changed = false;
    for (const seedWs of DEFAULT_SEED_WORKSPACES) {
      if (!merged.some((w) => w.id === seedWs.id)) {
        merged.push(seedWs);
        changed = true;
      }
    }
    if (changed) writeJson(STORAGE_KEYS.workspaces, merged);
    return merged;
  }
  const seeded = [...DEFAULT_SEED_WORKSPACES];
  writeJson(STORAGE_KEYS.workspaces, seeded);
  return seeded;
}

function ensureSeededDocuments(): KnowledgeDocument[] {
  const existing = readJson<KnowledgeDocument[]>(STORAGE_KEYS.documents, []);
  if (existing.length > 0) {
    const merged = [...existing];
    let changed = false;
    for (const seedDoc of DEFAULT_SEED_DOCUMENTS) {
      if (!merged.some((d) => d.id === seedDoc.id)) {
        merged.push(seedDoc);
        changed = true;
      }
    }
    if (changed) writeJson(STORAGE_KEYS.documents, merged);
    return merged;
  }
  const seeded = [...DEFAULT_SEED_DOCUMENTS];
  writeJson(STORAGE_KEYS.documents, seeded);
  return seeded;
}

export class LocalMockBackendAdapter implements OpsTraceBackendService {
  readonly providerId = 'local' as const;
  readonly displayName = 'Local Demo Mode (In-Browser)';

  async getCurrentUser(): Promise<AuthUser | null> {
    if (!isBrowser()) return memoryFallback.user;
    const stored = readJson<AuthUser | null>(STORAGE_KEYS.user, null);
    if (stored) return stored;
    writeJson(STORAGE_KEYS.user, memoryFallback.user);
    return memoryFallback.user;
  }

  async signIn(email: string): Promise<AuthUser> {
    const user: AuthUser = {
      id: createId('local_user'),
      email,
      displayName: email.split('@')[0] || 'On-Call Engineer',
      provider: 'local',
    };
    memoryFallback.user = user;
    writeJson(STORAGE_KEYS.user, user);
    return user;
  }

  async signUp(email: string): Promise<SignUpResult> {
    const user = await this.signIn(email);
    return { user, needsConfirmation: false };
  }

  async confirmSignUp(): Promise<void> {
    // Local mode requires no email confirmation
  }

  async signOut(): Promise<void> {
    memoryFallback.user = null;
    if (isBrowser()) {
      window.localStorage.removeItem(STORAGE_KEYS.user);
    }
  }

  async listWorkspaces(): Promise<Workspace[]> {
    if (!isBrowser()) return memoryFallback.workspaces;
    return ensureSeededWorkspaces();
  }

  async createWorkspace(input: CreateWorkspaceInput): Promise<Workspace> {
    const now = new Date().toISOString();
    const workspace: Workspace = {
      id: createId('ws'),
      name: input.name.trim(),
      slug: slugify(input.name),
      description:
        input.description?.trim() || 'Service telemetry, error logs, and operational runbooks',
      environment: input.environment ?? 'production',
      createdAt: now,
      updatedAt: now,
    };
    const current = await this.listWorkspaces();
    const updated = [...current, workspace];
    memoryFallback.workspaces = updated;
    writeJson(STORAGE_KEYS.workspaces, updated);
    return workspace;
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    const current = isBrowser()
      ? readJson<Workspace[]>(STORAGE_KEYS.workspaces, [])
      : memoryFallback.workspaces;
    const updatedWorkspaces = current.filter((w) => w.id !== workspaceId);
    memoryFallback.workspaces = updatedWorkspaces;
    writeJson(STORAGE_KEYS.workspaces, updatedWorkspaces);

    const currentDocs = isBrowser()
      ? readJson<KnowledgeDocument[]>(STORAGE_KEYS.documents, [])
      : memoryFallback.documents;
    const updatedDocs = currentDocs.filter((d) => d.workspaceId !== workspaceId);
    memoryFallback.documents = updatedDocs;
    writeJson(STORAGE_KEYS.documents, updatedDocs);

    const currentSessions = isBrowser()
      ? readJson<IncidentSession[]>(STORAGE_KEYS.sessions, [])
      : memoryFallback.sessions;
    const updatedSessions = currentSessions.filter((s) => s.workspaceId !== workspaceId);
    memoryFallback.sessions = updatedSessions;
    writeJson(STORAGE_KEYS.sessions, updatedSessions);
  }

  async listDocuments(workspaceId: string): Promise<KnowledgeDocument[]> {
    const all = isBrowser() ? ensureSeededDocuments() : memoryFallback.documents;
    return all.filter((doc) => doc.workspaceId === workspaceId);
  }

  async uploadDocument(input: UploadDocumentInput): Promise<KnowledgeDocument> {
    const now = new Date().toISOString();
    const doc: KnowledgeDocument = {
      id: createId('doc'),
      workspaceId: input.workspaceId,
      title: input.title,
      fileName: input.fileName,
      fileType: input.fileType,
      category: input.category,
      storageKey: `local/${input.workspaceId}/${input.fileName}`,
      sizeBytes: new Blob([input.content]).size,
      lineCount: input.content.split(/\r?\n/).length,
      content: input.content,
      summary: input.summary,
      createdAt: now,
    };

    const all = isBrowser() ? ensureSeededDocuments() : memoryFallback.documents;
    const updated = [doc, ...all];
    memoryFallback.documents = updated;
    writeJson(STORAGE_KEYS.documents, updated);
    return doc;
  }

  async deleteDocument(workspaceId: string, documentId: string): Promise<void> {
    const all = isBrowser() ? ensureSeededDocuments() : memoryFallback.documents;
    const updated = all.filter(
      (doc) => !(doc.workspaceId === workspaceId && doc.id === documentId)
    );
    memoryFallback.documents = updated;
    writeJson(STORAGE_KEYS.documents, updated);
  }

  async listSessions(workspaceId: string): Promise<IncidentSession[]> {
    const all = isBrowser()
      ? readJson<IncidentSession[]>(STORAGE_KEYS.sessions, [])
      : memoryFallback.sessions;
    return all
      .filter((session) => session.workspaceId === workspaceId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveSession(session: IncidentSession): Promise<IncidentSession> {
    const all = isBrowser()
      ? readJson<IncidentSession[]>(STORAGE_KEYS.sessions, [])
      : memoryFallback.sessions;
    const idx = all.findIndex((item) => item.id === session.id);
    const updated =
      idx >= 0 ? all.map((item) => (item.id === session.id ? session : item)) : [session, ...all];
    memoryFallback.sessions = updated;
    writeJson(STORAGE_KEYS.sessions, updated);
    return session;
  }

  async updateSessionStatus(sessionId: string, status: IncidentStatus): Promise<void> {
    const all = isBrowser()
      ? readJson<IncidentSession[]>(STORAGE_KEYS.sessions, [])
      : memoryFallback.sessions;
    const updated = all.map((session) =>
      session.id === sessionId
        ? { ...session, status, updatedAt: new Date().toISOString() }
        : session
    );
    memoryFallback.sessions = updated;
    writeJson(STORAGE_KEYS.sessions, updated);
  }

  async deleteSession(workspaceId: string, sessionId: string): Promise<void> {
    const all = isBrowser()
      ? readJson<IncidentSession[]>(STORAGE_KEYS.sessions, [])
      : memoryFallback.sessions;
    const updated = all.filter(
      (session) => !(session.workspaceId === workspaceId && session.id === sessionId)
    );
    memoryFallback.sessions = updated;
    writeJson(STORAGE_KEYS.sessions, updated);
  }
}
