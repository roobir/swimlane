// Test helpers: start the real app on a random port with an in-memory database and dev
// login, sign in as a named engineer (returns a fetch wrapper with that session), and make
// raw JSON-RPC calls to the MCP endpoint with a bearer token.
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/log.js';

export async function startTestApp(overrides = {}) {
  const config = loadConfig({
    host: '127.0.0.1', port: 0, dataDir: ':memory:', webDir: '/nonexistent', devLogin: true,
    secureCookies: false, sessionSecret: 'test-secret', oidc: { issuer: '', clientId: '', clientSecret: '', scopes: 'openid' },
    redactEmails: true, redactDomains: [], sweepMinutes: 60, ...overrides,
  });
  const app = createApp({ ...config, publicUrl: 'http://127.0.0.1' }, createLogger({ quiet: true }));
  const { port } = await app.start();
  const base = `http://127.0.0.1:${port}`;
  return { app, base, stop: () => app.stop() };
}

export async function signIn(base, name) {
  const res = await fetch(`${base}/auth/dev`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ name }),
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error(`dev sign-in failed: HTTP ${res.status}`);
  const api = (path, { method = 'GET', body, headers = {} } = {}) => fetch(`${base}${path}`, {
    method,
    redirect: 'manual',
    headers: { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = async (path, opts) => {
    const r = await api(path, opts);
    return { status: r.status, body: r.status === 204 ? null : await r.json() };
  };
  const me = (await json('/api/me')).body.user;
  const token = (await json('/api/tokens', { method: 'POST', body: { label: 'test' } })).body.token;
  return { api, json, me, token };
}

let rpcId = 0;
export async function mcpCall(base, token, name, args = {}, headers = {}) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
  });
  const body = await res.json();
  return { status: res.status, body, text: body.result?.content?.[0]?.text ?? body.error?.message ?? '', isError: Boolean(body.result?.isError) };
}
