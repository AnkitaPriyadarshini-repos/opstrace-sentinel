'use client';

import { DataSafetyNotice } from '@/components/incident/DataSafetyNotice';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileCode2,
  FileJson,
  FileText,
  FolderGit2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  cn,
  formatBytes,
  NO_FAILURE_SIGNATURE_BADGE_LABEL,
  NO_FAILURE_SIGNATURE_MESSAGE,
} from '@/lib/utils';
import {
  EnvironmentTier,
  IncidentSession,
  KnowledgeDocument,
  Workspace,
} from '@/types/opstrace';

interface SidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  documents: KnowledgeDocument[];
  selectedDocumentId: string | null;
  sessions: IncidentSession[];
  activeSessionId: string | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string, env: EnvironmentTier) => Promise<void>;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void>;
  onUploadFiles: (files: FileList) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  onSelectDocument: (doc: KnowledgeDocument) => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => Promise<void>;
  onNewInvestigation?: () => void;
  onCloseMobileDrawer?: () => void;
  escalationCount?: number;
  isEscalationQueueOpen?: boolean;
  onOpenEscalationQueue?: () => void;
  isSignedIn?: boolean;
  isLoadingWorkspaces?: boolean;
}

function getFileIcon(ext: KnowledgeDocument['fileType']) {
  switch (ext) {
    case 'json':
      return FileJson;
    case 'md':
      return FileCode2;
    default:
      return FileText;
  }
}

