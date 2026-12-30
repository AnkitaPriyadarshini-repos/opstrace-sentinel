'use client';

import { DataSafetyNotice } from '@/components/incident/DataSafetyNotice';

import { useRef, useState } from 'react';
import {
  FileCode2,
  FileJson,
  FileText,
  FolderGit2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { cn, formatBytes } from '@/lib/utils';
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
  onUploadFiles: (files: FileList) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  onSelectDocument: (doc: KnowledgeDocument) => void;
  onSelectSession: (sessionId: string) => void;
  isSignedIn?: boolean;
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
  onUploadFiles,
  onDeleteDocument,
  onSelectDocument,
  onSelectSession,
  isSignedIn = false,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isCreatingWs, setIsCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsEnv, setNewWsEnv] = useState<EnvironmentTier>('production');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newWsName.trim()) return;
    await onCreateWorkspace(newWsName.trim(), newWsEnv);
    setNewWsName('');
    setIsCreatingWs(false);
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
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
    <aside className="flex h-full w-52 lg:w-56 xl:w-60 shrink-0 flex-col border-r border-white/[0.06] bg-[#0d0d0f]">
      {/* Scrollable Workbench Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {/* Workspaces */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-sans text-[11px] font-medium uppercase tracking-[0.06em] text-[#71717a]">
              Workspaces
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingWs((v) => !v)}
              className="rounded-[4px] p-0.5 text-[#71717a] transition-colors duration-150 hover:bg-[#1c1c20] hover:text-[#f4f4f5]"
              title="New workspace"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isCreatingWs && (
            <form
              onSubmit={handleCreateSubmit}
              className="mb-2 space-y-2 rounded-md border border-white/[0.06] bg-[#111113] p-2"
            >
              <input
                type="text"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="payments-edge-prod"
                className="w-full rounded-[4px] border border-white/[0.06] bg-black px-2 py-1 font-mono text-xs text-[#f4f4f5] placeholder:text-[#71717a] focus:border-white/[0.2] focus:outline-none"
                autoFocus
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newWsEnv}
                  onChange={(e) => setNewWsEnv(e.target.value as EnvironmentTier)}
                  className="rounded-[4px] border border-white/[0.06] bg-black px-2 py-1 font-mono text-[11px] text-[#a1a1aa] focus:outline-none"
                >
                  <option value="production">production</option>
                  <option value="staging">staging</option>
                  <option value="development">development</option>
                </select>
                <button
                  type="submit"
                  className="rounded-[4px] bg-[#f4f4f5] px-2.5 py-1 font-sans text-[11px] font-medium text-black hover:bg-white"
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
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-md border px-2 py-1.5 text-left transition-colors duration-150',
                    active
                      ? 'border-white/[0.08] bg-[#111113] text-[#f4f4f5]'
                      : 'border-transparent text-[#a1a1aa] hover:bg-white/[0.04] hover:text-[#f4f4f5]'
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
                    <span className="truncate font-mono text-[11.5px] font-medium">{ws.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Artifacts & Upload */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-sans text-[11px] font-medium uppercase tracking-[0.06em] text-[#71717a]">
              Artifacts
            </span>
            <span className="font-mono text-[11px] text-[#71717a] tabular-nums">
              {documents.length}
            </span>
          </div>

          <DataSafetyNotice isSignedIn={isSignedIn} compact className="mb-2" />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={cn(
              'mb-2.5 rounded-md border border-dashed p-2 text-center transition-colors duration-150',
              isDragging
                ? 'border-white/[0.25] bg-[#111113]'
                : 'border-white/[0.08] bg-[#111113]/60 hover:border-white/[0.16] hover:bg-[#111113]'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.txt,.json,.log"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 py-0.5 text-[#a1a1aa] hover:text-[#f4f4f5]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0 text-[#71717a]" />
              <span className="font-sans text-[11.5px] font-medium">Upload logs / docs</span>
            </button>
            {uploadNotice && (
              <p className="mt-1 font-mono text-[10px] text-emerald-400">{uploadNotice}</p>
            )}
          </div>

          <div className="space-y-0.5">
            {documents.length === 0 ? (
              <p className="px-2 py-2 font-sans text-[11px] text-[#71717a]">
                No artifacts in workspace.
              </p>
            ) : (
              documents.map((doc) => {
                const Icon = getFileIcon(doc.fileType);
                const isSelected = doc.id === effectiveSelectedDocId;
                return (
                  <div
                    key={doc.id}
                    className={cn(
                      'group flex items-start justify-between gap-1 rounded-md border px-2 py-1.5 transition-colors duration-150',
                      isSelected
                        ? 'border-white/[0.08] bg-[#111113] text-[#f4f4f5]'
                        : 'border-transparent text-[#a1a1aa] hover:bg-white/[0.04] hover:text-[#f4f4f5]'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc)}
                      className="flex min-w-0 flex-1 items-start gap-2 text-left"
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#71717a]" />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[10.5px] font-medium leading-tight tracking-[-0.01em] break-all">
                          {doc.fileName}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-[#71717a] tabular-nums">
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
                      onClick={() => void onDeleteDocument(doc.id)}
                      className="hidden group-hover:flex shrink-0 rounded-[4px] p-1 text-[#71717a] hover:bg-[#26262a] hover:text-rose-400"
                      title="Remove artifact"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Session History */}
        {dedupedSessions.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-sans text-[11px] font-medium uppercase tracking-[0.06em] text-[#71717a]">
                History
              </span>
              <span className="font-mono text-[11px] text-[#71717a] tabular-nums">
                {dedupedSessions.length}
              </span>
            </div>
            <div className="space-y-1">
              {dedupedSessions.map((session) => {
                const active = session.id === activeSessionId;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    className={cn(
                      'w-full rounded-md border px-2 py-1.5 text-left transition-colors duration-150',
                      active
                        ? 'border-white/[0.08] bg-[#111113] text-[#f4f4f5]'
                        : 'border-transparent text-[#a1a1aa] hover:bg-white/[0.04] hover:text-[#f4f4f5]'
                    )}
                  >
                    <div className="truncate font-sans text-xs font-medium">{session.title}</div>
                    <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-[#71717a] tabular-nums">
                      <span>{session.severity.toUpperCase()}</span>
                      <span>{session.verdict}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
