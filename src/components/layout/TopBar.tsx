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

  return (
    <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#09090B] px-4 overflow-hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-xs">
          <span className="hidden sm:inline font-mono text-[11px] text-zinc-500">workspace /</span>
          <span className="truncate font-mono text-xs font-medium text-[#FAFAFA]">
            {workspace?.name ?? 'loading'}
          </span>
        </div>

        {workspace && (
          <Badge variant={workspace.environment === 'production' ? 'red' : 'default'}>
            {workspace.environment}
          </Badge>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <Badge
          variant={isLiveFeed ? 'emerald' : 'amber'}
          className="hidden sm:inline-flex"
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              isLiveFeed ? 'bg-emerald-400' : 'bg-amber-400'
            )}
          />
          <span>{ingestionMode}</span>
        </Badge>

        <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-zinc-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span className="font-sans">
            Audit Engine:{' '}
            <span className="text-zinc-200">
              {health?.llmConfigured ? health.llmProvider : 'Ready'}
            </span>
          </span>
        </div>

        <div
          className="flex items-center rounded-[5px] border border-zinc-800 bg-[#0F0F12] p-0.5"
          title={
            amplifyReady
              ? 'Switch between Local Mode and AWS Amplify'
              : 'AWS Amplify outputs not detected — Local Mode active'
          }
        >
          <button
            type="button"
            onClick={() => onToggleMode('local')}
            className={cn(
              'flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
              mode === 'local'
                ? 'bg-[#18181B] text-[#FAFAFA]'
                : 'text-zinc-500 hover:text-zinc-300'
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
                ? 'bg-[#18181B] text-emerald-400'
                : 'text-zinc-500 hover:text-zinc-300'
            )}
          >
            <Cloud className="h-3 w-3" />
            <span>AWS</span>
          </button>
        </div>

        {user ? (
          <div className="flex items-center gap-1.5 rounded-[5px] border border-zinc-800 bg-[#0F0F12] px-2.5 py-1">
            <span className="max-w-[120px] xl:max-w-[150px] truncate font-mono text-[11px] text-zinc-300">
              {user.email}
            </span>
            {mode === 'aws' && (
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="text-zinc-500 transition-colors hover:text-zinc-200"
              >
                <LogOut className="h-3 w-3" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex items-center gap-1.5 rounded-[5px] border border-zinc-800 bg-[#0F0F12] px-2.5 py-1 font-sans text-[11px] font-medium text-zinc-200 transition-colors duration-150 hover:border-zinc-700 hover:bg-[#18181B]"
          >
            <Lock className="h-3 w-3 text-zinc-400" />
            <span>Cognito Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
