'use client';

import { Lock, LogOut, PanelRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AuthUser, ExecutionMode, RuntimeHealth, Workspace } from '@/types/opstrace';

interface TopBarProps {
  workspace: Workspace | null;
  mode: ExecutionMode;
  health: RuntimeHealth | null;
  user: AuthUser | null;
  isTraceOpen: boolean;
  traceCompletedCount: number;
  onToggleMode: (nextMode: ExecutionMode) => void;
  onToggleTrace: () => void;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export function TopBar({
  workspace,
  mode,
  health,
  user,
  isTraceOpen,
  traceCompletedCount,
  onToggleMode,
  onToggleTrace,
  onOpenAuthModal,
  onSignOut,
}: TopBarProps) {
  const amplifyReady = Boolean(health?.amplifyConfigured);
  const ingestionMode = health?.ingestionMode ?? 'SIMULATED';
  const isLiveFeed = ingestionMode === 'LIVE';
  const isLocalSession = !user || mode === 'local' || user.provider === 'local';

  return (
    <header className="flex h-11 w-full min-w-0 shrink-0 items-center justify-between gap-3 border-b border-[#26262a] bg-[#141416] px-4 overflow-hidden">
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className="shrink-0 font-sans text-[13px] font-semibold tracking-[-0.01em] text-[#f4f4f5]">
          OpsTrace
        </span>
        <span className="text-[#71717a]">·</span>
        <span className="truncate font-mono text-xs text-[#a1a1aa]">
          {workspace?.name ?? 'loading'}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em]',
            isLiveFeed ? 'text-emerald-400' : 'text-[#a1a1aa]'
          )}
        >
          {isLiveFeed && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
          <span>{ingestionMode}</span>
        </span>

        <div
          className="flex shrink-0 items-center rounded-[5px] border border-[#26262a] bg-[#0c0c0d] p-0.5"
          title={
            amplifyReady
              ? 'Switch between Local and AWS Amplify mode'
              : 'AWS Amplify outputs not configured — Local mode active'
          }
        >
          <button
            type="button"
            onClick={() => onToggleMode('local')}
            className={cn(
              'whitespace-nowrap rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
              mode === 'local'
                ? 'bg-[#1c1c20] text-[#f4f4f5]'
                : 'text-[#71717a] hover:text-[#a1a1aa]'
            )}
          >
            Local
          </button>
          <button
            type="button"
            onClick={() => onToggleMode('aws')}
            className={cn(
              'whitespace-nowrap rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
              mode === 'aws'
                ? 'bg-[#1c1c20] text-[#f4f4f5]'
                : 'text-[#71717a] hover:text-[#a1a1aa]'
            )}
          >
            AWS
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleTrace}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[5px] border px-2 py-1 font-sans text-[11px] font-medium transition-colors duration-150',
            isTraceOpen
              ? 'border-[#3f3f46] bg-[#1c1c20] text-[#f4f4f5]'
              : 'border-[#26262a] bg-[#0c0c0d] text-[#a1a1aa] hover:border-[#3f3f46] hover:text-[#f4f4f5]'
          )}
          title="Toggle Reasoning Trace panel"
        >
          <PanelRight className="h-3.5 w-3.5" />
          <span>Trace{traceCompletedCount > 0 ? ` (${traceCompletedCount}/5)` : ''}</span>
        </button>

        {isLocalSession ? (
          <span className="inline-flex shrink-0 whitespace-nowrap rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2.5 py-1 font-sans text-[11px] font-medium text-[#a1a1aa]">
            Demo Session
          </span>
        ) : user ? (
          <div className="flex shrink-0 items-center gap-1.5 rounded-[4px] border border-[#26262a] bg-[#0c0c0d] px-2.5 py-1">
            <span className="max-w-[140px] truncate font-mono text-[11px] text-[#f4f4f5]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="text-[#71717a] transition-colors hover:text-[#f4f4f5]"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#26262a] bg-[#1c1c20] px-2.5 py-1 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:border-[#3f3f46]"
          >
            <Lock className="h-3 w-3 text-[#a1a1aa]" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
