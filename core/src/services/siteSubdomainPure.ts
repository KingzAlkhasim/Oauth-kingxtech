/** Vercel answers 409 when the domain is already attached to this project: that counts as done. */
export function isAlreadyOnProject(status: number, body: any): boolean {
  if (status !== 409) return false;
  const code = String(body?.error?.code || body?.code || '');
  const message = String(body?.error?.message || body?.message || '').toLowerCase();
  return code === 'domain_already_in_use' && /already (added|in use) (to|by) (this|the same) project|already.*this project/.test(message)
    || code === 'domain_already_exists';
}
