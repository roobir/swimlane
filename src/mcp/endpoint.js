// POST /mcp — Streamable HTTP, stateless, JSON responses. Order of checks: Origin (a
// browser-sent Origin must be Swimlane's own: DNS-rebinding protection from the MCP
// transport spec; Claude Code and other CLI clients send none), then the Bearer token →
// user id, then the request itself. Tool arguments are never logged.
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { readBody } from '../http/util.js';
import { verifyToken } from '../store/tokens.js';
import { getUser } from '../store/users.js';
import { buildMcpServer } from './tools.js';

const MAX_BODY = 64 * 1024;

const rpcError = (res, status, message, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
};

export function createMcpHandler({ db, cards, config, log, version }) {
  const ownOrigin = new URL(config.publicUrl).origin;

  return async function handleMcp(req, res) {
    const origin = req.headers.origin;
    if (origin && origin !== ownOrigin) return rpcError(res, 403, 'Origin not allowed');
    const header = String(req.headers.authorization ?? '');
    const userId = verifyToken(db, header.startsWith('Bearer ') ? header.slice(7).trim() : '', config.maxTokenDays);
    if (!userId) return rpcError(res, 401, 'Missing, invalid or expired access token', { 'WWW-Authenticate': 'Bearer realm="swimlane"' });
    if (req.method !== 'POST') return rpcError(res, 405, 'This MCP endpoint is stateless: use POST', { Allow: 'POST' });

    let body;
    try {
      body = await readBody(req, MAX_BODY);
    } catch (e) {
      return rpcError(res, e.status ?? 400, e.message);
    }
    req.auth = { token: 'redacted', clientId: 'swimlane-pat', scopes: [], extra: { userId } };
    const server = buildMcpServer({ cards, getUser: (id) => getUser(db, id), version });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      log.error('mcp request failed', { error: e.message });
      if (!res.headersSent) rpcError(res, 500, 'Internal server error');
    }
  };
}
