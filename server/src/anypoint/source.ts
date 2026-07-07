import type {
  RawDeploymentDetail,
  RawDeploymentsResponse,
  RawEnvironmentsResponse,
  RawLogEntry,
  RawMeResponse,
} from './types.js';

export interface LogQuery {
  search?: string;
  limit?: number;
}

/**
 * Abstraction over Anypoint Platform data. Two implementations:
 * MockSource (fixtures, no auth) and LiveSource (real API via OAuth session).
 * Both return raw API shapes so the normalization layer is exercised
 * identically in mock and live modes.
 */
export interface AnypointSource {
  me(sessionId: string): Promise<RawMeResponse>;
  environments(sessionId: string, orgId: string): Promise<RawEnvironmentsResponse>;
  deployments(sessionId: string, orgId: string, envId: string): Promise<RawDeploymentsResponse>;
  deployment(
    sessionId: string,
    orgId: string,
    envId: string,
    deploymentId: string,
  ): Promise<RawDeploymentDetail | null>;
  logs(
    sessionId: string,
    orgId: string,
    envId: string,
    deploymentId: string,
    specId: string,
    query: LogQuery,
  ): Promise<RawLogEntry[]>;
}
