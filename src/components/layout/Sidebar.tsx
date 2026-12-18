'use client';

import { useRef, useState } from 'react';
import {
  Activity,
  FileCode2,
  FileJson,
  FileText,
  FolderGit2,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { DEMO_SCENARIOS, DemoScenarioId } from '@/data/demoIncident';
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
  selectedScenarioId: DemoScenarioId;
  documents: KnowledgeDocument[];
  sessions: IncidentSession[];
  activeSessionId: string | null;
  isAnalyzing: boolean;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string, env: EnvironmentTier) => Promise<void>;
  onSelectScenario: (scenarioId: DemoScenarioId) => void;
  onRunDemoIncident: (scenarioId?: DemoScenarioId) => void;
  onUploadFiles: (files: FileList) => Promise<void>;
  onDeleteDocument: (documentId: string) => Promise<void>;
  onSelectDocument: (doc: KnowledgeDocument) => void;
  onSelectSession: (sessionId: string) => void;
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
  selectedScenarioId,
  documents,
  sessions,
  activeSessionId,
  isAnalyzing,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectScenario,
  onRunDemoIncident,
  onUploadFiles,
  onDeleteDocument,
  onSelectDocument,
  onSelectSession,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isCreatingWs, setIsCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsEnv, setNewWsEnv] = useState<EnvironmentTier>('production');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const activeScenario = DEMO_SCENARIOS[selectedScenarioId];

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

  return (
    <aside className="flex h-full w-64 xl:w-72 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
      {/* Brand */}
      <div className="flex h-12 items-center justify-between border-b border-zinc-800 px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-zinc-700 bg-zinc-900">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">OpsTrace</span>
          <span className="rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 font-mono text-[10px] text-zinc-400">
            v1.1
          </span>
        </div>
      </div>

      {/* Live Demo Scenarios & CTA */}
      <div className="border-b border-zinc-800 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Demo Scenarios
          </span>
          <span className="font-mono text-[10px] text-zinc-600">2 built-in</span>
        </div>

        <div className="space-y-1">
          {(Object.values(DEMO_SCENARIOS)).map((scenario) => {
            const isSelected = scenario.id === selectedScenarioId;
            return (
              <button
                key={scenario.id}
                type="button"
                disabled={isAnalyzing}
                onClick={() => onSelectScenario(scenario.id)}
                className={cn(
                  'w-full rounded-md border px-2.5 py-1.5 text-left transition-colors disabled:opacity-60',
                  isSelected
                    ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
                    : 'border-zinc-800/70 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] font-medium">{scenario.label}</span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[9px]',
                      scenario.id === 'checkout-502' ? 'text-emerald-400' : 'text-amber-400'
                    )}
                  >
                    {scenario.id === 'checkout-502' ? 'SEV-1' : 'REFUTED'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onRunDemoIncident(selectedScenarioId)}
          disabled={isAnalyzing}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>{isAnalyzing ? 'Tracing Incident...' : 'Run Live Demo Incident'}</span>
        </button>
        <p className="text-[11px] leading-snug text-zinc-500">{activeScenario.description}</p>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {/* Workspaces */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Workspaces
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingWs((v) => !v)}
              className="rounded p-0.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
              title="New workspace"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isCreatingWs && (
            <form
              onSubmit={handleCreateSubmit}
              className="mb-2 space-y-2 rounded-md border border-zinc-800 bg-zinc-900/60 p-2"
            >
              <input
                type="text"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="e.g. payments-edge-prod"
                className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
                autoFocus
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newWsEnv}
                  onChange={(e) => setNewWsEnv(e.target.value as EnvironmentTier)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 focus:outline-none"
                >
                  <option value="production">production</option>
                  <option value="staging">staging</option>
                  <option value="development">development</option>
                </select>
                <button
                  type="submit"
                  className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          <div className="space-y-1">
            {workspaces.map((ws) => {
              const active = ws.id === activeWorkspaceId;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors',
                    active
                      ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
                      : 'border-transparent text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200'
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    <span className="truncate font-medium">{ws.name}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">{ws.environment}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Upload Knowledge / Logs */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Knowledge &amp; Logs
            </span>
            <span className="font-mono text-[10px] text-zinc-600">{documents.length}</span>
          </div>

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
              'mb-2 rounded-md border border-dashed p-2.5 text-center transition-colors',
              isDragging
                ? 'border-emerald-500/60 bg-emerald-500/5'
                : 'border-zinc-800 bg-zinc-900/30 hover:border-zinc-700'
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
              className="flex w-full flex-col items-center gap-1 text-zinc-400 hover:text-zinc-200"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="text-[11px] font-medium">Upload Knowledge / Logs</span>
              <span className="font-mono text-[10px] text-zinc-600">.md, .txt, .json, .log</span>
            </button>
            {uploadNotice && (
              <p className="mt-1 font-mono text-[10px] text-emerald-400">{uploadNotice}</p>
            )}
          </div>

          <div className="space-y-1">
            {documents.length === 0 ? (
              <p className="px-2 py-2 text-[11px] text-zinc-600">
                No documents uploaded yet. Upload logs/runbooks or run a live demo.
              </p>
            ) : (
              documents.map((doc) => {
                const Icon = getFileIcon(doc.fileType);
                return (
                  <div
                    key={doc.id}
                    className="group flex items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 hover:border-zinc-800 hover:bg-zinc-900/50"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc)}
                      className="flex min-w-0 flex-1 items-start gap-2 text-left"
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-zinc-200">
                          {doc.fileName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-zinc-500">
                          <Badge variant="default" className="px-1 py-0 text-[9px]">
                            {doc.category}
                          </Badge>
                          <span>{doc.lineCount}L</span>
                          <span>{formatBytes(doc.sizeBytes)}</span>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteDocument(doc.id)}
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
                      title="Remove document"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Recent Sessions */}
        {sessions.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Incident History
              </span>
              <span className="font-mono text-[10px] text-zinc-600">{sessions.length}</span>
            </div>
            <div className="space-y-1">
              {sessions.slice(0, 6).map((session) => {
                const active = session.id === activeSessionId;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    className={cn(
                      'w-full rounded-md border px-2.5 py-1.5 text-left transition-colors',
                      active
                        ? 'border-zinc-700 bg-zinc-900 text-zinc-100'
                        : 'border-transparent text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200'
                    )}
                  >
                    <div className="truncate text-xs font-medium">{session.title}</div>
                    <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-zinc-500">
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
