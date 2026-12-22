// Server-side redaction applied to every piece of card text before it is validated or
// stored, whichever path it came from (web UI, REST or MCP). It returns the cleaned text
// plus the rule types that fired, so callers can tell the user or model what was removed
// without echoing the removed content back.
//
// Order matters: multi-line blocks first (code, keys), then credentials, then addresses.

// Payment card numbers pass the Luhn checksum; most other digit runs do not.
function isCardNumber(match) {
  const digits = match.replace(/\D/g, '').split('').reverse().map(Number);
  return digits.reduce((sum, d, i) => sum + (i % 2 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : d), 0) % 10 === 0;
}

// IBANs pass the ISO 7064 mod-97 check.
function isIban(match) {
  const s = match.replace(/ /g, '');
  if (s.length < 15 || s.length > 34) return false;
  const digits = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return [...digits].reduce((rest, d) => (rest * 10 + Number(d)) % 97, 0) === 1;
}

// The IBAN pattern can run into the capitalised words after it: drop words until it checks.
function replaceIban(match) {
  const words = match.split(' ');
  for (let n = words.length; n > 0; n--) {
    if (isIban(words.slice(0, n).join(' '))) return ['[iban removed]', ...words.slice(n)].join(' ');
  }
  return match;
}

const RULES = [
  { type: 'code', re: /```[\s\S]*?(```|$)/g, with: '[code removed]' },
  { type: 'code', re: /`[^`\n]+`/g, with: '[code removed]' },
  { type: 'private-key', re: /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?(-----END [A-Z0-9 ]+-----|$)/g, with: '[key removed]' },
  { type: 'url-credentials', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@\S*/gi, with: '[url removed]' },
  { type: 'auth-header', re: /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, with: '[credential removed]' },
  { type: 'jwt', re: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, with: '[token removed]' },
  { type: 'token', re: /\b(A[KS]IA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gl[a-z]{2,5}-[A-Za-z0-9_-]{20,}|hv[sbr]\.[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{30,}|AIza[A-Za-z0-9_-]{30,}|[rs]k_(?:live|test)_[A-Za-z0-9]{16,}|xox[a-z]-[A-Za-z0-9-]{10,}|swl_[A-Za-z0-9]{20,}|hmcp_[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,})\b/g, with: '[secret removed]' },
  // Also inside longer names: db_password=, AWS_SECRET_ACCESS_KEY=, clientSecret:.
  { type: 'secret-assignment', re: /(?<![A-Za-z0-9_-])([A-Za-z0-9_-]*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)\d*(?:_[A-Za-z0-9]+)*)(\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, with: '$1$2[removed]' },
  { type: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, with: '[email removed]', optional: 'emails' },
  { type: 'ip', re: /(?<![\w:.])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?|::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?)(?:\/\d{1,3})?(?!\w|:[\w:]|\.\w)/gi, with: '[ip removed]' },
  { type: 'ip', re: /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\/\d{1,2})?(?:%\d+)?(?!\w|\.\w)/g, with: '[ip removed]' },
  { type: 'iban', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, with: replaceIban },
  { type: 'card-number', re: /(?<![\w-])(?:[2-6]\d{12,18}|[2-6]\d{3}([ -])\d{4}\1\d{4}\1\d{4}(?:\1\d{1,3})?|3[47]\d{2}([ -])\d{6}\2\d{5})(?![\w-])/g, with: (match) => (isCardNumber(match) ? '[card number removed]' : match) },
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
      const next = text.replace(rule.re, rule.with);
      if (next !== text) fired.add(rule.type);
      text = next;
    }
    return { text, fired: [...fired] };
  };
}
