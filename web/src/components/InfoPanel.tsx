import { useEffect, useState } from 'react';
import type { NormalizedStatus } from '@integration-city/shared';
import { useAppDetail, useLogs } from '../api/hooks';

const STATUS_LABEL: Record<NormalizedStatus, string> = {
  running: 'Running',
  starting: 'Starting',
  stopped: 'Stopped',
  failed: 'Failed',
  partial: 'Partially started',
  undeployed: 'Undeployed',
  unknown: 'Unknown',
};

interface Props {
  envId: string;
  appId: string;
  onClose: () => void;
}

export default function InfoPanel({ envId, appId, onClose }: Props) {
  const detail = useAppDetail(envId, appId);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const logs = useLogs(envId, appId, search, submitted);

  // Reset the log search when switching buildings
  useEffect(() => {
    setSearchInput('');
    setSearch('');
    setSubmitted(false);
  }, [appId]);

  const app = detail.data;

  return (
    <aside className="info-panel">
      <header className="info-panel-header">
        <div>
          <h2>{app?.name ?? '…'}</h2>
          {app && (
            <span className={`status-chip status-${app.status}`}>{STATUS_LABEL[app.status]}</span>
          )}
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close panel">
          ✕
        </button>
      </header>

      {detail.isLoading && <p className="muted">Loading application…</p>}
      {detail.error && <p className="error-text">Failed to load details: {String(detail.error)}</p>}

      {app && (
        <>
          <dl className="detail-grid">
            <dt>Replicas</dt>
            <dd>
              {app.replicas.count} × {app.vCoresPerReplica} vCores
              <span className="muted"> ({app.totalVCores} total)</span>
            </dd>
            <dt>Replica states</dt>
            <dd>{app.replicas.states.length > 0 ? app.replicas.states.join(', ') : '—'}</dd>
            <dt>Runtime</dt>
            <dd>{app.runtimeVersion ?? '—'}</dd>
            <dt>Region</dt>
            <dd>{app.region ?? '—'}</dd>
            <dt>Last deployed</dt>
            <dd>{app.lastModified ? new Date(app.lastModified).toLocaleString() : '—'}</dd>
            <dt>Artifact</dt>
            <dd>
              {app.artifact ? `${app.artifact.artifactId ?? '?'} @ ${app.artifact.version ?? '?'}` : '—'}
            </dd>
            {app.publicUrl && (
              <>
                <dt>URL</dt>
                <dd>
                  <a href={app.publicUrl} target="_blank" rel="noreferrer">
                    {app.publicUrl.replace(/^https?:\/\//, '')}
                  </a>
                </dd>
              </>
            )}
          </dl>

          <section className="log-search">
            <h3>Logs</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(searchInput.trim());
                setSubmitted(true);
              }}
            >
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search logs… (empty = latest)"
                aria-label="Search logs"
              />
              <button type="submit">Search</button>
            </form>

            {logs.isFetching && <p className="muted">Searching…</p>}
            {logs.error && <p className="error-text">Log search failed: {String(logs.error)}</p>}
            {logs.data && logs.data.length === 0 && <p className="muted">No matching log lines.</p>}
            {logs.data && logs.data.length > 0 && (
              <ol className="log-lines">
                {logs.data.map((line, i) => (
                  <li key={i} className={`log-${line.level.toLowerCase()}`}>
                    <span className="log-time">
                      {line.timestamp ? new Date(line.timestamp).toLocaleTimeString() : ''}
                    </span>
                    <span className="log-level">{line.level}</span>
                    <span className="log-message">{line.message}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </aside>
  );
}
