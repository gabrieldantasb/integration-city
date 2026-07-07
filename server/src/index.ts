import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { loadConfig } from './config.js';
import { SessionStore } from './sessions.js';
import { MockSource } from './anypoint/mock.js';
import { LiveSource } from './anypoint/live.js';
import { registerApiRoutes } from './routes.js';
import { registerAuthRoutes, sessionIdFromCookies } from './auth.js';

const config = loadConfig();
const app = Fastify({ logger: { level: 'info' } });

await app.register(cookie, { secret: config.cookieSecret });

const sessions = new SessionStore();
const source = config.mock ? new MockSource() : new LiveSource(config, sessions);

registerAuthRoutes(app, config, sessions);
await registerApiRoutes(app, {
  config,
  source,
  getSessionId: (cookies) => sessionIdFromCookies((v) => app.unsignCookie(v), cookies),
});

// Map thrown HttpError-style errors to their status codes instead of 500s
app.setErrorHandler((err, _req, reply) => {
  const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
  if (statusCode >= 500) app.log.error(err);
  reply.code(statusCode).send({
    error: statusCode === 401 ? 'unauthenticated' : 'upstream_error',
    message: (err as Error).message,
    statusCode,
  });
});

app
  .listen({ port: config.port, host: '127.0.0.1' })
  .then(() => {
    app.log.info(`Integration City server up (mock=${config.mock})`);
  })
  .catch((err: Error) => {
    app.log.error(err);
    process.exit(1);
  });
