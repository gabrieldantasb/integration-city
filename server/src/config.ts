export interface Config {
  port: number;
  mock: boolean;
  anypointBaseUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** Secret used to sign the session cookie */
  cookieSecret: string;
  /** OAuth scopes requested on the authorize redirect */
  scopes: string;
}

export function loadConfig(): Config {
  const port = Number(process.env.PORT ?? 4310);
  return {
    port,
    mock: process.env.MOCK_ANYPOINT === '1',
    anypointBaseUrl: process.env.ANYPOINT_BASE_URL ?? 'https://anypoint.mulesoft.com',
    clientId: process.env.ANYPOINT_CLIENT_ID ?? '',
    clientSecret: process.env.ANYPOINT_CLIENT_SECRET ?? '',
    redirectUri: process.env.ANYPOINT_REDIRECT_URI ?? `http://localhost:5173/api/auth/callback`,
    cookieSecret: process.env.COOKIE_SECRET ?? 'dev-only-cookie-secret-change-me',
    scopes: process.env.ANYPOINT_SCOPES ?? 'profile offline_access',
  };
}
