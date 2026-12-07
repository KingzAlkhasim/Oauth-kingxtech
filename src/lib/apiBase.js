// Single API origin for the KingxTech frontend.
// Production should point this at the Vercel-hosted KX-NeuroCore service.
// Keep this as a Vite public value only: it must NEVER contain API secrets.
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Public site origin for browser-facing previews and published sites.
export const PUBLIC_SITE_BASE = (
  import.meta.env.VITE_PUBLIC_SITE_BASE_URL || 'https://site.kingxtech.name.ng'
).replace(/\/+$/, '');

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export function siteUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${PUBLIC_SITE_BASE}${normalized}`;
}

// Address of a published project. With VITE_SITE_SUBDOMAINS=true each project gets its own
// <slug>.site.kingxtech.name.ng origin; otherwise the older site.kingxtech.name.ng/<slug>/ path.
export function publishedSiteUrl(slug) {
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug || '') && !['www', 'api', 'admin', 'auth', 'dashboard', 'mail', 'proxy', 'static', 'assets'].includes(slug);
  if (import.meta.env.VITE_SITE_SUBDOMAINS === 'true' && label) return `https://${slug}.site.kingxtech.name.ng/`;
  return siteUrl(`/${slug}/`);
}
