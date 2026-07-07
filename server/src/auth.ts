import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { SessionStore } from './sessions.js';
import { exchangeCode } from './anypoint/live.js';

const SESSION_COOKIE = 'ic_session';
const STATE_COOKIE = 'ic_oauth_state';

const cookieBase = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
} as const;

export function registerAuthRoutes(app: FastifyInstance, config: Config, sessions: SessionStore) {
  app.get('/api/auth/login', async (_req, reply) => {
    if (!config.clientId) {
      return reply
        .code(500)
        .send({ error: 'not_configured', message: 'Set ANYPOINT_CLIENT_ID / ANYPOINT_CLIENT_SECRET (or run with MOCK_ANYPOINT=1)' });
    }
    const state = randomBytes(16).toString('hex');
    const authorizeUrl = new URL(`${config.anypointBaseUrl}/accounts/api/v2/oauth2/authorize`);
    authorizeUrl.searchParams.set('client_id', config.clientId);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
    authorizeUrl.searchParams.set('scope', config.scopes);
    authorizeUrl.searchParams.set('state', state);
    reply.setCookie(STATE_COOKIE, state, { ...cookieBase, signed: true, maxAge: 600 });
    return reply.redirect(authorizeUrl.toString());
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    '/api/auth/callback',
    async (req, reply) => {
      if (req.query.error) {
        return reply.redirect(`/?auth_error=${encodeURIComponent(req.query.error)}`);
      }
      const expectedState = req.cookies[STATE_COOKIE]
        ? req.unsignCookie(req.cookies[STATE_COOKIE]!)
        : null;
      if (!req.query.code || !req.query.state || !expectedState?.valid || expectedState.value !== req.query.state) {
        return reply.code(400).send({ error: 'bad_oauth_state' });
      }
      reply.clearCookie(STATE_COOKIE, { path: '/' });
      const tokens = await exchangeCode(config, req.query.code);
      const sessionId = sessions.create(tokens);
      reply.setCookie(SESSION_COOKIE, sessionId, {
        ...cookieBase,
        signed: true,
        maxAge: 60 * 60 * 24 * 30,
      });
      return reply.redirect('/');
    },
  );

  // Direct username/password sign-in (resource-owner grant via
  // /accounts/login). Works only for accounts without MFA/SSO — those must
  // use a user-type Connected App. The password is forwarded to Anypoint
  // over HTTPS and never stored or logged; only the resulting token is kept.
  app.post<{ Body: { username?: string; password?: string } }>(
    '/api/auth/login',
    async (req, reply) => {
      const { username, password } = req.body ?? {};
      if (!username || !password) {
        return reply.code(400).send({ error: 'missing_credentials', message: 'Username and password are required' });
      }
      const res = await fetch(`${config.anypointBaseUrl}/accounts/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        return reply.code(401).send({
          error: 'login_failed',
          message:
            res.status === 401
              ? 'Anypoint rejected the credentials. Note: accounts with MFA or SSO cannot use password login — use a Connected App instead.'
              : `Anypoint login failed (HTTP ${res.status})`,
        });
      }
      const json = (await res.json()) as { access_token?: string };
      if (!json.access_token) {
        return reply.code(502).send({ error: 'login_failed', message: 'No token in Anypoint response' });
      }
      // No refresh token on this grant — session ends when the token does
      const sessionId = sessions.create({
        accessToken: json.access_token,
        refreshToken: null,
        expiresAt: Date.now() + 55 * 60_000,
      });
      reply.setCookie(SESSION_COOKIE, sessionId, { ...cookieBase, signed: true, maxAge: 60 * 60 * 24 });
      return { ok: true };
    },
  );

  app.post('/api/auth/logout', async (req, reply) => {
    const raw = req.cookies[SESSION_COOKIE];
    if (raw) {
      const unsigned = req.unsignCookie(raw);
      if (unsigned.valid && unsigned.value) sessions.destroy(unsigned.value);
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
}

/** Extract the verified session id from request cookies. */
export function sessionIdFromCookies(
  unsign: (value: string) => { valid: boolean; value: string | null },
  cookies: Record<string, string | undefined>,
): string | null {
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const unsigned = unsign(raw);
  return unsigned.valid ? unsigned.value : null;
}
