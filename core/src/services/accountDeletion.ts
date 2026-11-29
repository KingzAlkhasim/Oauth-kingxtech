import { supabaseAdmin } from '../lib/supabaseAdmin';
import { stopServer } from './projectServer';
import { removeCustomDomain } from './customDomains';

export class DeleteAccountError extends Error {}

export { confirmationMatches } from './accountDeletionPure';

async function emptyFolder(bucket: string, folder: string): Promise<void> {
  const { data } = await supabaseAdmin.storage.from(bucket).list(folder, { limit: 1000 });
  if (data?.length) await supabaseAdmin.storage.from(bucket).remove(data.map((o) => `${folder}/${o.name}`));
}

/**
 * Permanently deletes the account. Stops running servers, releases custom
 * domains and removes stored files first (best effort, so one failure cannot
 * strand the account), then deletes the auth user. Database rows owned by the
 * user are removed by foreign-key cascades; payment records stay, detached
 * from the user, because they are financial records.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const { data: projects } = await supabaseAdmin.from('projects').select('id').eq('user_id', userId);
  const ids = (projects ?? []).map((p: { id: string }) => p.id);

  for (const id of ids) await stopServer(id).catch(() => undefined);

  const { data: domains } = await supabaseAdmin.from('custom_domains').select('id').eq('user_id', userId);
  for (const d of domains ?? []) await removeCustomDomain(userId, (d as { id: string }).id).catch(() => undefined);

  await emptyFolder('avatars', userId).catch(() => undefined);
  await emptyFolder('account-exports', userId).catch(() => undefined);
  for (const id of ids) await emptyFolder('project-pwa-icons', id).catch(() => undefined);

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) throw new DeleteAccountError(error.message);
}
