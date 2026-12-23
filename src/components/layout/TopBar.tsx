'use client';

import { Cloud, Cpu, Lock, LogOut } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { AuthUser, ExecutionMode, RuntimeHealth, Workspace } from '@/types/opstrace';

interface TopBarProps {
  workspace: Workspace | null;
  mode: ExecutionMode;
  health: RuntimeHealth | null;
  user: AuthUser | null;
  onToggleMode: (nextMode: ExecutionMode) => void;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export function TopBar({
  workspace,
  mode,
  health,
  user,
  onToggleMode,
  onOpenAuthModal,
  onSignOut,
}: TopBarProps) {
  const amplifyReady = Boolean(health?.amplifyConfigured);
  const ingestionMode = health?.ingestionMode ?? 'SIMULATED';
  const isLiveFeed = ingestionMode === 'LIVE';
  const isLocalSession = !user || mode === 'local' || user.provider === 'local';

  return (
    <header className="flex h-10 w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-slate-400/[0.14] bg-[#0f131a] px-3 lg:px-4 overflow-hidden">
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="hidden sm:inline font-mono text-[11px] text-slate-400">workspace /</span>
        <span className="truncate font-mono text-xs font-semibold text-[#f8fafc]">
          {workspace?.name ?? 'loading'}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <Badge variant={isLiveFeed ? 'emerald' : 'amber'}>{ingestionMode}</Badge>

        <div
          className="flex items-center rounded-[5px] border border-slate-400/[0.14] bg-[#090b0f] p-0.5"
          title={
            amplifyReady
              ? 'Switch between Local Mode and AWS Amplify'
              : 'AWS Amplify outputs not configured — Local Mode active'
          }
        >
          <button
            type="button"
            onClick={() => onToggleMode('local')}
            className={cn(
              'flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
              mode === 'local'
                ? 'bg-[#151b26] text-[#f8fafc]'
                : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <Cpu className="h-3 w-3" />
            <span>Local Mode</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleMode('aws')}
            className={cn(
              'flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
              mode === 'aws'
                ? 'bg-[#151b26] text-emerald-400'
                : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <Cloud className="h-3 w-3" />
            <span>AWS</span>
          </button>
        </div>

        {isLocalSession ? (
          <span className="hidden sm:inline-flex items-center rounded-[4px] border border-slate-400/[0.14] bg-[#090b0f] px-2 py-0.5 font-sans text-[11px] font-medium text-slate-300">
            Demo Session
          </span>
        ) : user ? (
          <div className="flex items-center gap-1.5 rounded-[4px] border border-slate-400/[0.14] bg-[#090b0f] px-2.5 py-0.5">
            <span className="max-w-[120px] xl:max-w-[150px] truncate font-mono text-[11px] text-slate-200">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="text-slate-400 transition-colors hover:text-slate-100"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex items-center gap-1.5 rounded-[4px] border border-slate-400/[0.18] bg-[#151b26] px-2.5 py-0.5 font-sans text-[11px] font-medium text-[#f8fafc] transition-colors duration-150 hover:border-sky-400/50"
          >
            <Lock className="h-3 w-3 text-sky-400" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
