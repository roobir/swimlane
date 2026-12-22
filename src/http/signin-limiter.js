// Failed-attempt limiter for the break-glass sign-in form, kept in memory. One client gets
// 5 failures per 15 minutes. When there are many failures overall (someone guessing from
// several addresses) every client gets a single failure instead: guessing slows down, but a
// client that has not failed yet can still sign in, so an attacker cannot lock out the
// real administrator during an identity-provider outage.
const PER_CLIENT = 5;
const PER_CLIENT_UNDER_ATTACK = 1;
const ATTACK_THRESHOLD = 50;
const WINDOW_MS = 15 * 60 * 1000;

export function createSigninLimiter({ clock = Date.now } = {}) {
  const failures = new Map(); // client → { count, since }
  let total = { count: 0, since: clock() };

  const forgetOld = () => {
    const at = clock();
    if (at - total.since > WINDOW_MS) total = { count: 0, since: at };
    for (const [client, f] of failures) if (at - f.since > WINDOW_MS) failures.delete(client);
  };

  return {
    blocked(client) {
      forgetOld();
      const allowed = total.count >= ATTACK_THRESHOLD ? PER_CLIENT_UNDER_ATTACK : PER_CLIENT;
      return (failures.get(client)?.count ?? 0) >= allowed;
    },
    fail(client) {
      const f = failures.get(client) ?? { count: 0, since: clock() };
      failures.set(client, { ...f, count: f.count + 1 });
      total.count += 1;
    },
    succeed: (client) => failures.delete(client),
  };
}

// The client's address. Proxies append the address they saw to X-Forwarded-For, so only the
// last `hops` entries can be believed; anything before them was sent by the client itself.
export function clientAddress(req, hops) {
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const forwarded = hops > 0 && chain.length >= hops ? chain[chain.length - hops] : '';
  return forwarded || req.socket.remoteAddress || '?';
}
