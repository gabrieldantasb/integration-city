import type {
  App,
  AppDetail,
  Environment,
  EnvironmentType,
  LogLine,
  NormalizedStatus,
  ReplicaState,
} from '@integration-city/shared';
import type {
  RawDeploymentDetail,
  RawDeploymentItem,
  RawEnvironment,
  RawLogEntry,
} from './types.js';

export function normalizeEnvironment(raw: RawEnvironment): Environment {
  const type = (raw.type ?? '').toLowerCase();
  const known: EnvironmentType[] = ['design', 'sandbox', 'production'];
  return {
    id: raw.id,
    name: raw.name,
    type: (known.includes(type as EnvironmentType) ? type : 'unknown') as EnvironmentType,
    isProduction: raw.isProduction ?? type === 'production',
  };
}

/**
 * CloudHub 2.0 application status → normalized bucket. Exact enum values
 * were not fully verifiable at discovery time, so matching is defensive:
 * unknown values land in 'unknown' rather than throwing.
 */
export function normalizeStatus(raw: RawDeploymentItem): NormalizedStatus {
  const app = (raw.application?.status ?? '').toUpperCase();
  const deployment = (raw.status ?? '').toUpperCase();

  if (app === 'RUNNING' || app === 'STARTED') return 'running';
  if (app === 'PARTIALLY_STARTED' || app === 'PARTIAL') return 'partial';
  if (app === 'STARTING' || app === 'DEPLOYING' || deployment === 'APPLYING') return 'starting';
  if (app === 'STOPPED' || app === 'NOT_RUNNING') return 'stopped';
  if (app === 'STOPPING') return 'stopped';
  if (app === 'DEPLOYMENT_FAILED' || app === 'FAILED' || deployment === 'FAILED') return 'failed';
  if (app === 'UNDEPLOYED' || app === 'UNDEPLOYING' || app === 'DELETED') return 'undeployed';

  // Fall back to replica states when the app status is unrecognized
  const states = (raw.replicas ?? []).map((r) => (r.state ?? '').toUpperCase());
  if (states.length > 0) {
    if (states.every((s) => s === 'STARTED')) return 'running';
    if (states.some((s) => s === 'FAILED')) return states.some((s) => s === 'STARTED') ? 'partial' : 'failed';
    if (states.some((s) => s === 'STARTING' || s === 'RECOVERING')) return 'starting';
    if (states.every((s) => s === 'STOPPED' || s === 'TERMINATED')) return 'stopped';
    if (states.some((s) => s === 'STARTED')) return 'partial';
  }
  return 'unknown';
}

function normalizeReplicaState(state: string | undefined): ReplicaState {
  const s = (state ?? '').toUpperCase();
  const map: Record<string, ReplicaState> = {
    STARTED: 'started',
    RUNNING: 'started',
    STARTING: 'starting',
    DEPLOYING: 'starting',
    STOPPED: 'stopped',
    FAILED: 'failed',
    RECOVERING: 'recovering',
    TERMINATED: 'terminated',
  };
  return map[s] ?? 'unknown';
}

function toIso(value: number | string | undefined): string | null {
  if (value === undefined || value === null) return null;
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function normalizeApp(raw: RawDeploymentItem): App {
  const vCoresPerReplica = raw.application?.vCores ?? 0.1;
  const replicaList = raw.replicas ?? [];
  const replicaCount = raw.target?.replicas ?? (replicaList.length || 1);
  // Round away float artifacts (e.g. 3 × 0.1) to keep sizes/labels clean
  const totalVCores = Math.round(vCoresPerReplica * replicaCount * 100) / 100;
  return {
    id: raw.id,
    name: raw.name,
    status: normalizeStatus(raw),
    desiredState: raw.application?.desiredState ?? null,
    replicas: {
      count: replicaCount,
      states: replicaList.map((r) => normalizeReplicaState(r.state)),
    },
    vCoresPerReplica,
    totalVCores,
    runtimeVersion: raw.target?.deploymentSettings?.runtimeVersion ?? null,
    region: raw.target?.targetId ?? null,
    lastModified: toIso(raw.lastModifiedDate),
    createdAt: toIso(raw.creationDate),
  };
}

export function normalizeAppDetail(raw: RawDeploymentDetail): AppDetail {
  const ref = raw.application?.ref;
  return {
    ...normalizeApp(raw),
    specId: raw.desiredVersion ?? raw.version ?? raw.specs?.[0]?.version ?? raw.specs?.[0]?.id ?? null,
    artifact: ref
      ? {
          groupId: ref.groupId ?? null,
          artifactId: ref.artifactId ?? null,
          version: ref.version ?? null,
        }
      : null,
    publicUrl:
      raw.target?.deploymentSettings?.http?.inbound?.publicUrl ??
      raw.target?.deploymentSettings?.publicUrl ??
      null,
  };
}

export function normalizeLogs(raw: RawLogEntry[]): LogLine[] {
  return raw.map((entry) => ({
    timestamp: entry.timestamp ?? 0,
    level: (entry.logLevel ?? entry.priority ?? 'INFO').toUpperCase(),
    message: entry.message ?? '',
    threadName: entry.threadName ?? null,
    loggerName: entry.loggerName ?? null,
  }));
}
