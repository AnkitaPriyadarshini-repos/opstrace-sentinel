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
    <header className="flex h-11 w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-black px-3 overflow-hidden">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-xs">
        {!hideSidebarToggle && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Collapse workspace sidebar' : 'Expand workspace sidebar'}
            title={isSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#a1a1aa] transition-colors hover:bg-white/[0.06] hover:text-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        )}
        <span className="shrink-0 font-sans text-[13px] font-medium tracking-[-0.01em] text-[#f4f4f5]">
          OpsTrace
        </span>
        <span className="hidden sm:inline shrink-0 text-[#52525b]">·</span>
        <span className="hidden sm:inline min-w-0 truncate font-sans text-xs text-[#a1a1aa]">
          {workspace?.name ?? 'loading'}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 whitespace-nowrap">
        <Link
          href="/verify"
          title="Redact logs locally and verify an external AI JSON response"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-white/[0.06] bg-[#111113] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span>Verify</span>
        </Link>

        <Link
          href="/about"
          title="Architecture, verification proof, cost breakdown, and honest limits"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-white/[0.06] bg-[#111113] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span>About</span>
        </Link>

        <Link
          href="/benchmark"
          title="View 15-log evaluation & reliability scorecard"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-white/[0.06] bg-[#111113] px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <BarChart3 className="h-3 w-3 text-emerald-400" />
          <span>Benchmark</span>
        </Link>

        {!hideModeToggle && (
          <div
            className="flex shrink-0 items-center rounded-md bg-[#111113] border border-white/[0.06] p-0.5"
            title={awsModeTitle}
          >
            <button
              type="button"
              onClick={() => onToggleMode('local')}
              className={cn(
                'whitespace-nowrap rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
                mode === 'local'
                  ? 'bg-white/[0.12] text-[#f4f4f5]'
                  : 'text-[#a1a1aa] hover:text-[#d4d4d8]'
              )}
            >
              Local
            </button>
            <button
              type="button"
              onClick={() => onToggleMode('aws')}
              title={awsModeTitle}
              className={cn(
                'whitespace-nowrap rounded-[4px] px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150',
                mode === 'aws'
                  ? 'bg-white/[0.12] text-[#f4f4f5]'
                  : 'text-[#a1a1aa] hover:text-[#d4d4d8]'
              )}
            >
              AWS<span className="hidden md:inline text-[10px] text-[#a1a1aa]"> · Auth/DB</span>
            </button>
          </div>
        )}

        {awsBackendState === 'waking' && (
          <span
            title="Waking the database, a few seconds"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-amber-500/30 bg-amber-500/[0.1] px-2 py-0.5 font-sans text-[11px] font-medium text-amber-300"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span>Waking the database, a few seconds</span>
          </span>
        )}

        {isLocalSession ? (
          <span
            title={`Ingestion mode: ${ingestionMode}`}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.06] bg-[#111113] px-2 py-0.5 font-sans text-[11px] font-medium text-[#a1a1aa]"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                isLiveFeed ? 'bg-emerald-400' : 'bg-[#71717a]'
              )}
            />
            <span>Demo</span>
          </span>
        ) : user ? (
          <div className="flex shrink-0 items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-0.5">
            <span className="max-w-[110px] sm:max-w-[140px] truncate font-sans text-[11px] text-[#f4f4f5]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="text-[#a1a1aa] transition-colors hover:text-[#f4f4f5]"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-white/[0.06] px-2 py-0.5 font-sans text-[11px] font-medium text-[#f4f4f5] transition-colors duration-150 hover:bg-white/[0.1]"
          >
            <Lock className="h-3 w-3 text-[#a1a1aa]" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
