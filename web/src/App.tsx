import { useEffect, useMemo, useState } from 'react';
import { useApps, useEnvironments, useSession } from './api/hooks';
import { resolveTheme, useUIStore } from './store';
import CityCanvas from './components/CityCanvas';
import InfoPanel from './components/InfoPanel';
import Minimap from './components/Minimap';
import ThemeToggle from './components/ThemeToggle';
import LoginForm from './components/LoginForm';
import { api } from './api/client';
import type { CityRenderer } from './city/CityRenderer';

export default function App() {
  const session = useSession();
  const authenticated = session.data?.authenticated ?? false;
  const envs = useEnvironments(authenticated);

  const themeSetting = useUIStore((s) => s.themeSetting);
  const setThemeSetting = useUIStore((s) => s.setThemeSetting);
  const storedEnvId = useUIStore((s) => s.envId);
  const setEnv = useUIStore((s) => s.setEnv);
  const selectedAppId = useUIStore((s) => s.selectedAppId);
  const select = useUIStore((s) => s.select);

  // Auto theme follows local time — re-evaluate every minute
  const [clockTick, setClockTick] = useState(0);
  useEffect(() => {
    if (themeSetting !== 'auto') return;
    const id = setInterval(() => setClockTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, [themeSetting]);
  const mode = useMemo(() => resolveTheme(themeSetting), [themeSetting, clockTick]);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);

  const activeEnvId = storedEnvId ?? envs.data?.[0]?.id ?? null;
  const apps = useApps(activeEnvId);
  const activeEnv = envs.data?.find((e) => e.id === activeEnvId) ?? null;
  const [renderer, setRenderer] = useState<CityRenderer | null>(null);

  if (session.isLoading) {
    return (
      <main className="landing">
        <h1 className="wordmark">Integration City</h1>
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="landing">
        <h1 className="wordmark">Integration City</h1>
        <p>Your Anypoint environments, rendered as living pixel cities.</p>
        <LoginForm />
        {session.data?.oauthConfigured && (
          <>
            <p className="muted small">or</p>
            <a className="neon-button" href="/api/auth/login">
              Connect via Connected App
            </a>
          </>
        )}
        <p className="muted small">
          Or run the server with <code>MOCK_ANYPOINT=1</code> for a demo city.
        </p>
      </main>
    );
  }

  return (
    <div className="app-frame">
      <div className={`sky sky-day ${mode === 'day' ? 'visible' : ''}`} />
      <div className={`sky sky-night ${mode === 'night' ? 'visible' : ''}`} />

      <header className="topbar">
        <h1 className="wordmark">Integration City</h1>
        <nav className="env-tabs" aria-label="Environments">
          {(envs.data ?? []).map((env) => (
            <button
              key={env.id}
              className={`env-tab ${env.id === activeEnvId ? 'active' : ''} ${env.isProduction ? 'prod' : ''}`}
              onClick={() => setEnv(env.id)}
            >
              {env.name}
            </button>
          ))}
        </nav>
        <div className="topbar-right">
          {apps.data && (
            <span className="muted small">
              {apps.data.filter((a) => a.status === 'running').length}/{apps.data.length} running
            </span>
          )}
          <ThemeToggle setting={themeSetting} onChange={setThemeSetting} />
          {!session.data?.mock && (
            <button
              className="icon-button"
              title="Sign out"
              onClick={() => api.logout().then(() => window.location.reload())}
            >
              ⏻
            </button>
          )}
        </div>
      </header>

      <main className="stage">
        {activeEnvId && apps.data && (
          <CityCanvas
            envId={activeEnvId}
            apps={apps.data}
            mode={mode}
            onSelect={select}
            onReady={setRenderer}
          />
        )}
        {renderer && apps.data && apps.data.length > 0 && <Minimap renderer={renderer} />}
        {apps.isLoading && <div className="stage-overlay muted">Surveying {activeEnv?.name}…</div>}
        {apps.error && (
          <div className="stage-overlay error-text">Could not load applications: {String(apps.error)}</div>
        )}
        {apps.data && apps.data.length === 0 && (
          <div className="stage-overlay muted">No applications deployed in {activeEnv?.name} — empty lot.</div>
        )}
        {activeEnvId && selectedAppId && (
          <InfoPanel envId={activeEnvId} appId={selectedAppId} onClose={() => select(null)} />
        )}
      </main>
    </div>
  );
}
