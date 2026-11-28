// The ONE place that holds the product names and addresses the app shows or links to.
// Renaming the product (see docs/RENAME.md) starts here. Do not type a product name or
// address into a page, email or message: import BRAND instead.
//
// Not covered on purpose: database tables, function names, environment variable keys and
// browser storage keys. They are internal and renaming them would break existing accounts.

const env = import.meta.env || {};

// The domain every product address hangs off. Change it here (or set VITE_BRAND_ROOT_DOMAIN) when a new domain is ready.
const ROOT_DOMAIN = (env.VITE_BRAND_ROOT_DOMAIN || 'kingxtech.name.ng').replace(/^\.+|\.+$/g, '');

export const BRAND = Object.freeze({
  // Names
  name: 'KingxTech', // the company / platform
  assistant: 'K-XpertAI', // the AI builder
  cloud: 'KX Cloud', // hosting, domains, publishing
  ide: 'SynthCode IDE', // the code editor (unchanged by the planned rebrand)
  offlineAi: 'NeuroCore', // the offline Android assistant
  agents: 'AltroBots', // the Android AI workforce app
  place: 'Kaduna, Nigeria',

  // Addresses
  rootDomain: ROOT_DOMAIN,
  hosts: Object.freeze({
    root: ROOT_DOMAIN,
    auth: `auth.${ROOT_DOMAIN}`, // sign-in and the dashboard
    site: `site.${ROOT_DOMAIN}`, // published sites and the connector
    assistant: `kxpertai.${ROOT_DOMAIN}`,
    ide: `synthcode.${ROOT_DOMAIN}`,
    gateway: `proxy.${ROOT_DOMAIN}`,
  }),
  supportEmail: `hello@${ROOT_DOMAIN}`,
  noReplyEmail: `noreply@${ROOT_DOMAIN}`,
});

/** https origin for one of BRAND.hosts, e.g. origin('auth') -> https://auth.example.com */
export const origin = (hostKey) => `https://${BRAND.hosts[hostKey]}`;

/** "KingxTech <noreply@...>" style sender, for places that need one. */
export const fromAddress = () => `${BRAND.name} <${BRAND.noReplyEmail}>`;
