import React, { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { BrandMark } from '../brand/BrandMark';

export function AuthScreen() {
  const { phase, error, busy, setup, login, refreshStatus } = useAuth();
  const isSetup = phase === 'setup';
  const [setupSecret, setSetupSecret] = useState('');
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (isSetup && password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    if (isSetup) {
      await setup({
        setupSecret: setupSecret.trim(),
        username: username.trim() || undefined,
        password,
      });
    } else {
      await login({ username: username.trim() || undefined, password });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-midnight/12 bg-cloud-surface p-7 shadow-xl shadow-midnight/10 dark:border-[#F0EDF6]/12 dark:bg-[#1F1E37]">
        <div className="flex items-center gap-3">
          <BrandMark className="w-10 h-10" />
          <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
            Day of Hakku Mari
          </p>
        </div>
        <h1 className="font-serif-display text-3xl leading-tight mt-1.5">
          {isSetup ? 'Create your private sanctuary' : 'Welcome back'}
        </h1>
        <p className="text-sm text-ink-muted dark:text-[#C3BFD4] mt-2 leading-relaxed">
          {isSetup
            ? 'This is a single-owner workspace. Enter the backend setup secret once to create your owner account.'
            : 'Sign in to load your private MongoDB-backed workspace.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" data-testid="auth-form">
          {isSetup && (
            <div>
              <label htmlFor="auth-setup-secret" className="block text-xs font-medium mb-1.5">
                Setup secret
              </label>
              <input
                id="auth-setup-secret"
                type="password"
                autoComplete="off"
                required
                value={setupSecret}
                onChange={(e) => setSetupSecret(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm bg-white/70 border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15"
              />
              <p className="text-[11px] text-ink-muted dark:text-[#9893B0] mt-1">
                Stored in the backend environment as OWNER_SETUP_SECRET. Required only for first setup.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium mb-1.5">
              Username
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg px-3 py-2.5 text-sm bg-white/70 border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              required
              minLength={isSetup ? 12 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg px-3 py-2.5 text-sm bg-white/70 border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15"
            />
            {isSetup && (
              <p className="text-[11px] text-ink-muted dark:text-[#9893B0] mt-1">
                Use at least 12 characters.
              </p>
            )}
          </div>

          {isSetup && (
            <div>
              <label htmlFor="auth-password-confirm" className="block text-xs font-medium mb-1.5">
                Confirm password
              </label>
              <input
                id="auth-password-confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg px-3 py-2.5 text-sm bg-white/70 border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15"
              />
            </div>
          )}

          {(localError || error) && (
            <p
              role="alert"
              data-testid="auth-error"
              className="rounded-lg border border-rose-deep/40 bg-misty-rose/15 px-3 py-2 text-xs text-rose-deep dark:border-[#D8A9BD]/45 dark:text-[#D8A9BD]"
            >
              {localError ?? error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-midnight text-cloud-surface px-4 py-2.5 text-sm font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer dark:bg-[#9DBCD0] dark:text-[#141326]"
          >
            {busy ? 'Please wait…' : isSetup ? 'Create owner account' : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void refreshStatus()}
          disabled={busy}
          className="mt-4 w-full text-center text-xs text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
        >
          Recheck server connection
        </button>
      </div>
    </div>
  );
}

export function AuthLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6]">
      <div className="text-center space-y-2">
        <BrandMark className="w-12 h-12 mx-auto" />
        <p className="font-serif-display text-2xl">Day of Hakku Mari</p>
        <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">Checking your session…</p>
      </div>
    </div>
  );
}

export function AuthUnreachableScreen({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6] px-4">
      <div className="w-full max-w-md rounded-2xl border border-mist-rose-deep/45 bg-cloud-surface p-7 text-center space-y-4 dark:border-[#D8A9BD]/45 dark:bg-[#1F1E37]">
        <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]">
          Connection unavailable
        </p>
        <h1 className="font-serif-display text-2xl">Workspace server unreachable</h1>
        <p role="alert" className="text-sm text-ink-muted dark:text-[#C3BFD4] leading-relaxed">
          {error ?? 'Unable to reach the backend server. No local data is shown or uploaded as a fallback.'}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-midnight text-cloud-surface px-4 py-2.5 text-sm font-medium hover:opacity-90 cursor-pointer dark:bg-[#9DBCD0] dark:text-[#141326]"
        >
          Retry connection
        </button>
      </div>
    </div>
  );
}
