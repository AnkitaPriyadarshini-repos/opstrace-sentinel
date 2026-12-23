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
    <aside className="flex h-full w-56 xl:w-60 shrink-0 flex-col border-r border-slate-400/[0.14] bg-[#0f131a]">
      {/* Brand */}
      <div className="flex h-10 items-center justify-between border-b border-slate-400/[0.14] px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-[5px] border border-slate-400/[0.18] bg-[#090b0f]">
            <Activity className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <span className="font-sans text-sm font-semibold tracking-[-0.02em] text-[#f8fafc]">
            OpsTrace
          </span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">v1.1</span>
        </div>
      </div>

      {/* Scenario Presets */}
      <div className="border-b border-slate-400/[0.14] p-3 space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
            Scenarios
          </span>
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">02</span>
        </div>

        <div className="space-y-1">
          {Object.values(DEMO_SCENARIOS).map((scenario) => {
            const isSelected = scenario.id === selectedScenarioId;
            return (
              <button
                key={scenario.id}
                type="button"
                disabled={isAnalyzing}
                onClick={() => onSelectScenario(scenario.id)}
                className={cn(
                  'w-full rounded-[5px] border px-2.5 py-1.5 text-left transition-colors duration-150 disabled:opacity-60',
                  isSelected
                    ? scenario.id === 'checkout-502'
                      ? 'border-slate-400/[0.2] border-l-2 border-l-rose-500 bg-[#151b26] text-[#f8fafc]'
                      : 'border-slate-400/[0.2] border-l-2 border-l-amber-500 bg-[#151b26] text-[#f8fafc]'
                    : 'border-transparent bg-transparent text-slate-400 hover:border-slate-400/[0.14] hover:bg-[#151b26]/70 hover:text-slate-200'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-sans text-[12px] font-medium">
                    {scenario.label}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[9px] font-semibold uppercase tracking-[0.06em]',
                      scenario.id === 'checkout-502' ? 'text-rose-400' : 'text-amber-400'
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
          className="flex w-full items-center justify-center gap-1.5 rounded-[5px] border border-sky-400/45 bg-sky-400/15 px-3 py-1.5 font-sans text-[11px] font-semibold text-sky-200 transition-colors duration-150 hover:border-sky-400/70 hover:bg-sky-400/25 hover:text-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3 w-3 fill-sky-300/30 text-sky-300" />
          <span>{isAnalyzing ? 'Tracing...' : 'Run Selected'}</span>
        </button>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {/* Workspaces */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Workspaces
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingWs((v) => !v)}
              className="rounded-[4px] p-0.5 text-slate-400 transition-colors duration-150 hover:bg-[#151b26] hover:text-slate-100"
              title="New workspace"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {isCreatingWs && (
            <form
              onSubmit={handleCreateSubmit}
              className="mb-2 space-y-2 rounded-md border border-slate-400/[0.14] bg-[#090b0f] p-2"
            >
              <input
                type="text"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="payments-edge-prod"
                className="w-full rounded-[4px] border border-slate-400/[0.16] bg-[#0f131a] px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
                autoFocus
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newWsEnv}
                  onChange={(e) => setNewWsEnv(e.target.value as EnvironmentTier)}
                  className="rounded-[4px] border border-slate-400/[0.16] bg-[#0f131a] px-2 py-1 font-mono text-[11px] text-slate-300 focus:outline-none"
                >
                  <option value="production">production</option>
                  <option value="staging">staging</option>
                  <option value="development">development</option>
                </select>
                <button
                  type="submit"
                  className="rounded-[4px] border border-sky-400/40 bg-sky-400/15 px-2.5 py-1 font-sans text-[11px] font-medium text-sky-200 hover:bg-sky-400/25"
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
                    'flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left transition-colors duration-150',
                    active
                      ? 'border-slate-400/[0.2] bg-[#151b26] text-[#f8fafc]'
                      : 'border-transparent text-slate-400 hover:border-slate-400/[0.14] hover:bg-[#151b26]/70 hover:text-slate-200'
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-[11px] font-medium">{ws.name}</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{ws.environment}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Upload Knowledge / Logs */}
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Knowledge &amp; Logs
            </span>
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              {documents.length}
            </span>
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
              'mb-2 rounded-md border border-dashed p-2.5 text-center transition-colors duration-150',
              isDragging
                ? 'border-emerald-500/50 bg-emerald-500/[0.06]'
                : 'border-slate-400/[0.18] bg-[#090b0f]/70 hover:border-slate-400/[0.3] hover:bg-[#151b26]/70'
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
              className="flex w-full flex-col items-center gap-1 text-slate-300 hover:text-[#f8fafc]"
            >
              <Upload className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-sans text-[11px] font-medium">Upload artifacts</span>
              <span className="font-mono text-[10px] text-slate-500">.md .txt .json .log</span>
            </button>
            {uploadNotice && (
              <p className="mt-1 font-mono text-[10px] text-emerald-400">{uploadNotice}</p>
            )}
          </div>

          <div className="space-y-1">
            {documents.length === 0 ? (
              <p className="px-2 py-2 font-sans text-[11px] text-slate-500">
                No documents uploaded yet.
              </p>
            ) : (
              documents.map((doc) => {
                const Icon = getFileIcon(doc.fileType);
                return (
                  <div
                    key={doc.id}
                    className="group flex items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 transition-colors duration-150 hover:border-slate-400/[0.14] hover:bg-[#151b26]/70"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc)}
                      className="flex min-w-0 flex-1 items-start gap-2 text-left"
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[11px] font-medium text-slate-200">
                          {doc.fileName}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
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
                      className="opacity-0 group-hover:opacity-100 rounded-[4px] p-1 text-slate-400 transition-opacity hover:bg-[#151b26] hover:text-rose-400"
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
              <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                History
              </span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {sessions.length}
              </span>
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
                      'w-full rounded-md border px-2.5 py-1.5 text-left transition-colors duration-150',
                      active
                        ? 'border-slate-400/[0.2] bg-[#151b26] text-[#f8fafc]'
                        : 'border-transparent text-slate-400 hover:border-slate-400/[0.14] hover:bg-[#151b26]/70 hover:text-slate-200'
                    )}
                  >
                    <div className="truncate font-sans text-xs font-medium">{session.title}</div>
                    <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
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
