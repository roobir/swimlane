// Wires the app together: storage, redaction, card service, routes, MCP endpoint, SSE,
// static UI, health probes and the ambient-card expiry sweeper. A small table router
// enforces the two cross-cutting rules: session required, and same-origin for writes.
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { createCardService } from './domain/cards.js';
import { createRedactor } from './domain/redact.js';
import { openDb } from './store/db.js';
import { sessionEpoch } from './store/users.js';
import { createAdminRoutes } from './http/auth-admin.js';
import { createApiRoutes } from './http/api-routes.js';
import { createAuthRoutes } from './http/auth-routes.js';
import { createMeRoutes } from './http/me-routes.js';
import { createOidcClient } from './http/oidc-client.js';
import { createSigner } from './http/session.js';
import { createSse } from './http/sse.js';
import { createStatic } from './http/static.js';
import { HttpError, isSameOrigin, sendJson } from './http/util.js';
import { accessLog } from './log.js';
import { createMcpHandler } from './mcp/endpoint.js';

const VERSION = '0.2.0';

const compile = ([method, pattern, handler, opts = {}]) => ({
  method, handler, opts,
  re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
});

export function createApp(config, log) {
  const db = openDb(config.dataDir);
  const events = new EventEmitter();
  events.setMaxListeners(0);
  const redact = createRedactor({ emails: config.redactEmails, domains: config.redactDomains });
  const cards = createCardService({ db, redact, events, ttlHours: config.ambientTtlHours });
  const signer = createSigner(config);
  const isLive = (session) => session.exp > Date.now() && sessionEpoch(db, session.uid) === session.ep;
  const sse = createSse({ events, cards, isLive });
  const oidc = createOidcClient(config);
  const serveStatic = createStatic(config.webDir);
  const mcp = createMcpHandler({ db, cards, config, log, version: VERSION });

  const routes = [
    ['GET', '/healthz', async (req, res) => sendJson(res, 200, { status: 'ok', version: VERSION })],
    ['GET', '/readyz', async (req, res) => {
      db.prepare('SELECT 1').get();
      sendJson(res, 200, { status: 'ready' });
    }],
    // Which sign-in methods the UI should offer (public, no secrets).
    ['GET', '/api/auth-options', async (req, res) => sendJson(res, 200, {
      sso: oidc.enabled, admin: Boolean(config.adminPasswordHash), dev: config.devLogin,
    })],
    ...createAuthRoutes({ db, oidc, signer, config, log }),
    ...createAdminRoutes({ db, signer, config, log }),
    ...createApiRoutes({ db, cards, config }),
    ...createMeRoutes({ db, config }),
    sse.route,
  ].map(compile);

  async function handle(req, res) {
    const url = URL.parse(req.url, 'http://local');
    if (!url) throw new HttpError(400, 'Invalid URL');
    if (url.pathname === '/mcp') return mcp(req, res);
    const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!route) {
      const reserved = url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/');
      if ((req.method === 'GET' || req.method === 'HEAD') && !reserved) return serveStatic(req, res, url.pathname);
      throw new HttpError(reserved ? 404 : 405, 'Not found');
    }
    const ctx = { query: url.searchParams, params: url.pathname.match(route.re).groups ?? {}, userId: null, session: null };
    if (route.opts.session) {
      const session = signer.sessionFrom(req);
      if (!session?.uid || !isLive(session)) throw new HttpError(401, 'Not signed in');
      Object.assign(ctx, { userId: session.uid, session });
    }
    if (route.opts.write && !isSameOrigin(req, config.publicUrl)) throw new HttpError(403, 'Cross-site request refused');
    await route.handler(req, res, ctx);
  }

  const server = http.createServer(async (req, res) => {
    const started = performance.now();
    res.on('finish', () => accessLog(log, req, res, started));
    try {
      await handle(req, res);
    } catch (e) {
      const status = e.status ?? 500;
      if (status >= 500) log.error('request failed', { path: req.url.split('?')[0], error: e.message });
      if (!res.headersSent) sendJson(res, status, { error: status >= 500 ? 'Internal server error' : e.message });
      else res.end();
    }
  });

  let sweeper = null;
  const sweep = () => {
    try {
      const removed = cards.sweep();
      if (removed) log.info('expired ambient cards deleted', { count: removed });
    } catch (e) {
      log.error('expiry sweep failed', { error: e.message });
    }
  };

  return {
    db,
    start: () => new Promise((resolve) => {
      server.listen(config.port, config.host, () => resolve(server.address()));
      sweep();
      sweeper = setInterval(sweep, config.sweepMinutes * 60000);
      sweeper.unref();
    }),
    stop: () => new Promise((resolve) => {
      clearInterval(sweeper);
      sse.close();
      server.close(() => { db.close(); resolve(); });
      server.closeIdleConnections();
      setTimeout(() => server.closeAllConnections(), 15000).unref();
    }),
  };
}
