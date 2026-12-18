'use client';

import { useState } from 'react';
import { Cloud, Cpu, X } from 'lucide-react';
import { OpsTraceBackendService } from '@/lib/backend/interface';
import { AuthUser } from '@/types/opstrace';

interface AuthGateModalProps {
  isOpen: boolean;
  amplifyConfigured: boolean;
  awsService: OpsTraceBackendService;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onSwitchToLocal: () => void;
}

export function AuthGateModal({
  isOpen,
  amplifyConfigured,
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
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
        } else if (res.user) {
          onAuthenticated(res.user);
          onClose();
        }
      } else {
        await awsService.confirmSignUp(email, code);
        const user = await awsService.signIn(email, password);
        onAuthenticated(user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-950 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Amazon Cognito Authentication
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!amplifyConfigured ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
              <code>amplify_outputs.json</code> is not present in this workspace yet. Run{' '}
              <code>npx ampx sandbox</code> to provision Cognito, AppSync Data, and S3 Storage, or
              continue immediately in Local Demo Mode.
            </div>
            <button
              type="button"
              onClick={() => {
                onSwitchToLocal();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800"
            >
              <Cpu className="h-3.5 w-3.5 text-emerald-400" />
              <span>Use Local Demo Mode</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="flex gap-2 border-b border-zinc-800 pb-2 text-xs">
              <button
                type="button"
                onClick={() => setTab('signin')}
                className={tab === 'signin' ? 'font-semibold text-zinc-100' : 'text-zinc-500'}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab('signup')}
                className={tab === 'signup' ? 'font-semibold text-zinc-100' : 'text-zinc-500'}
              >
                Create Account
              </button>
            </div>

            {tab !== 'confirm' ? (
              <>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-zinc-400">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    placeholder="sre@company.com"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="mb-1 block font-mono text-[11px] text-zinc-400">
                  Verification Code (sent to {email})
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </div>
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
                Switch to Local Mode
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-4 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {loading
                  ? 'Authenticating...'
                  : tab === 'signin'
                    ? 'Sign In'
                    : tab === 'signup'
                      ? 'Sign Up'
                      : 'Verify & Sign In'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
