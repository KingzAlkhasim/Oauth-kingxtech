// Light / Dark / Auto. Dark is the default until the person chooses. "auto" follows the phone.
// The choice is saved on this device (each address, such as auth. and dashboard., keeps its own).
const KEY = 'kx-theme';
const listeners = new Set();

export function getThemeChoice() {
  try {
    const t = window.localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' || t === 'auto' ? t : 'dark';
  } catch { return 'dark'; }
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
