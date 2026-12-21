// Board and card REST API used by the web UI. Every route needs a signed-in session;
// every write is same-origin only (checked by the router) and owner-scoped in the store.
import { STAGES } from '../domain/fields.js';
import { listUsers } from '../store/users.js';
import { readJson, sendJson } from './util.js';

export function createApiRoutes({ db, cards, config }) {
  const reply = (res, status) => (result) => sendJson(res, status, result);

  return [
    ['GET', '/api/board', async (req, res, { userId }) => {
      sendJson(res, 200, {
        me: userId,
        stages: STAGES,
        wip_limits: config.wipLimits,
        stale_days: config.staleDays,
        users: listUsers(db).map(({ id, display_name }) => ({ id, display_name })),
        cards: cards.board(userId),
      });
    }, { session: true }],

    ['POST', '/api/cards', async (req, res, { userId }) => {
      const body = await readJson(req);
      reply(res, 201)(cards.createTeam(userId, pick(body, ['title', 'summary', 'stage', 'blocker_note', 'timebox_date', 'expected_output'])));
    }, { session: true, write: true }],

    ['PATCH', '/api/cards/:id', async (req, res, { userId, params }) => {
      const body = await readJson(req);
      reply(res, 200)(cards.edit(userId, params.id, pick(body, ['title', 'summary', 'stage', 'blocker_note', 'timebox_date', 'expected_output', 'outcome'])));
    }, { session: true, write: true }],

    ['POST', '/api/cards/:id/move', async (req, res, { userId, params }) => {
      reply(res, 200)(cards.move(userId, params.id, await readJson(req)));
    }, { session: true, write: true }],

    ['POST', '/api/cards/:id/pin', async (req, res, { userId, params }) => {
      const { pinned } = await readJson(req);
      reply(res, 200)(cards.pin(userId, params.id, pinned));
    }, { session: true, write: true }],

    ['POST', '/api/cards/:id/promote', async (req, res, { userId, params }) => {
      reply(res, 200)(cards.promote(userId, params.id));
    }, { session: true, write: true }],

    ['DELETE', '/api/cards/:id', async (req, res, { userId, params }) => {
      cards.remove(userId, params.id);
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
    }, { session: true, write: true }],
  ];
}

// Only known fields pass through; anything else in the body (owner_id, origin, …) is ignored.
function pick(body, keys) {
  return Object.fromEntries(keys.filter((k) => body?.[k] !== undefined).map((k) => [k, body[k]]));
}
