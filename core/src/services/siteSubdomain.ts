import { env } from '../config/env';
import { slugFromSiteHost, SITE_BASE_HOST } from './siteHost';
import { isAlreadyOnProject } from './siteSubdomainPure';

const VERCEL_PROJECT = 'neurocore';
const VERCEL_API = 'https://api.vercel.com';

/**
 * Registers <slug>.site.kingxtech.name.ng with Vercel so it gets its own certificate
 * (Vercel cannot issue a wildcard certificate while DNS is hosted elsewhere).
 * Best effort: publishing never fails because of this, and the old
 * site.kingxtech.name.ng/<slug>/ address works either way.
 */
export async function ensureSiteSubdomain(slug: string): Promise<'added' | 'exists' | 'skipped' | 'failed'> {
  if (!env.SITE_SUBDOMAINS || !env.VERCEL_TOKEN || !env.VERCEL_TEAM_ID) return 'skipped';
  const name = `${slug}.${SITE_BASE_HOST}`;
  // Only ever register a name that is a valid, non-reserved project label.
  if (slugFromSiteHost(name) !== slug) return 'skipped';
  try {
    const url = new URL(`${VERCEL_API}/v10/projects/${VERCEL_PROJECT}/domains`);
    url.searchParams.set('teamId', env.VERCEL_TEAM_ID);
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (response.ok) return 'added';
    const body = await response.json().catch(() => null);
    if (isAlreadyOnProject(response.status, body)) return 'exists';
    console.warn(`Site subdomain registration failed for ${name}: HTTP ${response.status}`);
    return 'failed';
  } catch (error) {
    console.warn('Site subdomain registration error:', error instanceof Error ? error.message : error);
    return 'failed';
  }
}
