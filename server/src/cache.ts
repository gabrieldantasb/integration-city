interface Entry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Tiny TTL cache used to bound traffic to Anypoint APIs regardless of how
 * many browser tabs poll the proxy. Entries are per session+route key.
 */
export class TtlCache {
  private entries = new Map<string, Entry<unknown>>();

  async getOrFetch<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as T;
    }
    const value = await fetcher();
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs });
    // Opportunistic sweep to keep the map from growing unbounded
    if (this.entries.size > 500) {
      const now = Date.now();
      for (const [k, v] of this.entries) {
        if (v.expiresAt <= now) this.entries.delete(k);
      }
    }
    return value;
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
  }
}

export const TTL = {
  environments: 5 * 60_000,
  deployments: 30_000,
  deploymentDetail: 30_000,
} as const;
