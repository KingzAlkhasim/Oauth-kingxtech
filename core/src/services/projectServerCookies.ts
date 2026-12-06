/**
 * Cookies for project servers.
 *
 * All published sites share one host, so a project's cookies must never be readable by another project, and a project
 * must never see (or overwrite) KingxTech's own cookies. Every cookie a project sets is therefore stored under a name
 * that carries the project's own prefix and is limited to that project's path. On the way back in, only cookies with
 * that prefix are forwarded, with the prefix removed, so the project's code sees ordinary cookie names.
 */
const MAX_COOKIES = 10;
const MAX_COOKIE_LENGTH = 4096;
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export const serverBasePath = (projectId: string) => `/api/public/server/${projectId}/`;
export const cookiePrefix = (projectId: string) => `kxp-${projectId.replace(/-/g, '').slice(0, 16)}-`;

/** The Cookie header the project's server receives: only its own cookies, with the prefix removed. */
export function requestCookieHeader(raw: string | string[] | undefined, projectId: string): string | undefined {
  const header = Array.isArray(raw) ? raw.join('; ') : raw;
  if (!header) return undefined;
  const prefix = cookiePrefix(projectId);
  const kept: string[] = [];
  for (const part of header.split(';')) {
    const pair = part.trim();
    if (!pair.startsWith(prefix)) continue;
    const rest = pair.slice(prefix.length);
    const eq = rest.indexOf('=');
    if (eq < 1 || !TOKEN.test(rest.slice(0, eq))) continue;
    kept.push(rest);
    if (kept.length >= 20) break;
  }
  const out = kept.join('; ');
  return out && out.length <= MAX_COOKIE_LENGTH * 2 ? out : undefined;
}

/** Turns the project's Set-Cookie headers into safe ones for the visitor's browser. */
export function rewriteSetCookies(setCookies: string[], projectId: string): string[] {
  const out: string[] = [];
  for (const line of setCookies) {
    if (out.length >= MAX_COOKIES) break;
    if (!line || line.length > MAX_COOKIE_LENGTH || /[\r\n\u0000]/.test(line)) continue;
    const [pair, ...attrs] = line.split(';');
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!TOKEN.test(name)) continue;
    const kept = [`${cookiePrefix(projectId)}${name}=${value}`];
    let sameSite = 'Lax';
    for (const attr of attrs) {
      const [rawKey, ...rawVal] = attr.trim().split('=');
      const key = rawKey.toLowerCase();
      const val = rawVal.join('=').trim();
      if (key === 'httponly') kept.push('HttpOnly');
      else if ((key === 'max-age' && /^-?\d+$/.test(val)) || (key === 'expires' && /^[A-Za-z0-9,: -]+$/.test(val))) kept.push(`${rawKey.trim()}=${val}`);
      else if (key === 'samesite' && val.toLowerCase() === 'strict') sameSite = 'Strict';
      // Domain, Path, Secure, Partitioned, Priority and anything else are replaced by our own values below.
    }
    kept.push(`Path=${serverBasePath(projectId)}`, 'Secure', `SameSite=${sameSite}`);
    out.push(kept.join('; '));
  }
  return out;
}
