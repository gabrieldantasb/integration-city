import { describe, expect, it } from 'vitest';
import {
  normalizeApp,
  normalizeAppDetail,
  normalizeEnvironment,
  normalizeLogs,
  normalizeStatus,
} from './normalize.js';
import type { RawDeploymentItem } from './types.js';

function deployment(overrides: Partial<RawDeploymentItem> = {}): RawDeploymentItem {
  return {
    id: 'dep-1',
    name: 'orders-sapi',
    status: 'APPLIED',
    creationDate: Date.parse('2026-01-01T00:00:00Z'),
    lastModifiedDate: Date.parse('2026-02-01T00:00:00Z'),
    application: { status: 'RUNNING', desiredState: 'STARTED', vCores: 0.5 },
    target: {
      provider: 'MC',
      targetId: 'cloudhub-us-east-1',
      deploymentSettings: { runtimeVersion: '4.6.2' },
      replicas: 2,
    },
    replicas: [
      { id: 'r1', state: 'STARTED' },
      { id: 'r2', state: 'STARTED' },
    ],
    ...overrides,
  };
}

describe('normalizeEnvironment', () => {
  it('maps known types and falls back to unknown', () => {
    expect(normalizeEnvironment({ id: 'e1', name: 'Prod', type: 'production' })).toEqual({
      id: 'e1',
      name: 'Prod',
      type: 'production',
      isProduction: true,
    });
    expect(normalizeEnvironment({ id: 'e2', name: 'Weird', type: 'staging' }).type).toBe('unknown');
  });

  it('derives isProduction from type when the flag is missing', () => {
    expect(normalizeEnvironment({ id: 'e', name: 'p', type: 'production' }).isProduction).toBe(true);
    expect(normalizeEnvironment({ id: 'e', name: 's', type: 'sandbox' }).isProduction).toBe(false);
  });
});

describe('normalizeStatus', () => {
  const cases: Array<[string, string]> = [
    ['RUNNING', 'running'],
    ['STARTED', 'running'],
    ['PARTIALLY_STARTED', 'partial'],
    ['STARTING', 'starting'],
    ['DEPLOYING', 'starting'],
    ['STOPPED', 'stopped'],
    ['STOPPING', 'stopped'],
    ['DEPLOYMENT_FAILED', 'failed'],
    ['UNDEPLOYED', 'undeployed'],
  ];
  it.each(cases)('%s → %s', (raw, expected) => {
    expect(normalizeStatus(deployment({ application: { status: raw } }))).toBe(expected);
  });

  it('falls back to replica states for unrecognized app status', () => {
    expect(
      normalizeStatus(
        deployment({
          application: { status: 'SOMETHING_NEW' },
          replicas: [{ state: 'STARTED' }, { state: 'FAILED' }],
        }),
      ),
    ).toBe('partial');
    expect(
      normalizeStatus(
        deployment({ application: { status: 'SOMETHING_NEW' }, replicas: [{ state: 'FAILED' }] }),
      ),
    ).toBe('failed');
  });

  it('returns unknown when nothing is recognizable', () => {
    expect(
      normalizeStatus(deployment({ application: { status: 'MYSTERY' }, replicas: [] })),
    ).toBe('unknown');
  });
});

describe('normalizeApp', () => {
  it('computes totalVCores = vCores × replicas without float artifacts', () => {
    const app = normalizeApp(
      deployment({ application: { status: 'RUNNING', vCores: 0.1 }, target: { replicas: 3 } }),
    );
    expect(app.vCoresPerReplica).toBe(0.1);
    expect(app.totalVCores).toBe(0.3);
  });

  it('prefers target.replicas but falls back to replica list length', () => {
    const app = normalizeApp(
      deployment({
        target: { targetId: 'cloudhub-us-east-1' },
        replicas: [{ state: 'STARTED' }, { state: 'STARTED' }, { state: 'STARTED' }],
      }),
    );
    expect(app.replicas.count).toBe(3);
  });

  it('defaults to 1 replica when nothing is reported', () => {
    const app = normalizeApp(deployment({ target: {}, replicas: [] }));
    expect(app.replicas.count).toBe(1);
  });

  it('converts dates to ISO and carries region/runtime', () => {
    const app = normalizeApp(deployment());
    expect(app.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(app.lastModified).toBe('2026-02-01T00:00:00.000Z');
    expect(app.region).toBe('cloudhub-us-east-1');
    expect(app.runtimeVersion).toBe('4.6.2');
  });
});

describe('normalizeAppDetail', () => {
  it('extracts specId from desiredVersion, version, or specs list', () => {
    expect(normalizeAppDetail({ ...deployment(), desiredVersion: 'spec-9' }).specId).toBe('spec-9');
    expect(normalizeAppDetail({ ...deployment(), version: 'spec-9' }).specId).toBe('spec-9');
    expect(normalizeAppDetail({ ...deployment(), specs: [{ id: 'spec-3' }] }).specId).toBe('spec-3');
    expect(normalizeAppDetail(deployment()).specId).toBeNull();
  });
});

describe('normalizeLogs', () => {
  it('normalizes level from logLevel or priority', () => {
    const logs = normalizeLogs([
      { timestamp: 1, message: 'a', logLevel: 'warn' },
      { timestamp: 2, message: 'b', priority: 'ERROR' },
      { message: 'c' },
    ]);
    expect(logs.map((l) => l.level)).toEqual(['WARN', 'ERROR', 'INFO']);
    expect(logs[2]?.timestamp).toBe(0);
  });
});
