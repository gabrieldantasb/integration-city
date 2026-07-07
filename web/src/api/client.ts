import type { App, AppDetail, Environment, LogLine, SessionInfo } from '@integration-city/shared';

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      message = body.message ?? body.error ?? message;
    } catch {
      // non-JSON error body
    }
    throw new ApiError(res.status, message);
  }
  return (await res.json()) as T;
}

export const api = {
  session: () => get<SessionInfo>('/api/session'),
  environments: () => get<Environment[]>('/api/envs'),
  apps: (envId: string) => get<App[]>(`/api/envs/${envId}/apps`),
  appDetail: (envId: string, appId: string) => get<AppDetail>(`/api/envs/${envId}/apps/${appId}`),
  logs: (envId: string, appId: string, search: string, limit = 100) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    params.set('limit', String(limit));
    return get<LogLine[]>(`/api/envs/${envId}/apps/${appId}/logs?${params.toString()}`);
  },
  logout: () => fetch('/api/auth/logout', { method: 'POST' }),
  passwordLogin: async (username: string, password: string): Promise<void> => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      throw new ApiError(res.status, body.message ?? `Login failed (${res.status})`);
    }
  },
};

export { ApiError };
