/**
 * Raw response shapes from Anypoint Platform APIs, as documented on the
 * MuleSoft Developer Hub. Fields we don't use are omitted; everything is
 * optional-defensive because live payloads were not yet verified against
 * a real org (MCP connected app was unauthorized at discovery time).
 */

// ---- Access Management ----

export interface RawEnvironment {
  id: string;
  name: string;
  type?: string; // production | sandbox | design
  isProduction?: boolean;
  organizationId?: string;
}

export interface RawEnvironmentsResponse {
  data?: RawEnvironment[];
  total?: number;
}

export interface RawMeResponse {
  user?: {
    id?: string;
    username?: string;
    organizationId?: string;
    organization?: { id?: string; name?: string };
  };
}

// ---- AMC Application Manager (CloudHub 2.0) ----

export interface RawReplica {
  id?: string;
  state?: string; // STARTED | STARTING | STOPPED | FAILED | RECOVERING | TERMINATED ...
  deploymentLocation?: string;
}

export interface RawDeploymentItem {
  id: string;
  name: string;
  status?: string; // APPLIED | APPLYING | FAILED ...
  creationDate?: number | string;
  lastModifiedDate?: number | string;
  application?: {
    status?: string; // RUNNING | STOPPED | DEPLOYMENT_FAILED | PARTIALLY_STARTED ...
    desiredState?: string;
    vCores?: number;
    ref?: { groupId?: string; artifactId?: string; version?: string; packaging?: string };
  };
  target?: {
    provider?: string; // MC
    targetId?: string; // e.g. cloudhub-us-east-1
    deploymentSettings?: {
      runtimeVersion?: string;
      publicUrl?: string;
      http?: { inbound?: { publicUrl?: string } };
    };
    replicas?: number;
  };
  replicas?: RawReplica[];
}

export interface RawDeploymentsResponse {
  items?: RawDeploymentItem[];
  total?: number;
}

export interface RawDeploymentDetail extends RawDeploymentItem {
  /** Current spec id — needed to query logs. Confirmed live field name. */
  desiredVersion?: string;
  /** Older/mock-fixture field names, kept as fallbacks. */
  version?: string;
  specs?: Array<{ id?: string; version?: string; createdAt?: number | string }>;
}

export interface RawLogEntry {
  timestamp?: number;
  message?: string;
  logLevel?: string;
  priority?: string;
  threadName?: string;
  loggerName?: string;
}
