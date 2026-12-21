// Colour theme: "system" follows the OS, "light"/"dark" force it. The choice is stored per
// user on the server (PATCH /api/me) and cached in localStorage so the first paint already
// has the right colours, also on the sign-in screen.
export type Theme = 'system' | 'light' | 'dark';

const KEY = 'swimlane.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
let current: Theme = 'system';

function paint() {
  const dark = current === 'dark' || (current === 'system' && media.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

media.addEventListener('change', () => { if (current === 'system') paint(); });

export function applyTheme(theme: Theme) {
  current = theme;
  localStorage.setItem(KEY, theme);
  paint();
}

export const cachedTheme = (): Theme => {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
};

export const NEXT_THEME: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
export const THEME_LABEL: Record<Theme, string> = { system: 'Theme: system', light: 'Theme: light', dark: 'Theme: dark' };
