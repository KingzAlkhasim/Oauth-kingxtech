// Per-project published-site addresses: https://<slug>.site.kingxtech.name.ng/
// Pure helpers (no env imports) so they are easy to test.

export const SITE_BASE_HOST = 'site.kingxtech.name.ng';

const SUFFIX = `.${SITE_BASE_HOST}`;
// One DNS label: lowercase letters, digits and inner hyphens, at most 63 characters.
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Names that must never be treated as a project even if someone owns the slug.
const RESERVED = new Set(['www', 'api', 'admin', 'auth', 'dashboard', 'mail', 'proxy', 'static', 'assets']);

/** `my-shop.site.kingxtech.name.ng` -> `my-shop`. Anything else -> null. */
export function slugFromSiteHost(host: string | undefined | null): string | null {
  if (!host) return null;
  const h = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!h.endsWith(SUFFIX)) return null;
  const label = h.slice(0, -SUFFIX.length);
  if (!LABEL.test(label) || RESERVED.has(label)) return null;
  return label;
}

/** The address to show users for a published project. */
export function publishedSiteUrl(slug: string, subdomains: boolean): string {
  return subdomains && LABEL.test(slug) && !RESERVED.has(slug)
    ? `https://${slug}${SUFFIX}/`
    : `https://${SITE_BASE_HOST}/${slug}/`;
}
