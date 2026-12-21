// The signed-in engineer's own settings: profile, the MCP pause switch, personal access
// tokens (created/revoked by the owner only) and the privacy statement.
import { privacyStatement } from '../domain/privacy.js';
import { issueToken, listTokens, revokeToken } from '../store/tokens.js';
import { getUser, updateUser } from '../store/users.js';
import { HttpError, readJson, sendJson } from './util.js';

export function createMeRoutes({ db, config }) {
  const statement = privacyStatement({
    ttlHours: config.ambientTtlHours, redactEmails: config.redactEmails, redactDomains: config.redactDomains,
  });

  return [
    ['GET', '/api/me', async (req, res, { userId }) => {
      sendJson(res, 200, { user: getUser(db, userId), mcp_url: `${config.publicUrl}/mcp` });
    }, { session: true }],

    ['PATCH', '/api/me', async (req, res, { userId }) => {
      const { display_name, sync_paused, theme } = await readJson(req);
      if (sync_paused !== undefined && typeof sync_paused !== 'boolean') throw new HttpError(400, 'sync_paused must be true or false');
      sendJson(res, 200, { user: updateUser(db, userId, { display_name, sync_paused, theme }) });
    }, { session: true, write: true }],

    ['GET', '/api/tokens', async (req, res, { userId }) => {
      sendJson(res, 200, { tokens: listTokens(db, userId) });
    }, { session: true }],

    ['POST', '/api/tokens', async (req, res, { userId }) => {
      const { label, expires_in_days } = await readJson(req);
      const days = expires_in_days === undefined ? 90 : Number(expires_in_days);
      if (!(days >= 0 && days <= 365)) throw new HttpError(400, 'expires_in_days must be 0 (never) to 365');
      sendJson(res, 201, issueToken(db, userId, label, days));
    }, { session: true, write: true }],

    ['DELETE', '/api/tokens/:id', async (req, res, { userId, params }) => {
      if (!revokeToken(db, userId, params.id)) throw new HttpError(404, 'Token not found');
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
    }, { session: true, write: true }],

    ['GET', '/api/privacy', async (req, res) => sendJson(res, 200, statement)],
  ];
}
