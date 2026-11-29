import { supabase } from './supabase';
import { apiUrl } from './apiBase';
import { TERMS_VERSION } from './terms';

// Own suspension row (RLS lets a user read only their own).
export async function getMyAccountStatus() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { suspended: false, reason: null, restoredNotice: false };
  const { data, error } = await supabase
    .from('account_status')
    .select('suspended, reason, restored_notice_pending')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) return { suspended: false, reason: null, restoredNotice: false }; // never lock someone out by mistake
  return { suspended: data?.suspended === true, reason: data?.reason || null, restoredNotice: data?.restored_notice_pending === true };
}

// Builds the big zip on the server and returns a short-lived download link.
export async function requestDataExport() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You must be signed in.');
  const res = await fetch(apiUrl('/api/account/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not prepare your export.');
  return data;
}

// Permanently deletes the signed-in account. `confirm` is the typed email.
export async function deleteMyAccount(confirm) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You must be signed in.');
  const res = await fetch(apiUrl('/api/account/delete'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ confirm }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not delete your account.');
  return data;
}

export const adminListAccounts = () => supabase.rpc('admin_list_accounts');

export const adminSetSuspension = (userId, suspended, reason) =>
  supabase.rpc('admin_set_suspension', { p_user: userId, p_suspended: suspended, p_reason: reason || null });

export const acknowledgeRestoration = () => supabase.rpc('acknowledge_restoration');

// Has this person accepted the current Terms? Sign-ups with the checkbox carry the version in
// their profile; everyone else (existing users, Google/GitHub sign-ups) uses terms_acceptances.
// Any error counts as accepted so a hiccup never traps someone on the acceptance screen.
let termsAcceptedFor = null;
export async function hasAcceptedCurrentTerms() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return true;
  if (termsAcceptedFor === user.id) return true;
  const accepted = () => { termsAcceptedFor = user.id; return true; };
  if (user.user_metadata?.terms_version === TERMS_VERSION) return accepted();
  const { data, error } = await supabase.from('terms_acceptances').select('version').eq('user_id', user.id).maybeSingle();
  if (error) return true;
  return data?.version === TERMS_VERSION ? accepted() : false;
}

export async function acceptCurrentTerms() {
  const res = await supabase.rpc('accept_terms', { p_version: TERMS_VERSION });
  if (!res.error) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) termsAcceptedFor = user.id;
  }
  return res;
}
