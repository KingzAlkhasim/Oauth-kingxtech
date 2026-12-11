// "Describe your website" on kingxtech.name.ng sends visitors to sign-up with ?idea=...
// We keep the idea for a short while, carry it across the sign-up / sign-in hosts,
// and finally drop it into the K-XpertAI box so the visitor does not type it twice.
// It is only ever prefilled, never sent automatically: anyone can craft a link with ?idea=.

const KEY = 'kx_pending_idea';
const MAX_AGE_MS = 2 * 60 * 60 * 1000; // two hours is plenty for sign-up and email confirmation
export const IDEA_MAX = 400;

export function cleanIdea(value) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, IDEA_MAX);
}

export function saveIdea(value, now = Date.now()) {
  const idea = cleanIdea(value);
  if (!idea) return false;
  try { window.localStorage.setItem(KEY, JSON.stringify({ idea, at: now })); return true; } catch { return false; }
}

export function readIdea(now = Date.now()) {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return '';
    const { idea, at } = JSON.parse(raw);
    if (typeof at !== 'number' || now - at > MAX_AGE_MS) { window.localStorage.removeItem(KEY); return ''; }
    return cleanIdea(idea);
  } catch { return ''; }
}

export function clearIdea() {
  try { window.localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

/** Reads ?idea= from the address bar, remembers it, and removes it from the visible URL. */
export function rememberIdeaFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('idea')) return;
    const saved = saveIdea(url.searchParams.get('idea'));
    if (saved) {
      url.searchParams.delete('idea');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
  } catch { /* ignore */ }
}

/** Takes the remembered idea (and forgets it). Used once, when the signed-in app opens. */
export function takeIdea() {
  const idea = readIdea();
  clearIdea();
  return idea;
}
