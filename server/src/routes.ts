import type { FastifyInstance } from 'fastify';
import type { SessionInfo } from '@integration-city/shared';
import type { Config } from './config.js';
import type { AnypointSource } from './anypoint/source.js';
import {
  normalizeApp,
  normalizeAppDetail,
  normalizeEnvironment,
  normalizeLogs,
} from './anypoint/normalize.js';
import { TtlCache, TTL } from './cache.js';

export interface RouteContext {
  config: Config;
  source: AnypointSource;
  /** Resolves the session id for a request, or null when unauthenticated. */
  getSessionId: (cookies: Record<string, string | undefined>) => string | null;
}

interface OrgInfo {
  organizationId: string;
  organizationName: string;
  username: string;
}

/** Runs `fn` over `items` with at most `limit` in flight, to stay within Anypoint rate limits. */
async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export async function registerApiRoutes(app: FastifyInstance, ctx: RouteContext) {
  const cache = new TtlCache();

  // Resolve session or reply 401. Mock mode is always "authenticated".
  function requireSession(cookies: Record<string, string | undefined>): string | null {
    if (ctx.config.mock) return 'mock-session';
    return ctx.getSessionId(cookies);
  }

  async function orgInfo(sessionId: string): Promise<OrgInfo> {
    return cache.getOrFetch(`${sessionId}:me`, TTL.environments, async () => {
      const me = await ctx.source.me(sessionId);
      const orgId = me.user?.organizationId ?? me.user?.organization?.id;
      if (!orgId) throw Object.assign(new Error('No organization on profile'), { statusCode: 502 });
      return {
        organizationId: orgId,
        organizationName: me.user?.organization?.name ?? 'Anypoint Organization',
        username: me.user?.username ?? 'unknown',
      };
    });
  }

  app.get('/api/session', async (req): Promise<SessionInfo> => {
    const oauthConfigured = ctx.config.clientId !== '';
    const sessionId = requireSession(req.cookies);
    if (!sessionId) return { authenticated: false, mock: false, oauthConfigured, user: null };
    try {
      const org = await orgInfo(sessionId);
      return {
        authenticated: true,
        mock: ctx.config.mock,
        oauthConfigured,
        user: {
          username: org.username,
          organizationId: org.organizationId,
          organizationName: org.organizationName,
        },
      };
    } catch {
      return { authenticated: false, mock: ctx.config.mock, oauthConfigured, user: null };
    }
  });

  app.get('/api/envs', async (req, reply) => {
    const sessionId = requireSession(req.cookies);
    if (!sessionId) return reply.code(401).send({ error: 'unauthenticated' });
    const org = await orgInfo(sessionId);
    const raw = await cache.getOrFetch(`${sessionId}:envs`, TTL.environments, () =>
      ctx.source.environments(sessionId, org.organizationId),
    );
    return (raw.data ?? []).map(normalizeEnvironment);
  });

  app.get<{ Params: { envId: string } }>('/api/envs/:envId/apps', async (req, reply) => {
    const sessionId = requireSession(req.cookies);
    if (!sessionId) return reply.code(401).send({ error: 'unauthenticated' });
    const org = await orgInfo(sessionId);
    const raw = await cache.getOrFetch(
      `${sessionId}:deployments:${req.params.envId}`,
      TTL.deployments,
      () => ctx.source.deployments(sessionId, org.organizationId, req.params.envId),
    );
    const items = raw.items ?? [];
    // The list endpoint doesn't carry vCores/replica counts (CloudHub 2.0
    // only returns those on the per-deployment detail endpoint) — fetch
    // detail per app, sharing the same cache entries the app-detail view
    // and logs already populate, so buildings size correctly by replicas.
    const detailed = await mapWithConcurrency(items, 6, async (item) => {
      try {
        const detail = await cache.getOrFetch(
          `${sessionId}:deployment:${req.params.envId}:${item.id}`,
          TTL.deploymentDetail,
          () => ctx.source.deployment(sessionId, org.organizationId, req.params.envId, item.id),
        );
        return detail ?? item;
      } catch {
        return item;
      }
    });
    return detailed.map(normalizeApp);
  });

  app.get<{ Params: { envId: string; appId: string } }>(
    '/api/envs/:envId/apps/:appId',
    async (req, reply) => {
      const sessionId = requireSession(req.cookies);
      if (!sessionId) return reply.code(401).send({ error: 'unauthenticated' });
      const org = await orgInfo(sessionId);
      const raw = await cache.getOrFetch(
        `${sessionId}:deployment:${req.params.envId}:${req.params.appId}`,
        TTL.deploymentDetail,
        () => ctx.source.deployment(sessionId, org.organizationId, req.params.envId, req.params.appId),
      );
      if (!raw) return reply.code(404).send({ error: 'not_found' });
      return normalizeAppDetail(raw);
    },
  );

  app.get<{
    Params: { envId: string; appId: string };
    Querystring: { search?: string; limit?: string };
  }>('/api/envs/:envId/apps/:appId/logs', async (req, reply) => {
    const sessionId = requireSession(req.cookies);
    if (!sessionId) return reply.code(401).send({ error: 'unauthenticated' });
    const org = await orgInfo(sessionId);
    // Logs need the current spec id — resolve via (cached) deployment detail.
    const detail = await cache.getOrFetch(
      `${sessionId}:deployment:${req.params.envId}:${req.params.appId}`,
      TTL.deploymentDetail,
      () => ctx.source.deployment(sessionId, org.organizationId, req.params.envId, req.params.appId),
    );
    if (!detail) return reply.code(404).send({ error: 'not_found' });
    const specId = detail.desiredVersion ?? detail.version ?? detail.specs?.[0]?.version ?? detail.specs?.[0]?.id;
    if (!specId) return reply.code(409).send({ error: 'no_spec', message: 'Deployment has no spec version to query logs for' });
    const limit = Math.min(Number(req.query.limit ?? 100) || 100, 500);
    const raw = await ctx.source.logs(
      sessionId,
      org.organizationId,
      req.params.envId,
      req.params.appId,
      specId,
      { search: req.query.search, limit },
    );
    return normalizeLogs(raw);
  });
}
