import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

/**
 * Username/password sign-in against Anypoint's /accounts/login.
 * Only works for accounts without MFA/SSO — those need a Connected App.
 */
export default function LoginForm() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="login-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api.passwordLogin(username.trim(), password);
          await queryClient.invalidateQueries({ queryKey: ['session'] });
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        type="text"
        autoComplete="username"
        placeholder="Anypoint username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        aria-label="Anypoint username"
      />
      <input
        type="password"
        autoComplete="current-password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-label="Password"
      />
      <button type="submit" className="neon-button as-button" disabled={busy || !username || !password}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      {error && <p className="error-text small">{error}</p>}
      <p className="muted small">
        Accounts with MFA or SSO can’t use password sign-in — use a Connected App instead.
      </p>
    </form>
  );
}
