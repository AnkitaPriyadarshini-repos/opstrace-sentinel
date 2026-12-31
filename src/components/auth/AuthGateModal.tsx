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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171715]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AWS Amplify Authentication"
    >
      <div className="w-full max-w-md rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-5 text-[#171715] shadow-lg">
        <div className="flex items-center justify-between border-b border-[#D6D3CB] pb-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#166534]" />
              <h2 className="text-sm font-semibold text-[#171715]">
                {isGen3 ? 'AWS Amplify Gen 3 Account' : 'AWS Amplify Account'}
              </h2>
            </div>
            <p className="text-[11px] text-[#57554E]">
              {llmConfigured
                ? 'AWS mode: Amplify auth & storage; Model-assisted synthesis + deterministic citation gate'
                : 'AWS mode: Amplify auth & storage; deterministic local engine (Bedrock kill switch OFF)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-[2px] p-1 text-[#57554E] hover:bg-[#EFECE6] hover:text-[#171715]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!backendReady ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] p-3 text-xs leading-relaxed text-[#9A3412]">
              AWS Amplify auth and storage are not configured on this environment. Continue in
              Local Demo Mode (browser-only history; analysis runs on the deterministic engine).
            </div>
            <button
              type="button"
              onClick={() => {
                onSwitchToLocal();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 text-xs font-medium text-[#171715] hover:border-[#171715] hover:bg-[#EFECE6]"
            >
              <Cpu className="h-3.5 w-3.5 text-[#166534]" />
              <span>Use Local Demo Mode</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="flex gap-3 border-b border-[#D6D3CB] pb-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={tab === 'signin' ? 'font-semibold text-[#171715]' : 'text-[#57554E] hover:text-[#171715]'}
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
                className={tab === 'signup' ? 'font-semibold text-[#171715]' : 'text-[#57554E] hover:text-[#171715]'}
              >
                Create Account
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-3 py-2 text-[11px] text-[#57554E]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#166534]" />
              <span>
                Per-user PostgreSQL row-level security (JWT kept in memory; never in localStorage).
              </span>
            </div>

            {(awsBackendState === 'waking' || isBackendWakingError(error ? new Error(error) : null)) && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#9A3412]"
              >
                <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#9A3412]" />
                <span>Waking the database, a few seconds. Retry once the database is ready.</span>
              </div>
            )}

            {tab !== 'confirm' ? (
              <>
                <div>
                  <label htmlFor="auth-email-input" className="mb-1 block font-mono text-[11px] text-[#57554E]">
                    Email
                  </label>
                  <input
                    id="auth-email-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
                    placeholder="sre@company.com"
                  />
                </div>
                <div>
                  <label htmlFor="auth-password-input" className="mb-1 block font-mono text-[11px] text-[#57554E]">
                    Password {tab === 'signup' && '(min 8 characters)'}
                  </label>
                  <input
                    id="auth-password-input"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
                  />
                </div>
              </>
            ) : isGen3 ? (
              <div className="space-y-3 rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] p-3 text-xs text-[#171715]">
                <div className="flex items-start gap-2">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]" />
                  <div className="space-y-1">
                    <div className="font-medium">Verify your email before signing in</div>
                    <p className="text-[11px] leading-relaxed text-[#57554E]">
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
                    className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#171715] hover:border-[#171715] disabled:opacity-50"
                  >
                    Resend verification email
                  </button>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="auth-code-input" className="mb-1 block font-mono text-[11px] text-[#57554E]">
                  Verification Code (sent to {email})
                </label>
                <input
                  id="auth-code-input"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#171715] focus:border-[#171715] focus:outline-none"
                />
              </div>
            )}

            {notice && (
              <p className="rounded-[2px] border border-[#166534]/35 bg-[#F0FDF4] px-2.5 py-1.5 text-xs text-[#166534]">
                {notice}
              </p>
            )}

            {error && (
              <p className="rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] px-2.5 py-1.5 text-xs text-[#B91C1C]">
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
                className="text-xs text-[#57554E] hover:text-[#171715]"
              >
                Use Local Demo Mode
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-[2px] bg-[#171715] px-4 py-1.5 text-xs font-medium text-[#F6F5F1] hover:bg-[#2F2E2A] disabled:opacity-50"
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
