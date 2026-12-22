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
      const { display_name, sync_paused, theme, density } = await readJson(req);
      if (display_name !== undefined) throw new HttpError(400, 'Your name comes from the identity provider; change it there');
      if (sync_paused !== undefined && typeof sync_paused !== 'boolean') throw new HttpError(400, 'sync_paused must be true or false');
      sendJson(res, 200, { user: updateUser(db, userId, { sync_paused, theme, density }) });
    }, { session: true, write: true }],

    ['GET', '/api/tokens', async (req, res, { userId }) => {
      sendJson(res, 200, { tokens: listTokens(db, userId, config.maxTokenDays), max_days: config.maxTokenDays });
    }, { session: true }],

    ['POST', '/api/tokens', async (req, res, { userId }) => {
      const { label, expires_in_days } = await readJson(req);
      const days = expires_in_days ?? Math.min(90, config.maxTokenDays);
      if (!Number.isInteger(days) || days < 1 || days > config.maxTokenDays) {
        throw new HttpError(400, `expires_in_days must be a whole number from 1 to ${config.maxTokenDays}`);
      }
      sendJson(res, 201, issueToken(db, userId, label, days, config.maxTokenDays));
    }, { session: true, write: true }],

    ['DELETE', '/api/tokens/:id', async (req, res, { userId, params }) => {
      if (!revokeToken(db, userId, params.id)) throw new HttpError(404, 'Token not found');
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
    }, { session: true, write: true }],

    ['GET', '/api/privacy', async (req, res) => sendJson(res, 200, statement)],
  ];
}
