/**
 * Normalized data model shared between server and web.
 * Environments → cities, apps (CloudHub 2.0 deployments) → buildings.
 */

export type EnvironmentType = 'design' | 'sandbox' | 'production' | 'unknown';

export interface Environment {
  id: string;
  name: string;
  type: EnvironmentType;
  isProduction: boolean;
}

export type NormalizedStatus =
  | 'running'
  | 'starting'
  | 'stopped'
  | 'failed'
  | 'partial'
  | 'undeployed'
  | 'unknown';

export type ReplicaState =
  | 'started'
  | 'starting'
  | 'stopped'
  | 'failed'
  | 'recovering'
  | 'terminated'
  | 'unknown';

export interface App {
  /** AMC deployment id */
  id: string;
  name: string;
  status: NormalizedStatus;
  desiredState: string | null;
  replicas: {
    count: number;
    states: ReplicaState[];
  };
  vCoresPerReplica: number;
  /** vCoresPerReplica × replica count — drives building size */
  totalVCores: number;
  runtimeVersion: string | null;
  region: string | null;
  lastModified: string | null;
  createdAt: string | null;
}

export interface AppDetail extends App {
  /** Current deployment specification id, needed for log queries */
  specId: string | null;
  artifact: {
    groupId: string | null;
    artifactId: string | null;
    version: string | null;
  } | null;
  publicUrl: string | null;
}

export interface LogLine {
  timestamp: number;
  level: string;
  message: string;
  threadName: string | null;
  loggerName: string | null;
}

export interface SessionInfo {
  authenticated: boolean;
  mock: boolean;
  /** Whether the server has a Connected App configured for OAuth login */
  oauthConfigured: boolean;
  user: {
    username: string;
    organizationId: string;
    organizationName: string;
  } | null;
}

export interface ApiError {
  error: string;
  message: string;
  statusCode: number;
}
