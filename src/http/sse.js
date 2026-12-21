// Live board updates over Server-Sent Events. Each change event carries only a card id;
// the card is rendered per subscriber (so workstream keys stay visible to owners only).
// A comment line every 25 s keeps proxies (OpenShift router, npmplus) from idling out.
const HEARTBEAT_MS = 25000;

export function createSse({ events, cards }) {
  const clients = new Set();

  events.on('change', ({ type, id }) => {
    for (const client of clients) {
      const card = type === 'upsert' ? cards.view(id, client.userId) : null;
      const payload = card ? { type: 'card.upsert', card } : { type: 'card.delete', id };
      client.res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  });

  const timer = setInterval(() => {
    for (const client of clients) client.res.write(': ping\n\n');
  }, HEARTBEAT_MS);
  timer.unref();

  const route = ['GET', '/api/events', async (req, res, { userId }) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const client = { userId, res };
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
