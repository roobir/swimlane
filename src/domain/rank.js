// Fractional indexing for card order: ranks are base-62 strings compared lexicographically,
// and a new rank can always be generated strictly between two neighbours, so moving a card
// updates exactly one row. between(null, null) gives a first rank; between(a, null) sorts
// after a; between(null, b) before b.

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const value = (ch) => {
  const v = DIGITS.indexOf(ch);
  if (v < 0) throw new Error(`Invalid rank character '${ch}'`);
  return v;
};

export function between(lower, upper) {
  const a = lower ?? '';
  let b = upper ?? null;
  if (b !== null && a >= b) throw new Error(`Cannot rank between '${a}' and '${b}': lower must sort before upper`);
  let out = '';
  for (let i = 0; ; i++) {
    const lo = i < a.length ? value(a[i]) : 0;
    const hi = b !== null && i < b.length ? value(b[i]) : BASE;
    if (lo === hi) { out += DIGITS[lo]; continue; }
    const mid = Math.floor((lo + hi) / 2);
    if (mid > lo) return out + DIGITS[mid];
    // lo and hi are adjacent: keep lo here and find a rank after the rest of `a`.
    out += DIGITS[lo];
    b = null;
  }
}

export const isRank = (s) => typeof s === 'string' && s.length > 0 && s.length <= 64
  && [...s].every((c) => DIGITS.includes(c));
