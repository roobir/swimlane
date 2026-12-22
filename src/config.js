// Every environment variable the server reads, in one place, with defaults.
// loadConfig(overrides) lets tests build a config without touching process.env.
import { randomBytes } from 'node:crypto';

const STAGES = ['backlog', 'exploring', 'building', 'testing', 'blocked', 'done'];

const bool = (v, fallback) => (v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v));
const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// "building=6,testing=4" → { building: 6, testing: 4 }; unknown stages are rejected loudly.
export function parseWipLimits(v) {
  const limits = {};
  for (const pair of list(v)) {
    const [stage, n] = pair.split('=').map((s) => s.trim());
    if (!STAGES.includes(stage) || !(Number(n) > 0)) {
      throw new Error(`WIP_LIMITS: '${pair}' is not <stage>=<positive number> (stages: ${STAGES.join(', ')})`);
    }
    limits[stage] = Number(n);
  }
  return limits;
}

export function loadConfig(overrides = {}) {
  const env = process.env;
  const config = {
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 8080),
    dataDir: env.DATA_DIR ?? '/data',
    webDir: env.WEB_DIR ?? new URL('../web/dist', import.meta.url).pathname,
    publicUrl: (env.PUBLIC_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
    sessionSecret: env.SESSION_SECRET || randomBytes(32).toString('hex'),
    sessionHours: Number(env.SESSION_HOURS ?? 12),
    // Secure cookies follow PUBLIC_URL (https → Secure) unless SECURE_COOKIES says otherwise.
    secureCookies: bool(env.SECURE_COOKIES, !String(env.PUBLIC_URL ?? '').startsWith('http://')),
    oidc: {
      issuer: (env.OIDC_ISSUER ?? '').replace(/\/$/, ''),
      clientId: env.OIDC_CLIENT_ID ?? '',
      clientSecret: env.OIDC_CLIENT_SECRET ?? '',
      scopes: env.OIDC_SCOPES ?? 'openid profile',
    },
    adminUsername: env.ADMIN_USERNAME || 'admin',
    adminPasswordHash: env.ADMIN_PASSWORD_HASH ?? '',
    devLogin: bool(env.DEV_LOGIN, false),
    // Reverse proxies in front of the server: which X-Forwarded-For entry is the real client.
    trustProxyHops: Number(env.TRUST_PROXY_HOPS || 1),
    maxTokenDays: Number(env.MAX_TOKEN_DAYS || 365),
    redactEmails: bool(env.REDACT_EMAILS, true),
    redactDomains: list(env.REDACT_DOMAINS),
    wipLimits: parseWipLimits(env.WIP_LIMITS ?? 'exploring=6,building=6,testing=4'),
    ambientTtlHours: Number(env.AMBIENT_TTL_HOURS ?? 72),
    staleDays: Number(env.STALE_DAYS ?? 3),
    sweepMinutes: Number(env.SWEEP_MINUTES ?? 10),
    ...overrides,
  };
  config.sessionSecretFromEnv = Boolean(env.SESSION_SECRET) || 'sessionSecret' in overrides;
  return config;
}

export { STAGES };
