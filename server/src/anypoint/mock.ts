import type { AnypointSource, LogQuery } from './source.js';
import type {
  RawDeploymentDetail,
  RawDeploymentItem,
  RawDeploymentsResponse,
  RawEnvironmentsResponse,
  RawLogEntry,
  RawMeResponse,
  RawReplica,
} from './types.js';

const MOCK_ORG_ID = 'mock-org-0000-0000-0000';

/** Deterministic PRNG so mock cities are stable across restarts. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ENVIRONMENTS = [
  { id: 'env-design', name: 'Design', type: 'design', isProduction: false, appCount: 8 },
  { id: 'env-sandbox', name: 'Sandbox', type: 'sandbox', isProduction: false, appCount: 26 },
  { id: 'env-prod', name: 'Production', type: 'production', isProduction: true, appCount: 41 },
];

const SYSTEMS = [
  'salesforce', 'sap', 'netsuite', 'workday', 'stripe', 'shopify', 'kafka',
  'snowflake', 'servicenow', 'zendesk', 'twilio', 'redis', 'jira', 'slack',
  'marketo', 'hubspot', 'dynamics', 'oracle', 'mongodb', 'elastic',
];
const DOMAINS = [
  'orders', 'customers', 'invoices', 'payments', 'inventory', 'shipments',
  'products', 'accounts', 'leads', 'tickets', 'events', 'notifications',
  'catalog', 'pricing', 'returns', 'contracts', 'employees', 'assets',
];
const LAYERS = ['sapi', 'papi', 'eapi', 'sync', 'batch', 'listener'];

// CloudHub 2.0 vCore sizes
const VCORE_SIZES = [0.1, 0.2, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
const RUNTIMES = ['4.4.0', '4.5.1', '4.6.2', '4.6.9', '4.7.0', '4.8.1'];
const REGIONS = ['cloudhub-us-east-1', 'cloudhub-us-east-2', 'cloudhub-us-west-1'];

interface MockApp {
  item: RawDeploymentItem;
  specId: string;
}

function pick<T>(rnd: () => number, arr: T[]): T {
  return arr[Math.floor(rnd() * arr.length)] as T;
}

function makeApps(envId: string, count: number): MockApp[] {
  const rnd = mulberry32(envId.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const seen = new Set<string>();
  const apps: MockApp[] = [];
  while (apps.length < count) {
    const name = `${pick(rnd, DOMAINS)}-${pick(rnd, SYSTEMS)}-${pick(rnd, LAYERS)}`;
    if (seen.has(name)) continue;
    seen.add(name);

    const roll = rnd();
    // Status distribution: mostly running, sprinkle of everything else
    let appStatus = 'RUNNING';
    let desired = 'STARTED';
    let replicaStates: string[];
    const replicaCount = rnd() < 0.55 ? 1 : rnd() < 0.7 ? 2 : rnd() < 0.9 ? 3 : 4;
    if (roll < 0.62) {
      appStatus = 'RUNNING';
      replicaStates = Array(replicaCount).fill('STARTED');
    } else if (roll < 0.72) {
      appStatus = 'STOPPED';
      desired = 'STOPPED';
      replicaStates = Array(replicaCount).fill('STOPPED');
    } else if (roll < 0.79) {
      appStatus = 'PARTIALLY_STARTED';
      replicaStates = Array.from({ length: replicaCount }, (_, i) =>
        i === 0 ? 'STARTED' : rnd() < 0.5 ? 'FAILED' : 'STOPPED',
      );
    } else if (roll < 0.86) {
      appStatus = 'STARTING';
      replicaStates = Array(replicaCount).fill('STARTING');
    } else if (roll < 0.93) {
      appStatus = 'DEPLOYMENT_FAILED';
      replicaStates = Array(replicaCount).fill('FAILED');
    } else {
      appStatus = 'UNDEPLOYED';
      replicaStates = [];
    }

    const vCores = pick(rnd, VCORE_SIZES);
    const created = Date.parse('2025-01-01') + Math.floor(rnd() * 400) * 86400000;
    const modified = created + Math.floor(rnd() * 120) * 86400000;
    const replicas: RawReplica[] = replicaStates.map((state, i) => ({
      id: `${name}-replica-${i}`,
      state,
      deploymentLocation: pick(rnd, REGIONS),
    }));

    apps.push({
      specId: `spec-${name}-v${Math.floor(rnd() * 40)}`,
      item: {
        id: `dep-${envId}-${name}`,
        name,
        status: appStatus === 'DEPLOYMENT_FAILED' ? 'FAILED' : 'APPLIED',
        creationDate: created,
        lastModifiedDate: modified,
        application: {
          status: appStatus,
          desiredState: desired,
          vCores,
          ref: {
            groupId: MOCK_ORG_ID,
            artifactId: name,
            version: `1.${Math.floor(rnd() * 12)}.${Math.floor(rnd() * 9)}`,
            packaging: 'jar',
          },
        },
        target: {
          provider: 'MC',
          targetId: pick(rnd, REGIONS),
          deploymentSettings: {
            runtimeVersion: pick(rnd, RUNTIMES),
            http: { inbound: { publicUrl: `https://${name}.example.cloudhub.io` } },
          },
          replicas: replicaCount,
        },
        replicas,
      },
    });
  }
  return apps;
}

const LOG_TEMPLATES = [
  ['INFO', 'Message payload processed successfully, correlationId={id}'],
  ['INFO', 'HTTP listener received request on /api/{path}'],
  ['INFO', 'Batch step "transform" completed: {n} records in {ms}ms'],
  ['WARN', 'Retrying connection to {system} (attempt {n} of 5)'],
  ['WARN', 'Slow DataWeave transform: {ms}ms for payload of {n}KB'],
  ['ERROR', 'HTTP:CONNECTIVITY error dispatching to {system}: Connection refused'],
  ['ERROR', 'Unhandled MULE:EXPRESSION error in flow {path}-main'],
  ['DEBUG', 'Polling scheduler fired for flow {path}-poll'],
] as const;

function makeLogs(appName: string, count: number): RawLogEntry[] {
  const rnd = mulberry32(appName.length * 1013 + appName.charCodeAt(0));
  const now = Date.now();
  const logs: RawLogEntry[] = [];
  for (let i = 0; i < count; i++) {
    const [level, template] = pick(rnd, [...LOG_TEMPLATES]);
    const message = template
      .replaceAll('{id}', Math.floor(rnd() * 1e9).toString(16))
      .replaceAll('{path}', appName.split('-')[0] ?? 'main')
      .replaceAll('{system}', appName.split('-')[1] ?? 'upstream')
      .replaceAll('{n}', String(1 + Math.floor(rnd() * 500)))
      .replaceAll('{ms}', String(5 + Math.floor(rnd() * 3000)));
    logs.push({
      timestamp: now - i * Math.floor(1000 + rnd() * 60000),
      logLevel: level,
      message,
      threadName: `[MuleRuntime].uber.${1 + Math.floor(rnd() * 30)}`,
      loggerName: `org.mule.runtime.core.${pick(rnd, ['processor', 'transport', 'event'])}`,
    });
  }
  return logs;
}

export class MockSource implements AnypointSource {
  private appsByEnv = new Map<string, MockApp[]>();

  constructor() {
    for (const env of ENVIRONMENTS) {
      this.appsByEnv.set(env.id, makeApps(env.id, env.appCount));
    }
    // Gentle churn so live-updating visuals can be exercised in mock mode:
    // every 20s one random app flips status.
    setInterval(() => this.churn(), 20_000).unref();
  }

  private churn() {
    const envs = [...this.appsByEnv.values()];
    const apps = envs[Math.floor(Math.random() * envs.length)];
    if (!apps?.length) return;
    const app = apps[Math.floor(Math.random() * apps.length)];
    if (!app?.item.application) return;
    const current = app.item.application.status;
    const next =
      current === 'RUNNING' ? 'STOPPED'
      : current === 'STARTING' ? 'RUNNING'
      : 'STARTING';
    app.item.application.status = next;
    const replicaState = next === 'RUNNING' ? 'STARTED' : next === 'STARTING' ? 'STARTING' : 'STOPPED';
    app.item.replicas = (app.item.replicas ?? []).map((r) => ({ ...r, state: replicaState }));
    app.item.lastModifiedDate = Date.now();
  }

  async me(): Promise<RawMeResponse> {
    return {
      user: {
        id: 'mock-user',
        username: 'demo@integration.city',
        organizationId: MOCK_ORG_ID,
        organization: { id: MOCK_ORG_ID, name: 'Integration City (Mock)' },
      },
    };
  }

  async environments(): Promise<RawEnvironmentsResponse> {
    return {
      data: ENVIRONMENTS.map(({ id, name, type, isProduction }) => ({
        id,
        name,
        type,
        isProduction,
        organizationId: MOCK_ORG_ID,
      })),
      total: ENVIRONMENTS.length,
    };
  }

  async deployments(_s: string, _o: string, envId: string): Promise<RawDeploymentsResponse> {
    const apps = this.appsByEnv.get(envId) ?? [];
    return { items: apps.map((a) => a.item), total: apps.length };
  }

  async deployment(
    _s: string,
    _o: string,
    envId: string,
    deploymentId: string,
  ): Promise<RawDeploymentDetail | null> {
    const app = (this.appsByEnv.get(envId) ?? []).find((a) => a.item.id === deploymentId);
    if (!app) return null;
    return { ...app.item, version: app.specId };
  }

  async logs(
    _s: string,
    _o: string,
    envId: string,
    deploymentId: string,
    _specId: string,
    query: LogQuery,
  ): Promise<RawLogEntry[]> {
    const app = (this.appsByEnv.get(envId) ?? []).find((a) => a.item.id === deploymentId);
    if (!app) return [];
    let logs = makeLogs(app.item.name, query.limit ?? 100);
    if (query.search) {
      const needle = query.search.toLowerCase();
      logs = logs.filter(
        (l) =>
          l.message?.toLowerCase().includes(needle) ||
          l.logLevel?.toLowerCase() === needle,
      );
    }
    return logs;
  }
}

export { MOCK_ORG_ID };
