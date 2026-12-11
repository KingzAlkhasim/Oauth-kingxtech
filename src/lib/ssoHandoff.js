import { supabase } from './supabase';
import { safeSsoTarget } from './safeRedirect';
import { DASHBOARD_HOST } from './hosts';
import { readIdea, clearIdea } from './pendingIdea';

/**
 * Redirects the browser to another KingxTech product, handing off the current
 * Supabase session via the URL fragment (never sent to servers, same pattern
 * Supabase itself uses for magic-link / OAuth implicit flow).
 *
 * `target` is whatever the `redirect` query param carries — usually just a
 * host (e.g. "synthcode.kingxtech.name.ng") but a host+path also works.
 *
 * The receiving app must call `completeSsoHandoff()` (see
 * public/sso-client-kit/kingxtech-sso.js) on load to pick the tokens up and
 * turn them into its own local session.
 */
export async function redirectWithSession(target) {
  const safeTarget = safeSsoTarget(target);
  if (!safeTarget) return;

  const { data } = await supabase.auth.getSession();
  const session = data.session;

  const url = new URL(safeTarget);
  // The dashboard is another origin, so the remembered idea has to travel in the address.
  if (url.hostname === DASHBOARD_HOST) {
    const idea = readIdea();
    if (idea) { url.searchParams.set('idea', idea); clearIdea(); }
  }
  if (session) {
    url.hash =
      `access_token=${session.access_token}` +
      `&refresh_token=${session.refresh_token}` +
      `&expires_in=${session.expires_in}` +
      `&token_type=bearer`;
  }
  // The dashboard becomes the one place that holds (and refreshes) the session.
  // Drop this origin's copy: two origins refreshing the same rotating refresh
  // token would make Supabase treat one of them as a replay and end the session.
  if (session && url.hostname === DASHBOARD_HOST) {
    try {
      Object.keys(window.localStorage)
        .filter((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
        .forEach((k) => window.localStorage.removeItem(k));
    } catch { /* storage unavailable */ }
  }
  window.location.href = url.toString();
}
