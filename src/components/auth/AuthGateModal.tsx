'use client';

import { useState } from 'react';
import { Cloud, Cpu, Loader2, MailCheck, ShieldCheck, X } from 'lucide-react';
import { isBackendWakingError } from '@/lib/amplify/keepAlive';
import { OpsTraceBackendService } from '@/lib/backend/interface';
import { AuthUser } from '@/types/opstrace';

interface AuthGateModalProps {
  isOpen: boolean;
  amplifyConfigured: boolean;
  gen3Configured: boolean;
  llmConfigured: boolean;
  awsBackendState?: 'ready' | 'waking' | 'unknown';
  awsService: OpsTraceBackendService;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onSwitchToLocal: () => void;
}

export function AuthGateModal({
  isOpen,
  amplifyConfigured,
  gen3Configured,
  llmConfigured,
  awsBackendState = 'unknown',
  awsService,
  onClose,
  onAuthenticated,
  onSwitchToLocal,
}: AuthGateModalProps) {
  const [tab, setTab] = useState<'signin' | 'signup' | 'confirm'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const backendReady = amplifyConfigured || gen3Configured;
  const isGen3 = gen3Configured && !amplifyConfigured;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (tab === 'signin') {
        const user = await awsService.signIn(email, password);
        onAuthenticated(user);
        onClose();
      } else if (tab === 'signup') {
        const res = await awsService.signUp(email, password);
        if (res.needsConfirmation) {
          setTab('confirm');
          setNotice(
            isGen3
              ? `Verification link sent to ${email}. Confirm your email before signing in.`
              : `Verification code sent to ${email}.`
          );
        } else if (res.user) {
          onAuthenticated(res.user);
          onClose();
        }
      } else {
        if (isGen3) {
          const user = await awsService.signIn(email, password);
          onAuthenticated(user);
          onClose();
        } else {
          await awsService.confirmSignUp(email, code);
          const user = await awsService.signIn(email, password);
          onAuthenticated(user);
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!awsService.resendVerificationEmail || !email.trim()) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await awsService.resendVerificationEmail(email.trim());
      setNotice(`Verification link re-sent to ${email.trim()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AWS Amplify Authentication"
    >
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#111113] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                {isGen3 ? 'AWS Amplify Gen 3 Account' : 'AWS Amplify Account'}
              </h2>
            </div>
            <p className="text-[11px] text-zinc-400">
              {llmConfigured
                ? 'AWS mode: Amplify auth & storage; Model-assisted synthesis + deterministic citation gate'
                : 'AWS mode: Amplify auth & storage; deterministic local engine (Bedrock kill switch OFF)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!backendReady ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
              AWS Amplify auth and storage are not configured on this environment. Continue in
              Local Demo Mode (browser-only history; analysis runs on the deterministic engine).
            </div>
            <button
              type="button"
              onClick={() => {
                onSwitchToLocal();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
            >
              <Cpu className="h-3.5 w-3.5 text-emerald-400" />
              <span>Use Local Demo Mode</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="flex gap-3 border-b border-white/[0.08] pb-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={tab === 'signin' ? 'font-semibold text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={tab === 'signup' ? 'font-semibold text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}
              >
                Create Account
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/70 px-3 py-2 text-[11px] text-zinc-400">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                Per-user PostgreSQL row-level security (JWT kept in memory; never in localStorage).
              </span>
            </div>

            {(awsBackendState === 'waking' || isBackendWakingError(error ? new Error(error) : null)) && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[11px] text-amber-200">
                <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" />
                <span>
                  AWS backend is waking up from an idle pause (~15–60s). You can retry shortly or
                  continue in Guest / Local Mode immediately.
                </span>
              </div>
            )}

            {tab !== 'confirm' ? (
              <>
                <div>
                  <label htmlFor="auth-email-input" className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Email
                  </label>
                  <input
                    id="auth-email-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-black px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    placeholder="sre@company.com"
                  />
                </div>
                <div>
                  <label htmlFor="auth-password-input" className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Password {tab === 'signup' && '(min 8 characters)'}
                  </label>
                  <input
                    id="auth-password-input"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-black px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  />
                </div>
              </>
            ) : isGen3 ? (
              <div className="space-y-3 rounded-lg border border-sky-500/25 bg-sky-500/[0.06] p-3 text-xs text-sky-100">
                <div className="flex items-start gap-2">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                  <div className="space-y-1">
                    <div className="font-medium">Verify your email before signing in</div>
                    <p className="text-[11px] leading-relaxed text-sky-200/80">
                      Open the verification link sent to <code>{email}</code>, then sign in below
                      with the same password.
                    </p>
                  </div>
                </div>
                {awsService.resendVerificationEmail && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleResend()}
                    className="rounded border border-sky-400/30 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-black disabled:opacity-50"
                  >
                    Resend verification email
                  </button>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="auth-code-input" className="mb-1 block font-mono text-[11px] text-zinc-400">
                  Verification Code (sent to {email})
                </label>
                <input
                  id="auth-code-input"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-black px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </div>
            )}

            {notice && (
              <p className="rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs text-sky-200">
                {notice}
              </p>
            )}

            {error && (
              <p className="rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300">
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onSwitchToLocal();
                  onClose();
                }}
                className="text-xs text-zinc-400 hover:text-zinc-200"
              >
                Use Local Demo Mode
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-md bg-[#f4f4f5] px-4 py-1.5 text-xs font-medium text-black hover:bg-white disabled:opacity-50"
              >
                {loading
                  ? 'Working...'
                  : tab === 'signin'
                    ? 'Sign In'
                    : tab === 'signup'
                      ? 'Create Account'
                      : 'Sign In after Verification'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