export function Sidebar({
  workspaces,
  activeWorkspaceId,
  documents,
  selectedDocumentId,
  sessions,
  activeSessionId,
  onSelectWorkspace,
  onCreateWorkspace,
  onDeleteWorkspace,
  onUploadFiles,
  onDeleteDocument,
  onSelectDocument,
  onSelectSession,
  onDeleteSession,
  onNewInvestigation,
  onCloseMobileDrawer,
  escalationCount = 0,
  isEscalationQueueOpen = false,
  onOpenEscalationQueue,
  isSignedIn = false,
  isLoadingWorkspaces = false,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isCreatingWs, setIsCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsEnv, setNewWsEnv] = useState<EnvironmentTier>('production');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'workspace'; id: string; label: string }
    | { kind: 'session'; id: string; label: string }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!onCloseMobileDrawer) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !pendingDelete && typeof window !== 'undefined' && window.innerWidth < 768) {
        onCloseMobileDrawer?.();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCloseMobileDrawer, pendingDelete]);

  async function handleConfirmDelete() {
    if (!pendingDelete || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      if (pendingDelete.kind === 'workspace' && onDeleteWorkspace) {
        await onDeleteWorkspace(pendingDelete.id);
      } else if (pendingDelete.kind === 'session' && onDeleteSession) {
        await onDeleteSession(pendingDelete.id);
      }
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : `Failed to delete ${pendingDelete.kind}. Please retry.`
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleRemoveDocument(documentId: string) {
    setDeleteError(null);
    try {
      await onDeleteDocument(documentId);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isLoadingWorkspaces || !newWsName.trim()) return;
    await onCreateWorkspace(newWsName.trim(), newWsEnv);
    setNewWsName('');
    setIsCreatingWs(false);
  }

  async function handleFiles(files: FileList | null) {
    if (isLoadingWorkspaces || !files || files.length === 0) return;
    setUploadNotice(null);
    try {
      await onUploadFiles(files);
      setUploadNotice(`Indexed ${files.length} file${files.length > 1 ? 's' : ''}`);
      setTimeout(() => setUploadNotice(null), 2500);
    } catch (err) {
      setUploadNotice(err instanceof Error ? err.message : 'Unsupported file type');
    }
  }

  const effectiveSelectedDocId = selectedDocumentId ?? documents[0]?.id ?? null;

  const dedupedSessions = (() => {
    const seen = new Set<string>();
    const list: IncidentSession[] = [];
    for (const s of sessions) {
      const key = `${s.workspaceId}::${s.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(s);
      if (list.length >= 6) break;
    }
    return list;
  })();

  return (
    <div className="fixed inset-0 z-40 flex md:static md:inset-auto md:z-auto md:h-full">
      {onCloseMobileDrawer && (
        <button
          type="button"
          aria-label="Close workspace navigation"
          onClick={onCloseMobileDrawer}
          className="fixed inset-0 bg-[#171715]/50 backdrop-blur-[1px] md:hidden"
        />
      )}
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] shrink-0 flex-col border-r border-[#D6D3CB] bg-[#EFECE6] shadow-xl md:w-56 xl:w-60 md:shadow-none">
        {/* Top Action Bar: New Investigation + Mobile Drawer Close */}
        <div className="flex items-center gap-2 border-b border-[#D6D3CB] px-3 py-2.5">
          <button
            type="button"
            onClick={() => {
              onNewInvestigation?.();
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                onCloseMobileDrawer?.();
              }
            }}
            className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-[2px] border border-[#171715] bg-[#171715] px-3 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">New investigation</span>
          </button>
          {onCloseMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              aria-label="Close navigation drawer"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] text-[#57554E] transition-colors hover:border-[#171715] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] md:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {onOpenEscalationQueue && (
          <div className="border-b border-[#D6D3CB] px-3 py-2">
            <button
              type="button"
              onClick={() => {
                onOpenEscalationQueue();
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  onCloseMobileDrawer?.();
                }
              }}
              className={cn(
                'flex w-full items-center justify-between gap-2 rounded-[2px] border px-2.5 py-1.5 font-sans text-xs font-medium transition-colors',
                isEscalationQueueOpen
                  ? 'border-[#9A3412] bg-[#FFFBEB] text-[#9A3412]'
                  : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#171715] hover:border-[#9A3412]'
              )}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#9A3412]" />
                <span className="truncate">On-Call Queue</span>
              </span>
              <span className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#9A3412] tabular-nums">
                {escalationCount}
              </span>
            </button>
          </div>
        )}

        {/* Scrollable Workbench Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {/* 1. History */}
          <section aria-label="History">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57554E]">
                History
              </span>
              <span className="font-mono text-[11px] text-[#625F58] tabular-nums">
                {dedupedSessions.length}
              </span>
            </div>
            {dedupedSessions.length === 0 ? (
              <p className="px-2 py-1.5 font-sans text-xs text-[#625F58]">
                No past investigations yet.
              </p>
            ) : (
              <div className="space-y-1">
                {dedupedSessions.map((session) => {
                  const active = session.id === activeSessionId;
                  return (
                    <div
                      key={session.id}
                      className={cn(
                        'group flex items-start gap-1 rounded-[2px] border px-2 py-1.5 transition-colors duration-150',
                        active
                          ? 'border-[#171715] bg-[#FFFFFF] text-[#171715]'
                          : 'border-transparent text-[#57554E] hover:border-[#D6D3CB] hover:bg-[#F6F5F1] hover:text-[#171715]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            onCloseMobileDrawer?.();
                          }
                        }}
                        className="min-w-0 flex-1 rounded-[2px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                      >
                        <div className="truncate font-sans text-xs font-medium text-[#171715]">
                          {session.title}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-[#625F58] tabular-nums">
                          <span>{session.severity.toUpperCase()}</span>
                          <span
                            title={
                              session.verdict === 'no_failure_signature_found'
                                ? NO_FAILURE_SIGNATURE_MESSAGE
                                : undefined
                            }
                          >
                            {session.verdict === 'no_failure_signature_found'
                              ? NO_FAILURE_SIGNATURE_BADGE_LABEL
                              : session.verdict}
                          </span>
                        </div>
                      </button>
                      {onDeleteSession && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setPendingDelete({
                              kind: 'session',
                              id: session.id,
                              label: session.title,
                            });
                          }}
                          className="shrink-0 rounded-[2px] p-1 text-[#625F58] opacity-80 transition-opacity hover:bg-[#FEF2F2] hover:text-[#B91C1C] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                          title="Delete session"
                          aria-label={`Delete session ${session.title}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Workspaces */}
          <section aria-label="Workspaces">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57554E]">
                Workspaces
              </span>
              <button
                type="button"
                disabled={isLoadingWorkspaces}
                onClick={() => setIsCreatingWs((v) => !v)}
                className="rounded-[2px] p-0.5 text-[#57554E] transition-colors duration-150 hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40"
                title="New workspace"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {isLoadingWorkspaces && (
              <div
                role="status"
                aria-live="polite"
                className="mb-2 flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1.5 font-sans text-[11px] text-[#171715]"
              >
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#57554E]" />
                <span>Loading workspaces</span>
              </div>
            )}

            {isCreatingWs && !isLoadingWorkspaces && (
              <form
                onSubmit={handleCreateSubmit}
                className="mb-2 space-y-2 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2"
              >
                <input
                  type="text"
                  disabled={isLoadingWorkspaces}
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="payments-edge-prod"
                  className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-1 font-mono text-xs text-[#171715] placeholder:text-[#625F58] focus-visible:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-50"
                  autoFocus
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    disabled={isLoadingWorkspaces}
                    value={newWsEnv}
                    onChange={(e) => setNewWsEnv(e.target.value as EnvironmentTier)}
                    className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2 py-1 font-mono text-[11px] text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-50"
                  >
                    <option value="production">production</option>
                    <option value="staging">staging</option>
                    <option value="development">development</option>
                  </select>
                  <button
                    type="submit"
                    disabled={isLoadingWorkspaces}
                    className="rounded-[2px] bg-[#171715] px-2.5 py-1 font-sans text-[11px] font-medium text-[#F6F5F1] hover:bg-[#2F2E2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Create
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-0.5">
              {workspaces.map((ws) => {
                const active = ws.id === activeWorkspaceId;
                return (
                  <div
                    key={ws.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-[2px] border px-2 py-1.5 transition-colors duration-150',
                      active
                        ? 'border-[#171715] bg-[#FFFFFF] text-[#171715]'
                        : 'border-transparent text-[#57554E] hover:border-[#D6D3CB] hover:bg-[#F6F5F1] hover:text-[#171715]'
                    )}
                  >
                    <button
                      type="button"
                      disabled={isLoadingWorkspaces}
                      onClick={() => {
                        onSelectWorkspace(ws.id);
                        if (typeof window !== 'undefined' && window.innerWidth < 768) {
                          onCloseMobileDrawer?.();
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-[2px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                      <span className="truncate font-mono text-[11.5px] font-medium">{ws.name}</span>
                    </button>
                    {onDeleteWorkspace && (
                      <button
                        type="button"
                        disabled={isLoadingWorkspaces}
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({ kind: 'workspace', id: ws.id, label: ws.name });
                        }}
                        className="shrink-0 rounded-[2px] p-1 text-[#625F58] opacity-80 transition-opacity hover:bg-[#FEF2F2] hover:text-[#B91C1C] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40"
                        title="Delete workspace"
                        aria-label={`Delete workspace ${ws.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Files */}
          <section aria-label="Files">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#57554E]">
                Files
              </span>
              <span className="font-mono text-[11px] text-[#625F58] tabular-nums">
                {documents.length}
              </span>
            </div>

            <DataSafetyNotice isSignedIn={isSignedIn} compact className="mb-2" />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (isLoadingWorkspaces) return;
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (isLoadingWorkspaces) return;
                void handleFiles(e.dataTransfer.files);
              }}
              className={cn(
                'mb-2.5 rounded-[2px] border border-dashed p-2 text-center transition-colors duration-150',
                isLoadingWorkspaces
                  ? 'border-[#D6D3CB] bg-[#F6F5F1] opacity-50'
                  : isDragging
                    ? 'border-[#171715] bg-[#FFFFFF]'
                    : 'border-[#D6D3CB] bg-[#F6F5F1] hover:border-[#625F58] hover:bg-[#FFFFFF]'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                disabled={isLoadingWorkspaces}
                accept=".md,.txt,.json,.log"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={isLoadingWorkspaces}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-[2px] py-0.5 text-[#171715] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                <span className="font-sans text-[11.5px] font-medium">Upload logs / docs</span>
              </button>
              {uploadNotice && (
                <p className="mt-1 font-mono text-[10px] text-[#166534]">{uploadNotice}</p>
              )}
            </div>

            <div className="space-y-0.5">
              {documents.length === 0 ? (
                <p className="px-2 py-2 font-sans text-[11px] text-[#625F58]">
                  No files in workspace.
                </p>
              ) : (
                documents.map((doc) => {
                  const Icon = getFileIcon(doc.fileType);
                  const isSelected = doc.id === effectiveSelectedDocId;
                  return (
                    <div
                      key={doc.id}
                      className={cn(
                        'group flex items-start justify-between gap-1 rounded-[2px] border px-2 py-1.5 transition-colors duration-150',
                        isSelected
                          ? 'border-[#171715] bg-[#FFFFFF] text-[#171715]'
                          : 'border-transparent text-[#57554E] hover:border-[#D6D3CB] hover:bg-[#F6F5F1] hover:text-[#171715]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDocument(doc);
                          if (typeof window !== 'undefined' && window.innerWidth < 768) {
                            onCloseMobileDrawer?.();
                          }
                        }}
                        className="flex min-w-0 flex-1 items-start gap-2 rounded-[2px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                      >
                        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#57554E]" />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-[10.5px] font-medium leading-tight tracking-[-0.01em] break-all text-[#171715]">
                            {doc.fileName}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-[#625F58] tabular-nums">
                            <span>{doc.category}</span>
                            <span>·</span>
                            <span>{doc.lineCount}L</span>
                            <span>·</span>
                            <span>{formatBytes(doc.sizeBytes)}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveDocument(doc.id)}
                        className="shrink-0 rounded-[2px] p-1 text-[#625F58] opacity-80 transition-opacity hover:bg-[#FEF2F2] hover:text-[#B91C1C] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
                        title="Remove artifact"
                        aria-label={`Remove document ${doc.fileName}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
              {deleteError && !pendingDelete && (
                <div
                  role="alert"
                  className="mt-1.5 rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] px-2.5 py-2 text-[11px] text-[#B91C1C]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span>{deleteError}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteError(null)}
                      className="shrink-0 underline text-[#B91C1C] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              {documents.length > 0 && (
                <p className="px-2 pt-1 font-sans text-[11px] leading-snug text-[#57554E]">
                  Deleting a document does not remove past diagnoses; delete the session or workspace
                  to remove stored excerpts.
                </p>
              )}
            </div>
          </section>
        </div>

        {pendingDelete && (!isLoadingWorkspaces || isDeleting) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 px-4"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !isDeleting) {
              setPendingDelete(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-title"
            aria-describedby="confirm-delete-desc"
            className="w-full max-w-md rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 text-[#171715] shadow-lg space-y-4"
          >
            <div className="space-y-1.5">
              <h2
                id="confirm-delete-title"
                className="font-sans text-base font-semibold text-[#171715]"
              >
                {pendingDelete.kind === 'workspace'
                  ? 'Delete workspace?'
                  : 'Delete incident session?'}
              </h2>
              <p
                id="confirm-delete-desc"
                className="font-sans text-xs leading-relaxed text-[#57554E]"
              >
                {pendingDelete.kind === 'workspace'
                  ? `Deleting workspace "${pendingDelete.label}" permanently removes the workspace and cascades to its uploaded documents, saved incident sessions, and reasoning trace steps.`
                  : `Deleting session "${pendingDelete.label}" permanently removes its diagnosis text, cited excerpts, and reasoning trace steps.`}
              </p>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] px-3 py-2 font-sans text-xs text-[#B91C1C]"
              >
                {deleteError}
              </div>
            )}

             <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setPendingDelete(null);
                  setDeleteError(null);
                }}
                className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3.5 py-1.5 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-[2px] bg-[#B91C1C] px-3.5 py-1.5 font-sans text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] disabled:opacity-50"
              >
                {isDeleting
                  ? 'Deleting...'
                  : pendingDelete.kind === 'workspace'
                    ? 'Confirm delete workspace'
                    : 'Confirm delete session'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
    </div>
  );
}
