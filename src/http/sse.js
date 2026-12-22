// Live board updates over Server-Sent Events. Each change event carries only a card id;
// the card is rendered per subscriber (so workstream keys stay visible to owners only).
// A comment line every 25 s keeps proxies (OpenShift router, npmplus) from idling out.
//
// A stream lives no longer than the session that opened it: before every message and heartbeat
// the session is checked again, and signed-out or expired clients are closed. Clients that
// stop reading are dropped instead of buffering without limit.
const HEARTBEAT_MS = 25000;
const MAX_BUFFERED = 1024 * 1024;

export function createSse({ events, cards, isLive, heartbeatMs = HEARTBEAT_MS }) {
  const clients = new Set();

  // Returns the clients that may still receive data and closes the others.
  const liveClients = () => [...clients].filter((client) => {
    const slow = client.res.writableLength > MAX_BUFFERED;
    if (!slow && isLive(client.session)) return true;
    clients.delete(client);
    if (slow) client.res.destroy(); else client.res.end();
    return false;
  });

  events.on('change', ({ type, id }) => {
    for (const client of liveClients()) {
      const card = type === 'upsert' ? cards.view(id, client.userId) : null;
      const payload = card ? { type: 'card.upsert', card } : { type: 'card.delete', id };
      client.res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  });

  const timer = setInterval(() => {
    for (const client of liveClients()) client.res.write(': ping\n\n');
  }, heartbeatMs);
  timer.unref();

  const route = ['GET', '/api/events', async (req, res, { userId, session }) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const client = { userId, session, res };
    clients.add(client);
    req.on('close', () => clients.delete(client));
  }, { session: true }];

  // On shutdown: tell browsers to reconnect (to another pod or after restart) and close.
  const close = () => {
    clearInterval(timer);
    for (const client of clients) {
      client.res.write('event: bye\ndata: {}\n\n');
      client.res.end();
    }
    clients.clear();
  };

  return { route, close, count: () => clients.size };
}
