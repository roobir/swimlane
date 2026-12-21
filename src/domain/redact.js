// Server-side redaction applied to every piece of card text before it is validated or
// stored, whichever path it came from (web UI, REST or MCP). It returns the cleaned text
// plus the rule types that fired, so callers can tell the user or model what was removed
// without echoing the removed content back.
//
// Order matters: multi-line blocks first (code, keys), then credentials, then addresses.

const RULES = [
  { type: 'code', re: /```[\s\S]*?(```|$)/g, with: '[code removed]' },
  { type: 'code', re: /`[^`\n]+`/g, with: '[code removed]' },
  { type: 'private-key', re: /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?(-----END [A-Z0-9 ]+-----|$)/g, with: '[key removed]' },
  { type: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@\S*/gi, with: '[url removed]' },
  { type: 'auth-header', re: /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, with: '[credential removed]' },
  { type: 'jwt', re: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, with: '[token removed]' },
  { type: 'token', re: /\b(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|swl_[A-Za-z0-9]{20,}|hmcp_[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,})\b/g, with: '[secret removed]' },
  { type: 'secret-assignment', re: /\b(password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|client[_-]?secret)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, with: '$1$2[removed]' },
  { type: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, with: '[email removed]', optional: 'emails' },
  { type: 'ip', re: /(?<![\w:.])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?|::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?)(?:\/\d{1,3})?(?![\w:.])/gi, with: '[ip removed]' },
  { type: 'ip', re: /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\/\d{1,2})?(?:%\d+)?(?![\w.])/g, with: '[ip removed]' },
  // Long random-looking strings (keys, hashes) that no specific rule caught. Hyphens and
  // underscores are left out on purpose so long slugs like "add-oauth2-login-…" survive.
  { type: 'secret', re: /(?<![\w+/])(?=[A-Za-z0-9+/]*\d)(?=[A-Za-z0-9+/]*[A-Za-z])[A-Za-z0-9+/]{32,}={0,2}/g, with: '[secret removed]' },
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// options: { emails: boolean (default true), domains: ['corp.example', …] }
export function createRedactor({ emails = true, domains = [] } = {}) {
  const rules = RULES.filter((r) => r.optional !== 'emails' || emails);
  if (domains.length) {
    const alt = domains.map((d) => escapeRe(d.replace(/^\.+/, ''))).join('|');
    rules.push({ type: 'internal-host', re: new RegExp(`\\b[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.(${alt})\\b`, 'gi'), with: '[host removed]' });
  }
  return function redact(input) {
    let text = String(input ?? '');
    const fired = new Set();
    for (const rule of rules) {
      rule.re.lastIndex = 0;
      if (rule.re.test(text)) {
        fired.add(rule.type);
        rule.re.lastIndex = 0;
        text = text.replace(rule.re, rule.with);
      }
    }
    return { text, fired: [...fired] };
  };
}
