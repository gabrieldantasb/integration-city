import type { Config } from '../config.js';
import type { SessionStore, TokenSet } from '../sessions.js';
import type { AnypointSource, LogQuery } from './source.js';
import type {
  RawDeploymentDetail,
  RawDeploymentsResponse,
  RawEnvironmentsResponse,
  RawLogEntry,
  RawMeResponse,
} from './types.js';

class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

export async function exchangeCode(config: Config, code: string): Promise<TokenSet> {
  return tokenRequest(config, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
}

async function refreshTokens(config: Config, refreshToken: string): Promise<TokenSet> {
  return tokenRequest(config, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
}

async function tokenRequest(config: Config, body: Record<string, string>): Promise<TokenSet> {
  const res = await fetch(`${config.anypointBaseUrl}/accounts/api/v2/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    throw new HttpError(res.status === 400 || res.status === 401 ? 401 : 502, `Token request failed: ${res.status}`);
  }
  const json = (await res.json()) as TokenResponse;
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    // Refresh 60s before actual expiry; default to 30min if not provided
    expiresAt: Date.now() + ((json.expires_in ?? 1800) - 60) * 1000,
  };
}

/**
 * Live Anypoint client. Resolves a valid access token per session
 * (refreshing when expired), and retries once on 401.
 */
export class LiveSource implements AnypointSource {
  constructor(
    private config: Config,
    private sessions: SessionStore,
  ) {}

  private async accessToken(sessionId: string, forceRefresh = false): Promise<string> {
    const tokens = this.sessions.get(sessionId);
    if (!tokens) throw new HttpError(401, 'Session expired');
    if (!forceRefresh && tokens.expiresAt > Date.now()) return tokens.accessToken;
    if (!tokens.refreshToken) throw new HttpError(401, 'Access token expired and no refresh token');
    const next = await refreshTokens(this.config, tokens.refreshToken);
    // Anypoint may not return a new refresh token on refresh — keep the old one
    this.sessions.update(sessionId, { ...next, refreshToken: next.refreshToken ?? tokens.refreshToken });
    return next.accessToken;
  }

  private async get<T>(sessionId: string, path: string): Promise<T> {
    let token = await this.accessToken(sessionId);
    let res = await fetch(`${this.config.anypointBaseUrl}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      token = await this.accessToken(sessionId, true);
      res = await fetch(`${this.config.anypointBaseUrl}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
    }
    if (res.status === 404) throw new HttpError(404, `Not found: ${path}`);
    if (!res.ok) throw new HttpError(502, `Anypoint API ${res.status} on ${path}`);
    return (await res.json()) as T;
  }

  me(sessionId: string): Promise<RawMeResponse> {
    return this.get(sessionId, '/accounts/api/me');
  }

  environments(sessionId: string, orgId: string): Promise<RawEnvironmentsResponse> {
    return this.get(sessionId, `/accounts/api/organizations/${orgId}/environments`);
  }

  deployments(sessionId: string, orgId: string, envId: string): Promise<RawDeploymentsResponse> {
    return this.get(
      sessionId,
      `/amc/application-manager/api/v2/organizations/${orgId}/environments/${envId}/deployments`,
    );
  }

  async deployment(
    sessionId: string,
    orgId: string,
    envId: string,
    deploymentId: string,
  ): Promise<RawDeploymentDetail | null> {
    try {
      return await this.get(
        sessionId,
        `/amc/application-manager/api/v2/organizations/${orgId}/environments/${envId}/deployments/${deploymentId}`,
      );
    } catch (err) {
      if (err instanceof HttpError && err.statusCode === 404) return null;
      throw err;
    }
  }

  async logs(
    sessionId: string,
    orgId: string,
    envId: string,
    deploymentId: string,
    specId: string,
    query: LogQuery,
  ): Promise<RawLogEntry[]> {
    const params = new URLSearchParams();
    // Log query params beyond `search` were unverified at discovery time;
    // adjust against the live API in M5.
    if (query.search) params.set('search', query.search);
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.size > 0 ? `?${params.toString()}` : '';
    const result = await this.get<RawLogEntry[] | { data?: RawLogEntry[] }>(
      sessionId,
      `/amc/application-manager/api/v2/organizations/${orgId}/environments/${envId}/deployments/${deploymentId}/specs/${specId}/logs${qs}`,
    );
    return Array.isArray(result) ? result : (result.data ?? []);
  }
}

export { HttpError };
