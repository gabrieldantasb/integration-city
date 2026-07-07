import { describe, expect, it } from 'vitest';
import type { App } from '@integration-city/shared';
import { computeLayout } from './layout';
import { floorsFor, tierFor } from './textures';

function app(name: string, totalVCores = 1, status: App['status'] = 'running'): App {
  return {
    id: `dep-${name}`,
    name,
    status,
    desiredState: 'STARTED',
    replicas: { count: 1, states: ['started'] },
    vCoresPerReplica: totalVCores,
    totalVCores,
    runtimeVersion: '4.6.2',
    region: 'cloudhub-us-east-1',
    lastModified: null,
    createdAt: null,
  };
}

describe('computeLayout', () => {
  it('is deterministic for the same env + app set regardless of input order', () => {
    const apps = [app('orders-sapi'), app('customers-papi', 2), app('billing-eapi', 0.2)];
    const a = computeLayout('env-1', apps);
    const b = computeLayout('env-1', [...apps].reverse());
    expect(a.lots.map((l) => [l.appId, l.x, l.row])).toEqual(b.lots.map((l) => [l.appId, l.x, l.row]));
  });

  it('gives different cities to different environments', () => {
    const apps = [app('orders-sapi'), app('customers-papi')];
    const a = computeLayout('env-1', apps);
    const b = computeLayout('env-2', apps);
    expect(a.lots.map((l) => l.x)).not.toEqual(b.lots.map((l) => l.x));
  });

  it('keeps existing lots stable across refreshes with identical data', () => {
    const apps = Array.from({ length: 30 }, (_, i) => app(`app-${i}`, (i % 8) / 2 + 0.1));
    const a = computeLayout('env-prod', apps);
    const b = computeLayout('env-prod', apps.map((x) => ({ ...x })));
    expect(a.lots).toEqual(b.lots);
  });

  it('never overlaps buildings within a row', () => {
    const apps = Array.from({ length: 40 }, (_, i) => app(`svc-${i}`, 4));
    const { lots } = computeLayout('env-x', apps);
    const byRow = new Map<number, typeof lots>();
    for (const lot of lots) {
      const row = byRow.get(lot.row) ?? [];
      row.push(lot);
      byRow.set(lot.row, row);
    }
    for (const row of byRow.values()) {
      const sorted = [...row].sort((a, b) => a.x - b.x);
      for (let i = 1; i < sorted.length; i++) {
        expect(sorted[i]!.x).toBeGreaterThanOrEqual(sorted[i - 1]!.x + sorted[i - 1]!.width);
      }
    }
  });
});

describe('size mapping', () => {
  it('maps vCores to tiers per the plan', () => {
    expect(tierFor(0.1)).toBe('house');
    expect(tierFor(0.5)).toBe('house');
    expect(tierFor(1)).toBe('mid');
    expect(tierFor(2)).toBe('mid');
    expect(tierFor(4)).toBe('tower');
    expect(tierFor(8)).toBe('sky');
  });

  it('clamps floors to [2, 24]', () => {
    expect(floorsFor(0.1)).toBe(2);
    expect(floorsFor(1)).toBe(5);
    expect(floorsFor(100)).toBe(24);
  });
});
