// Startup checks for settings that would be unsafe or never work. The server refuses to
// start and names every problem, instead of running insecurely or failing at first sign-in.
const MIN_SECRET = 32;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

const isWholeNumber = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

function validPasswordHash(stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/.exec(stored);
  if (!m) return false;
  const [n, r, p] = m.slice(1).map(Number);
  return n > 1 && Number.isInteger(Math.log2(n)) && r > 0 && p > 0;
}

export function configProblems(config) {
  const problems = [];
  if (config.sessionSecretFromEnv && config.sessionSecret.length < MIN_SECRET) {
    problems.push(`SESSION_SECRET is too short: use at least ${MIN_SECRET} random characters (openssl rand -hex 32)`);
  }
  if (!URL.canParse(config.publicUrl)) {
    problems.push(`PUBLIC_URL '${config.publicUrl}' is not a URL (e.g. https://swimlane.example.com)`);
  } else if (config.devLogin && !LOOPBACK.includes(new URL(config.publicUrl).hostname)) {
    problems.push('DEV_LOGIN lets anyone sign in under any name, so it only works with a localhost PUBLIC_URL: remove DEV_LOGIN');
  }
  if (config.adminPasswordHash && !validPasswordHash(config.adminPasswordHash)) {
    problems.push('ADMIN_PASSWORD_HASH is not valid: create it with scripts/hash-password.mjs');
  }
  if (!isWholeNumber(config.maxTokenDays, 1, 3650)) problems.push('MAX_TOKEN_DAYS must be a whole number from 1 to 3650');
  if (!isWholeNumber(config.trustProxyHops, 0, 10)) problems.push('TRUST_PROXY_HOPS must be a whole number from 0 to 10');
  return problems;
}
