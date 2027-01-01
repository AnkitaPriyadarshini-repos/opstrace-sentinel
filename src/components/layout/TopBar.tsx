'use client';

import Link from 'next/link';
import { BarChart3, Lock, LogOut, PanelLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AuthUser, ExecutionMode, RuntimeHealth, Workspace } from '@/types/opstrace';

interface TopBarProps {
  workspace: Workspace | null;
  mode: ExecutionMode;
  health: RuntimeHealth | null;
  awsBackendState?: 'ready' | 'waking' | 'unknown';
  user: AuthUser | null;
  isSidebarOpen: boolean;
  isHydrated?: boolean;
  hideSidebarToggle?: boolean;
  hideModeToggle?: boolean;
  onToggleSidebar: () => void;
  onToggleMode: (nextMode: ExecutionMode) => void;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export function TopBar({
  workspace,
  mode,
  health,
  awsBackendState = 'unknown',
  user,
  isSidebarOpen,
  isHydrated = true,
  hideSidebarToggle = false,
  hideModeToggle = false,
  onToggleSidebar,
  onToggleMode,
  onOpenAuthModal,
  onSignOut,
}: TopBarProps) {
  const amplifyReady = Boolean(health?.amplifyConfigured || health?.gen3Configured);
  const ingestionMode = health?.ingestionMode ?? 'SIMULATED';
  const isLiveFeed = ingestionMode === 'LIVE';
  const isLocalSession = !user || mode === 'local' || user.provider === 'local';
  const awsModeTitle = amplifyReady
    ? health?.llmConfigured && health?.llmProvider === 'bedrock'
      ? 'AWS mode: Amplify auth & storage; Model-assisted (Bedrock) + verified by deterministic gate'
      : health?.llmConfigured
        ? `AWS mode: Amplify auth & storage; ${health.llmProvider} + deterministic gate`
        : 'AWS mode: Amplify auth & storage; deterministic local engine (Bedrock kill switch OFF)'
    : 'AWS Amplify persistence not configured on this environment — Local Demo Mode active';

  return (
    <header className="flex h-11 w-full min-w-0 shrink-0 items-center justify-between gap-1 sm:gap-2 border-b border-[#D6D3CB] bg-[#EFECE6] px-2 sm:px-3">
      <div className="flex min-w-0 shrink-0 sm:flex-1 items-center gap-1 sm:gap-1.5 text-xs">
        {!hideSidebarToggle && (
          <button
            type="button"
            disabled={!isHydrated}
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Collapse workspace sidebar' : 'Expand workspace sidebar'}
            title={isSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            className="inline-flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-[2px] text-[#57554E] transition-colors hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        )}
        <span className="shrink-0 font-sans text-[13px] font-semibold tracking-[-0.01em] text-[#171715]">
          OpsTrace
        </span>
        <span className="hidden sm:inline shrink-0 text-[#625F58]">·</span>
        <span className="hidden sm:inline min-w-0 truncate font-mono text-[11.5px] text-[#57554E]">
          {workspace?.name ?? 'loading'}
        </span>
      </div>

      <div className="flex min-w-0 items-center gap-1 sm:gap-1.5 whitespace-nowrap">
        <Link
          href="/verify"
          aria-label="Verify an AI answer"
          title="Redact logs locally and verify an external AI JSON response"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
        >
          <span className="sm:hidden" aria-hidden="true">
            Verify AI
          </span>
          <span className="hidden sm:inline">Verify an AI answer</span>
        </Link>

        <Link
          href="/about"
          title="Architecture, verification proof, cost breakdown, and honest limits"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
        >
          <span>About</span>
        </Link>

        <Link
          href="/benchmark"
          aria-label="Benchmark"
          title="View 15-log evaluation & reliability scorecard"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
        >
          <BarChart3 className="h-3 w-3 text-[#166534]" />
          <span className="hidden sm:inline">Benchmark</span>
        </Link>

        {!hideModeToggle && (
          <div
            className="flex shrink-0 items-center rounded-[2px] bg-[#F6F5F1] border border-[#D6D3CB] p-0.5"
            title={awsModeTitle}
          >
            <button
              type="button"
              disabled={!isHydrated}
              onClick={() => onToggleMode('local')}
              className={cn(
                'whitespace-nowrap rounded-[1px] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60',
                mode === 'local'
                  ? 'bg-[#171715] text-[#F6F5F1]'
                  : 'text-[#57554E] hover:text-[#171715]'
              )}
            >
              Local
            </button>
            <button
              type="button"
              disabled={!isHydrated}
              onClick={() => onToggleMode('aws')}
              title={awsModeTitle}
              className={cn(
                'whitespace-nowrap rounded-[1px] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60',
                mode === 'aws'
                  ? 'bg-[#171715] text-[#F6F5F1]'
                  : 'text-[#57554E] hover:text-[#171715]'
              )}
            >
              AWS
              <span
                className={cn(
                  'hidden md:inline text-[10px]',
                  mode === 'aws' ? 'text-[#D6D3CB]' : 'text-[#57554E]'
                )}
              >
                {' '}
                · Auth/DB
              </span>
            </button>
          </div>
        )}

        {awsBackendState === 'waking' && (
          <span
            title="Waking the database, a few seconds"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-sans text-[11px] font-medium text-[#9A3412]"
          >
            <span className="h-1.5 w-1.5 bg-[#9A3412] animate-pulse" />
            <span>Waking the database, a few seconds</span>
          </span>
        )}

        {isLocalSession ? (
          <span
            title={`Ingestion mode: ${ingestionMode}`}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-medium text-[#57554E]"
          >
            <span
              className={cn(
                'h-1.5 w-1.5',
                isLiveFeed ? 'bg-[#166534]' : 'bg-[#625F58]'
              )}
            />
            <span>Demo</span>
          </span>
        ) : user ? (
          <div className="flex min-w-0 shrink items-center gap-1 sm:gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 sm:px-2 py-0.5">
            <span
              title={user.email}
              className="max-w-[68px] sm:max-w-[140px] truncate font-mono text-[11px] text-[#171715]"
            >
              {user.email}
            </span>
            <button
              type="button"
              disabled={!isHydrated}
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="shrink-0 text-[#57554E] transition-colors hover:text-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isHydrated}
            onClick={onOpenAuthModal}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-sans text-[11px] font-medium text-[#171715] transition-colors duration-150 hover:border-[#171715] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock className="h-3 w-3 text-[#57554E]" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
