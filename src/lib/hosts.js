// Host-aware routing between auth.kingxtech.name.ng (sign in / sign up) and
// dashboard.kingxtech.name.ng (the signed-in app). Both hostnames are served by
// the same deployment. The split stays OFF until VITE_DASHBOARD_ENABLED=true,
// so the code can ship before the dashboard domain's DNS exists.

export const AUTH_HOST = 'auth.kingxtech.name.ng';
export const DASHBOARD_HOST = 'dashboard.kingxtech.name.ng';
export const AUTH_ORIGIN = `https://${AUTH_HOST}`;
export const DASHBOARD_ORIGIN = `https://${DASHBOARD_HOST}`;

export const dashboardEnabled = import.meta.env.VITE_DASHBOARD_ENABLED === 'true';

const DASHBOARD_PREFIXES = [
  '/welcome', '/projects', '/console', '/billing', '/usage', '/domains',
  '/account', '/kxpert', '/admin', '/settings', '/sessions', '/activity', '/store',
];
const AUTH_PAGES = ['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/2fa', '/confirmed', '/oauth'];

const matches = (list, path) => list.some((p) => path === p || path.startsWith(`${p}/`));

export const isDashboardPath = (path) => matches(DASHBOARD_PREFIXES, path);
export const isAuthPage = (path) => matches(AUTH_PAGES, path);

export const onAuthHost = () => window.location.hostname === AUTH_HOST;
export const onDashboardHost = () => window.location.hostname === DASHBOARD_HOST;

/** What to do for the current URL: 'dashboard' (hand off), 'auth' (send to sign-in), 'root' or null. */
export function hostAction(pathname) {
  if (!dashboardEnabled) return null;
  // Connecting an AI app (Claude, ChatGPT) must finish on the sign-in host: Supabase's OAuth server
  // only accepts the approval request from its Site URL origin, not from the dashboard host.
  if (onAuthHost() && pathname === '/welcome'
      && (new URLSearchParams(window.location.search).get('redirect') || '').startsWith('/oauth/consent')) return null;
  if (onAuthHost() && isDashboardPath(pathname)) return 'dashboard';
  if (onDashboardHost() && isAuthPage(pathname)) return 'auth';
  if (onDashboardHost() && pathname === '/') return 'root';
  return null;
}
