// Light / Dark / Auto. Auto (follow the phone) is the default until the person chooses, same as the main site.
// The choice is saved on this device (each address, such as auth. and dashboard., keeps its own).
const KEY = 'kx-theme';
const listeners = new Set();

const SHARED_HOST = /(^|\.)kingxtech\.name\.ng$/;
const ok = (t) => (t === 'light' || t === 'dark' || t === 'auto' ? t : '');

// One cookie on .kingxtech.name.ng so the main site, sign-in and the dashboard share the same choice.
function readCookie() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)kx-theme=([a-z]+)/);
    return m ? ok(m[1]) : '';
  } catch { return ''; }
}
function writeCookie(choice) {
  try {
    if (!SHARED_HOST.test(window.location.hostname)) return;
    document.cookie = `kx-theme=${choice}; Domain=.kingxtech.name.ng; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
  } catch { /* cookies blocked: this address still remembers it */ }
}

export function getThemeChoice() {
  // The cookie is shared by every address, so it wins over this address's own copy.
  const shared = readCookie();
  if (shared) return shared;
  try { return ok(window.localStorage.getItem(KEY)) || 'auto'; } catch { return 'auto'; }
}

export function resolvedTheme(choice = getThemeChoice()) {
  if (choice === 'light' || choice === 'dark') return choice;
  try { return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; } catch { return 'dark'; }
}

export function applyTheme(choice = getThemeChoice()) {
  const root = document.documentElement;
  const t = resolvedTheme(choice);
  root.setAttribute('data-theme', t);
  root.style.colorScheme = t;
  const bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', t === 'light' ? '#EEF2FF' : '#09090B');
  listeners.forEach((fn) => fn(choice, t));
}

export function setThemeChoice(choice) {
  writeCookie(choice);
  try {
    window.localStorage.setItem(KEY, choice);
  } catch { /* storage blocked: the choice lasts until the page closes */ }
  applyTheme(choice);
}

export function onThemeChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function initTheme() {
  applyTheme();
  try {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (getThemeChoice() === 'auto') applyTheme('auto');
    });
  } catch { /* old browser */ }
}
