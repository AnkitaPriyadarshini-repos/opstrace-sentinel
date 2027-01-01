'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Lock, LogOut, PanelLeft } from 'lucide-react';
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    function handleOutside(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [moreOpen]);

  const amplifyReady = Boolean(health?.amplifyConfigured || health?.gen3Configured);
  const ingestionMode = health?.ingestionMode ?? 'SIMULATED';
  const isLocalSession = !user || mode === 'local' || user.provider === 'local';
  const awsModeTitle = amplifyReady
    ? health?.llmConfigured && health?.llmProvider === 'bedrock'
      ? 'AWS mode: Amplify auth & storage; Model-assisted (Bedrock) + verified by deterministic gate'
      : health?.llmConfigured
        ? `AWS mode: Amplify auth & storage; ${health.llmProvider} + deterministic gate`
        : 'AWS mode: Amplify auth & storage; deterministic local engine (Bedrock kill switch OFF)'
    : 'AWS Amplify persistence not configured on this environment — Local Demo Mode active';

  const userInitial = (user?.email?.trim()?.[0] ?? 'U').toUpperCase();

  return (
    <header className="relative z-30 flex h-12 w-full min-w-0 shrink-0 items-center justify-between gap-1.5 sm:gap-2 border-b border-[#D6D3CB] bg-[#EFECE6]/90 px-2 sm:px-5">
      <div className="flex min-w-0 shrink-0 sm:flex-1 items-center gap-1 sm:gap-1.5 text-xs">
        {!hideSidebarToggle && (
          <button
            type="button"
            disabled={!isHydrated}
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Collapse workspace sidebar' : 'Expand workspace sidebar'}
            title={isSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#57554E] transition-colors duration-150 hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        )}
        <Link
          href="/"
          className="shrink-0 font-sans text-sm font-semibold tracking-[-0.01em] text-[#171715] rounded-md px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
        >
          OpsTrace
        </Link>
        {!hideSidebarToggle && workspace?.name && (
          <>
            <span className="hidden sm:inline shrink-0 text-[#625F58]">·</span>
            <span className="hidden sm:inline min-w-0 truncate font-mono text-[11.5px] text-[#57554E]">
              {workspace.name}
            </span>
          </>
        )}
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex min-w-0 items-center gap-1 sm:gap-2 whitespace-nowrap"
      >
        <Link
          href="/about"
          title="Architecture, verification proof, cost breakdown, and honest limits"
          className="inline-flex shrink-0 items-center rounded-md px-1.5 sm:px-2 py-1 font-sans text-xs font-medium text-[#57554E] transition-colors duration-150 hover:bg-[#FFFFFF] hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
        >
          About
        </Link>

        <div ref={moreRef} className="relative shrink-0">
          <button
            type="button"
            disabled={!isHydrated}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2 sm:px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>More</span>
            <ChevronDown
              className={cn(
                'h-3 w-3 text-[#57554E] transition-transform duration-150',
                moreOpen && 'rotate-180'
              )}
            />
          </button>

          {moreOpen && (
            <div
              role="menu"
              aria-label="More pages"
              className="absolute right-0 mt-1.5 w-52 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] py-1 shadow-sm"
            >
              <Link
                role="menuitem"
                href="/benchmark"
                onClick={() => setMoreOpen(false)}
                className="block px-3 py-2 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
              >
                Benchmark
              </Link>
              <Link
                role="menuitem"
                href="/verify"
                title="Redact logs locally and verify an external AI JSON response"
                onClick={() => setMoreOpen(false)}
                className="block px-3 py-2 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
              >
                Verify an AI answer
              </Link>
              <Link
                role="menuitem"
                href="/about#limits"
                onClick={() => setMoreOpen(false)}
                className="block px-3 py-2 font-sans text-xs font-medium text-[#171715] transition-colors duration-150 hover:bg-[#F6F5F1] focus-visible:bg-[#F6F5F1] focus-visible:outline-none"
              >
                Architecture &amp; limits
              </Link>
            </div>
          )}
        </div>

        {!hideModeToggle && (
          <>
            <div
              className="flex shrink-0 items-center rounded-md border border-[#D6D3CB] bg-[#F6F5F1] p-0.5"
              title={awsModeTitle}
            >
              <button
                type="button"
                disabled={!isHydrated}
                onClick={() => onToggleMode('local')}
                className={cn(
                  'whitespace-nowrap rounded px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60',
                  mode === 'local'
                    ? 'bg-[#1D4ED8] text-[#FFFFFF]'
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
                  'whitespace-nowrap rounded px-1.5 sm:px-2 py-0.5 font-sans text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60',
                  mode === 'aws'
                    ? 'bg-[#1D4ED8] text-[#FFFFFF]'
                    : 'text-[#57554E] hover:text-[#171715]'
                )}
              >
                AWS
                <span
                  className={cn(
                    'hidden md:inline text-[10px]',
                    mode === 'aws' ? 'text-[#DBEAFE]' : 'text-[#57554E]'
                  )}
                >
                  {' '}
                  · Auth/DB
                </span>
              </button>
            </div>

            {awsBackendState === 'waking' && (
              <span
                title="Waking the database, a few seconds"
                className="hidden sm:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#9A3412]/35 bg-[#FFFBEB] px-2 py-0.5 font-sans text-[11px] font-medium text-[#9A3412]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#9A3412] animate-pulse" />
                <span>Waking the database, a few seconds</span>
              </span>
            )}

            {isLocalSession ? (
              <span
                title={`Ingestion mode: ${ingestionMode}`}
                className="hidden sm:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-medium text-[#57554E]"
              >
                <span>Demo</span>
              </span>
            ) : user ? (
              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 sm:px-2 py-0.5">
                <span
                  data-testid="signed-in-indicator"
                  title={user.email}
                  aria-label={`Signed in as ${user.email}`}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#1D4ED8]/35 bg-[#EFF6FF] font-mono text-[10px] font-semibold text-[#1E40AF]"
                >
                  {userInitial}
                </span>
                <span
                  title={user.email}
                  aria-hidden="true"
                  className="hidden sm:inline max-w-[140px] truncate font-mono text-[11px] text-[#171715]"
                >
                  {user.email}
                </span>
                <button
                  type="button"
                  disabled={!isHydrated}
                  onClick={onSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="shrink-0 text-[#57554E] transition-colors duration-150 hover:text-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!isHydrated}
                onClick={onOpenAuthModal}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-sans text-[11px] font-medium text-[#171715] transition-colors duration-150 hover:border-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="h-3 w-3 text-[#57554E]" />
                <span>Sign In</span>
              </button>
            )}
          </>
        )}
      </nav>
    </header>
  );
}
