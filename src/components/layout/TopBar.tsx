'use client';

import { Cloud, Cpu, Lock, LogOut, Terminal } from 'lucide-react';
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
  const modeLabel = mode === 'aws' ? 'AWS Amplify Gen 2' : 'Local Demo Engine';

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0B0D12] px-3 xl:px-4 overflow-hidden">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-400">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="hidden sm:inline font-sans text-zinc-500">Workspace</span>
          <span className="hidden sm:inline text-zinc-600">/</span>
          <span className="truncate font-mono text-xs font-medium text-zinc-100">
            {workspace?.name ?? 'Loading...'}
          </span>
        </div>

        {workspace && (
          <Badge variant={workspace.environment === 'production' ? 'red' : 'default'}>
            {workspace.environment}
          </Badge>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Badge
          variant={mode === 'aws' ? 'emerald' : 'sky'}
          className="hidden md:inline-flex items-center gap-1.5 font-sans"
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              mode === 'aws' ? 'bg-emerald-400' : 'bg-sky-400'
            )}
          />
          <span>{modeLabel}</span>
        </Badge>

        <div
          className="flex items-center rounded-md border border-white/[0.07] bg-[#11141C] p-0.5"
          title={
            amplifyReady
              ? 'Switch between Local Demo Engine and AWS Amplify Gen 2'
              : 'AWS Amplify outputs not detected — Local Demo Engine active (click AWS to configure Cognito)'
          }
        >
          <button
            type="button"
            onClick={() => onToggleMode('local')}
            className={cn(
              'flex items-center gap-1 rounded px-2 py-1 font-sans text-[11px] font-medium transition-colors',
              mode === 'local'
                ? 'bg-white/[0.08] text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            <Cpu className="h-3 w-3" />
            <span>Local</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleMode('aws')}
            className={cn(
              'flex items-center gap-1 rounded px-2 py-1 font-sans text-[11px] font-medium transition-colors',
              mode === 'aws'
                ? 'bg-white/[0.08] text-emerald-400'
                : 'text-zinc-400 hover:text-zinc-200'
            )}
          >
            <Cloud className="h-3 w-3" />
            <span>AWS</span>
          </button>
        </div>

        {health?.llmConfigured && (
          <Badge variant="emerald" className="hidden xl:inline-flex">
            LLM: {health.llmProvider}
          </Badge>
        )}

        {user ? (
          <div className="flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#11141C] px-2.5 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="max-w-[110px] xl:max-w-[140px] truncate font-mono text-[11px] text-zinc-300">
              {user.email}
            </span>
            {mode === 'aws' && (
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="text-zinc-500 hover:text-zinc-200"
              >
                <LogOut className="h-3 w-3" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex items-center gap-1.5 rounded-md border border-white/[0.09] bg-[#11141C] px-2.5 py-1 font-sans text-xs font-medium text-zinc-200 transition-colors hover:border-white/[0.16] hover:bg-[#151924]"
          >
            <Lock className="h-3 w-3" />
            <span>Cognito Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
