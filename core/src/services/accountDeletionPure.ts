/** True when the typed text is the account's own email (case and spaces ignored). */
export function confirmationMatches(typed: unknown, email: string | undefined): boolean {
  if (!email || typeof typed !== 'string') return false;
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}
