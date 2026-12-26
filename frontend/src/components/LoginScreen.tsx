import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Moon, ShieldAlert, Sun } from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';
import { BrandMark } from './BrandMark';

export const LoginScreen: React.FC = () => {
  const { config, authStatus, authError, login, theme, setTheme } = useMatrix();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const isLoading = authStatus === 'authenticating';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await login(identifier, password);
    setPassword('');
  };

  return (
    <div className="ops-ambient-glow relative flex h-full w-full items-center justify-center overflow-y-auto px-4 py-8 safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        className="absolute right-4 top-4 rounded-full border border-border bg-surface-glass p-2.5 text-ink-muted backdrop-blur-md transition hover:text-ink"
        aria-label="Toggle color theme"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="animate-ops-fade-up w-full max-w-md rounded-3xl border border-border bg-surface-glass p-7 shadow-2xl backdrop-blur-xl sm:p-9">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark size={64} className="mb-4" />
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{config.appName}</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            End-to-end encrypted messaging, reserved exclusively for two.
          </p>
        </div>

        {!config.isConfigured && (
          <div className="mb-5 flex gap-3 rounded-2xl border border-warning/35 bg-warning/10 p-3.5 text-xs text-ink">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div className="space-y-1">
              <p className="font-medium text-warning">Homeserver configuration required</p>
              <p className="text-ink-muted">
                Set <code className="text-ink">VITE_MATRIX_HOMESERVER_URL</code> (HTTPS or localhost)
                and exactly two identities in{' '}
                <code className="text-ink">VITE_ALLOWED_USER_IDS</code>. See{' '}
                <code className="text-ink">DEPLOYMENT.md</code>.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
          <div>
            <label htmlFor="ops-username" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Username or Matrix ID
            </label>
            <input
              id="ops-username"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={config.serverName ? `@you:${config.serverName}` : '@you:chat.example.com'}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              disabled={isLoading}
              className="w-full rounded-xl border border-border bg-surface-elevated/80 px-4 py-3 text-sm text-ink placeholder:text-ink-subtle outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <div>
            <label htmlFor="ops-password" className="mb-1.5 block text-xs font-medium text-ink-muted">
              Password
            </label>
            <div className="relative">
              <input
                id="ops-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your unique password"
                autoComplete="current-password"
                required
                disabled={isLoading}
                className="w-full rounded-xl border border-border bg-surface-elevated/80 px-4 py-3 pr-11 text-sm text-ink placeholder:text-ink-subtle outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle transition hover:text-ink"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-danger/35 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
            >
              {authError}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading || !config.isConfigured}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-violet px-4 py-3 text-sm font-medium text-white shadow-lg shadow-accent/15 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {isLoading ? 'Unlocking encrypted session…' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 border-t border-border pt-5 text-[11px] text-ink-subtle">
          <Lock className="h-3 w-3 text-accent/80" />
          <span>Public sign-up is disabled. Accounts are created by the server admin.</span>
        </div>
      </div>
    </div>
  );
};
