import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import useCurrentUser, { initials } from '../lib/useCurrentUser';
import { supabase } from '../lib/supabase';
import { useEnsureAal2 } from '../lib/ensureAal2';
import { Card, Button, Input, Badge, Skeleton, SkeletonLines, SkeletonRows } from '../components/ui';
import { logActivity, listActivity } from '../lib/activity';
import { User, ShieldCheck, Monitor, Laptop, Activity as ActivityIcon, Plug } from 'lucide-react';
import { deleteMyAccount } from '../lib/account';
import { connectorUrl, listConnectedApps, revokeConnectedApp, CONNECTOR_CAN, CONNECTOR_CANNOT } from '../lib/connectedApps';
import { friendlyError } from '../lib/errors';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'sessions', label: 'Sessions', icon: Monitor },
  { id: 'connections', label: 'Apps', icon: Plug },
  { id: 'activity', label: 'Activity', icon: ActivityIcon },
];

export default function Settings() {
  useSeo({ title: 'Account — KingxTech', noindex: true });
  useRequireAuth();
  const location = useLocation();
  const requestedTab = location.pathname.split('/')[2];
  const tab = TABS.some((item) => item.id === requestedTab) ? requestedTab : 'profile';
  return (
    <DashboardShell>
      <h1 className="font-display text-2xl font-semibold mb-2">Account</h1>
      <p className="text-kxmist text-sm mb-6">Manage your profile, sign-in security, sessions, and account activity.</p>
      <div className="grid md:grid-cols-[220px_minmax(0,1fr)] gap-5 sm:gap-8 min-w-0">
        <nav className="grid grid-cols-5 md:flex md:flex-col gap-1 rounded-[20px] border border-white/10 bg-white/[0.015] p-2 h-fit min-w-0">
          {TABS.map(({ id, label, icon: Icon }) => (
            <Link key={id} to={`/account/${id}`} className={`flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-2.5 min-h-12 px-1 md:px-3.5 py-2 md:py-2.5 rounded-2xl text-[11px] md:text-[13.5px] md:whitespace-nowrap text-center md:text-left transition-colors ${
              tab === id ? 'bg-white/8 text-white' : 'text-kxmist hover:text-white hover:bg-white/[0.03]'
            }`}>
              <Icon size={15} /> {label}
            </Link>
          ))}
        </nav>
        <div className="animate-fade-up min-w-0">
          {tab === 'profile' && <ProfileTab />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'sessions' && <SessionsTab />}
          {tab === 'connections' && <ConnectedAppsTab />}
          {tab === 'activity' && <AccountActivityTab />}
        </div>
      </div>
    </DashboardShell>
  );
}

function Section({ title, desc, children }) {
  return (
    <Card className="p-6 mb-5 rounded-[20px] relative">
      <div className="flex items-center gap-2.5 mb-1">
        <h2 className="font-display text-[16px] font-medium">{title}</h2>
      </div>
      {desc && <p className="text-[13px] text-kxmist mb-5">{desc}</p>}
      {children}
    </Card>
  );
}

function Notice({ error, notice }) {
  if (!error && !notice) return null;
  return (
    <p className={`text-[12.5px] rounded-lg px-3 py-2 mb-4 border ${
      error ? 'text-red-400 bg-red-400/10 border-red-400/20' : 'text-emerald-300 bg-emerald-400/10 border-emerald-400/20'
    }`}>
      {error || notice}
    </p>
  );
}

/* ---------------- Profile ---------------- */

function ProfileTab() {
  const { user, loading } = useCurrentUser();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarNotice, setAvatarNotice] = useState('');
  const [basicInfoError, setBasicInfoError] = useState('');
  const [basicInfoNotice, setBasicInfoNotice] = useState('');
  const [developerError, setDeveloperError] = useState('');
  const [developerNotice, setDeveloperNotice] = useState('');
  const { ensureAal2, modal: emailAal2Modal } = useEnsureAal2();

  useEffect(() => {
    if (user) {
      setForm({
        fullName: user.user_metadata?.full_name || '',
        username: user.user_metadata?.username || '',
        email: user.email || '',
        role: user.user_metadata?.developer_role || '',
        experience: user.user_metadata?.experience_level || '',
        company: user.user_metadata?.company_name || '',
        github: user.user_metadata?.github_url || '',
        avatarUrl: user.user_metadata?.avatar_url || '',
      });
    }
  }, [user]);

  if (loading || !form) {
    return (
      <Card className="p-6 rounded-[20px]">
        <div className="flex items-center gap-4 mb-6"><Skeleton className="w-16 h-16 rounded-full" /><SkeletonLines lines={2} className="flex-1" label="Loading profile" /></div>
        <div className="flex flex-col gap-3"><Skeleton className="h-10 w-full rounded-lg" /><Skeleton className="h-10 w-full rounded-lg" /><Skeleton className="h-10 w-2/3 rounded-lg" /></div>
      </Card>
    );
  }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const saveBasicInfo = async () => {
    setBasicInfoError(''); setBasicInfoNotice(''); setSaving(true);
    const emailChanged = form.email.trim().toLowerCase() !== (user.email || '').trim().toLowerCase();
    const updates = { data: { full_name: form.fullName, username: form.username } };
    if (emailChanged) updates.email = form.email.trim();
    try {
      if (emailChanged && !(await ensureAal2())) return;
      const { error: updateError } = await supabase.auth.updateUser(updates);
      if (updateError) { setBasicInfoError(friendlyError(updateError)); return; }
      setBasicInfoNotice(emailChanged ? 'Saved. Check your new email address to confirm the change.' : 'Profile updated.');
    } catch (err) {
      setBasicInfoError(friendlyError(err, 'Could not save your profile changes.'));
    } finally {
      setSaving(false);
    }
  };

  const saveDeveloperProfile = async () => {
    setDeveloperError(''); setDeveloperNotice(''); setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        data: {
          developer_role: form.role,
          experience_level: form.experience,
          company_name: form.company || null,
          github_url: form.github || null,
        },
      });
      if (updateError) { setDeveloperError(friendlyError(updateError)); return; }
      setDeveloperNotice('Developer profile updated.');
    } catch (err) {
      setDeveloperError(friendlyError(err, 'Could not save your developer profile.'));
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(''); setAvatarNotice(''); setAvatarUploading(true);

    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });

    if (uploadError) {
      setAvatarUploading(false);
      setAvatarError(
        uploadError.message?.includes('not found')
          ? "No 'avatars' storage bucket exists yet in Supabase — create a public bucket named avatars (Storage → New bucket) to enable uploads."
          : uploadError.message
      );
      return;
    }

    const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
    const { error: updateError } = await supabase.auth.updateUser({ data: { avatar_url: pub.publicUrl } });
    setAvatarUploading(false);
    if (updateError) { setAvatarError(friendlyError(updateError)); return; }
    set('avatarUrl', pub.publicUrl);
    setAvatarNotice('Profile picture updated.');
  };

  return (
    <>
      <Section title="Profile picture">
        <Notice error={avatarError} notice={avatarNotice} />
        <div className="flex items-center gap-4">
          {form.avatarUrl ? (
            <img src={form.avatarUrl} alt="" className="w-16 h-16 rounded-full object-cover" />
          ) : (
            <span className="w-16 h-16 rounded-full bg-kx-gradient flex items-center justify-center text-lg font-semibold">
              {initials(user)}
            </span>
          )}
          <label className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold text-sm px-5 py-2.5 border border-white/15 text-white cursor-pointer hover:border-white/35 hover:bg-white/5 transition-colors ${avatarUploading ? 'opacity-60 pointer-events-none' : ''}`}>
            <input type="file" accept="image/*" className="hidden" onChange={uploadAvatar} disabled={avatarUploading} />
            {avatarUploading && <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />}
            {avatarUploading ? 'Uploading…' : 'Upload new'}
          </label>
        </div>
      </Section>

      <Section title="Basic info">
        <Notice error={basicInfoError} notice={basicInfoNotice} />
        {emailAal2Modal}
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Full name" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
          <Input
            label="Username" value={form.username}
            onChange={(e) => set('username', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
          />
          <Input
            label="Email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)}
            containerClassName="sm:col-span-2" hint="Changing this sends a confirmation link to the new address."
          />
        </div>
        <Button variant="primary" className="mt-5" onClick={saveBasicInfo} loading={saving}>Save changes</Button>
      </Section>

      <Section title="Developer profile" desc="Shown to teams you collaborate with.">
        <Notice error={developerError} notice={developerNotice} />
        <div className="grid sm:grid-cols-2 gap-4">
          <Input label="Role" value={form.role} onChange={(e) => set('role', e.target.value)} />
          <Input label="Experience level" value={form.experience} onChange={(e) => set('experience', e.target.value)} />
          <Input label="Company" placeholder="Optional" value={form.company} onChange={(e) => set('company', e.target.value)} />
          <Input label="GitHub" placeholder="https://github.com/yourname" value={form.github} onChange={(e) => set('github', e.target.value)} />
        </div>
        <Button variant="primary" className="mt-5" onClick={saveDeveloperProfile} loading={saving}>Save changes</Button>
      </Section>
    </>
  );
}

/* ---------------- Security ---------------- */

function SecurityTab() {
  return (
    <>
      <PasswordSection />
      <MfaSection />
      <DeleteAccountSection />
    </>
  );
}

function DeleteAccountSection() {
  const { user } = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const email = user?.email || '';
  const ok = !!email && typed.trim().toLowerCase() === email.toLowerCase();

  const remove = async () => {
    setBusy(true); setError('');
    try {
      await deleteMyAccount(typed);
      await supabase.auth.signOut().catch(() => undefined);
      window.location.assign('/login?deleted=1');
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Section title="Delete account" desc="Permanently delete your account and everything in it. This cannot be undone.">
      <div className="rounded-xl border border-red-400/25 bg-red-400/[0.04] p-4">
        <p className="text-[13px] text-kxmist leading-relaxed">
          This removes your projects and files, stops any running servers, releases your custom domains and deletes your sign-in. Published sites go offline. Payment records are kept for accounting, with your name detached. Download a copy first from Account, then Profile, if you want one.
        </p>
        {!open ? (
          <Button variant="ghost" className="mt-4" onClick={() => setOpen(true)}>Delete my account</Button>
        ) : (
          <div className="mt-4">
            <label className="block text-[12.5px] text-kxmist mb-1.5" htmlFor="del-confirm">Type <b className="text-white">{email}</b> to confirm</label>
            <Input id="del-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" />
            {error && <p className="text-[12.5px] text-red-400 mt-2 break-words">{error}</p>}
            <div className="flex flex-wrap gap-2 mt-3">
              <Button variant="ghost" onClick={() => { setOpen(false); setTyped(''); setError(''); }} disabled={busy}>Keep my account</Button>
              <button type="button" onClick={remove} disabled={!ok || busy} className="min-h-11 px-4 rounded-xl text-[13.5px] font-medium bg-red-500/90 hover:bg-red-500 text-white disabled:opacity-40 disabled:cursor-not-allowed">
                {busy ? 'Deleting…' : 'Delete everything'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

function PasswordSection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { user } = useCurrentUser();
  const { ensureAal2, modal: passwordAal2Modal } = useEnsureAal2();

  const submit = async () => {
    setError(''); setNotice('');
    if (next.length < 8) { setError('Your password must be at least 8 characters long.'); return; }
    if (next !== confirm) { setError("New passwords don't match."); return; }
    setSaving(true);
    try {
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
      if (reauthError) { setError('Current password is incorrect.'); return; }
      if (!(await ensureAal2())) return;
      const { error: updateError } = await supabase.auth.updateUser({ password: next });
      if (updateError) { setError(friendlyError(updateError)); return; }
      setNotice('Password updated.');
      logActivity('Password changed');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) {
      setError(friendlyError(err, 'Could not update your password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Password">
      <Notice error={error} notice={notice} />
      {passwordAal2Modal}
      <div className="grid sm:grid-cols-2 gap-4">
        <Input label="Current password" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <div />
        <Input label="New password" type="password" value={next} onChange={(e) => setNext(e.target.value)} />
        <Input label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <Button variant="primary" className="mt-5" onClick={submit} loading={saving} disabled={!current || !next}>
        Update password
      </Button>
    </Section>
  );
}

function MfaSection() {
  const [status, setStatus] = useState('checking'); // checking | disabled | enrolling | enabled
  const [factorId, setFactorId] = useState(null);
  const [qr, setQr] = useState('');
  const [secret, setSecret] = useState('');
  const [challengeId, setChallengeId] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const { data, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) { setError(friendlyError(listError)); setStatus('disabled'); return; }
    const totp = data.totp?.find((f) => f.status === 'verified');
    if (totp) { setFactorId(totp.id); setStatus('enabled'); }
    else setStatus('disabled');
  };

  useEffect(() => { refresh(); }, []);

  const startEnroll = async () => {
    setError(''); setNotice(''); setBusy(true);
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    setBusy(false);
    if (enrollError) { setError(friendlyError(enrollError)); return; }
    setFactorId(data.id);
    setQr(data.totp.qr_code);
    setSecret(data.totp.secret);
    setStatus('enrolling');
  };

  const confirmEnroll = async () => {
    setError(''); setBusy(true);
    let cid = challengeId;
    if (!cid) {
      const { data, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) { setBusy(false); setError(friendlyError(challengeError)); return; }
      cid = data.id;
      setChallengeId(cid);
    }
    const { error: verifyError } = await supabase.auth.mfa.verify({ factorId, challengeId: cid, code });
    setBusy(false);
    if (verifyError) { setError(friendlyError(verifyError)); return; }
    setNotice('Two-factor authentication enabled.');
    logActivity('2FA enabled');
    setStatus('enabled');
    setCode('');
  };

  const disable = async () => {
    setError(''); setBusy(true);
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (unenrollError) { setError(friendlyError(unenrollError)); return; }
    setStatus('disabled');
    setFactorId(null);
    setNotice('Two-factor authentication disabled.');
    logActivity('2FA disabled');
  };

  return (
    <Section title="Two-factor authentication" desc="Add a second step when signing in with a TOTP authenticator app.">
      <Notice error={error} notice={notice} />

      {status === 'checking' && <p className="text-sm text-kxmist">Checking status…</p>}

      {status === 'disabled' && (
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div>
            <p className="text-sm font-medium">Authenticator app</p>
            <p className="text-[12.5px] text-kxmist">Disabled</p>
          </div>
          <Button variant="subtle" onClick={startEnroll} loading={busy}>Enable</Button>
        </div>
      )}

      {status === 'enrolling' && (
        <div className="flex flex-col gap-4">
          <p className="text-[13px] text-kxmist">Scan this with your authenticator app, or enter the secret manually:</p>
          {qr && <img src={qr} alt="TOTP QR code" className="w-40 h-40 rounded-lg bg-white p-2" />}
          <p className="text-[12px] font-mono text-kxmist break-all">{secret}</p>
          <Input label="Enter the 6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          <Button variant="primary" onClick={confirmEnroll} loading={busy} disabled={code.length < 6} className="self-start">
            Confirm &amp; enable
          </Button>
        </div>
      )}

      {status === 'enabled' && (
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div>
            <p className="text-sm font-medium">Authenticator app</p>
            <p className="text-[12.5px] text-emerald-300">Enabled</p>
          </div>
          <button onClick={disable} disabled={busy} className="text-[13px] text-red-400 hover:text-red-300 disabled:opacity-50">
            Disable
          </button>
        </div>
      )}
    </Section>
  );
}

/* ---------------- Sessions ---------------- */

function detectDevice() {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Unknown browser';
  return `${os} · ${browser}`;
}

function SessionsTab() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const signOutOthers = async () => {
    setError(''); setNotice(''); setBusy(true);
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' });
    setBusy(false);
    if (signOutError) { setError(friendlyError(signOutError)); return; }
    setNotice('Signed out of all other sessions.');
  };

  return (
    <Section title="Active sessions" desc="Supabase's client SDK can end sessions, but can't list other devices individually — that needs a backend to track logins.">
      <Notice error={error} notice={notice} />
      <div className="flex flex-col gap-2.5 mb-5">
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Laptop size={18} className="text-kxmist" />
            <div>
              <p className="text-sm font-medium flex items-center gap-2">{detectDevice()} <Badge tone="live">This device</Badge></p>
              <p className="text-[12.5px] text-kxmist">Detected from your browser — location isn't tracked</p>
            </div>
          </div>
        </div>
      </div>
      <Button variant="subtle" onClick={signOutOthers} loading={busy}>Sign out of all other sessions</Button>
    </Section>
  );
}

/* ---------------- Connected AI apps ---------------- */

function ConnectedAppsTab() {
  const [grants, setGrants] = useState(undefined); // undefined = loading, null = unavailable
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [copied, setCopied] = useState(false);
  const url = connectorUrl();

  const load = async () => {
    try {
      const { data, error: e } = await listConnectedApps();
      if (e) { setGrants(null); return; }
      setGrants(data || []);
    } catch {
      setGrants(null);
    }
  };
  useEffect(() => { load(); }, []);

  const revoke = async (grant) => {
    if (!window.confirm(`Remove ${grant.client?.name || 'this app'}? It will lose access and must be approved again to reconnect.`)) return;
    setBusyId(grant.client.id); setError(''); setNotice('');
    const { error: e } = await revokeConnectedApp(grant.client.id);
    setBusyId('');
    if (e) { setError(friendlyError(e)); return; }
    setNotice('Access removed. An app may keep working for up to an hour until its current token expires.');
    load();
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the address is visible to copy by hand */ }
  };

  return (
    <>
      <Section title="Connect Claude or ChatGPT" desc="Let an AI app read and edit your project files, the way other developer tools connect. You approve it once and can remove it any time.">
        <p className="text-[13px] text-kxmist mb-2">Paste this address when the app asks for a connector or MCP server URL:</p>
        <div className="flex items-center gap-2 mb-4">
          <code className="flex-1 min-w-0 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5 text-[12.5px] break-all">{url}</code>
          <Button variant="subtle" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
        <ul className="text-[13px] text-kxmist flex flex-col gap-1.5 mb-4 list-disc pl-5">
          <li><span className="text-white">Claude:</span> Settings &gt; Connectors &gt; Add custom connector.</li>
          <li><span className="text-white">ChatGPT:</span> Settings &gt; Apps &amp; Connectors &gt; Advanced settings &gt; turn on Developer mode, then create an app with this address and OAuth sign-in. Availability depends on your ChatGPT plan.</li>
        </ul>
        <div className="grid sm:grid-cols-2 gap-4 text-[12.5px]">
          <div><p className="font-medium mb-1.5">An approved app can</p><ul className="flex flex-col gap-1 text-kxmist">{CONNECTOR_CAN.map((t) => <li key={t}>• {t}</li>)}</ul></div>
          <div><p className="font-medium mb-1.5">It cannot</p><ul className="flex flex-col gap-1 text-kxmist">{CONNECTOR_CANNOT.map((t) => <li key={t}>• {t}</li>)}</ul></div>
        </div>
      </Section>
      <Section title="Connected apps" desc="Apps you have approved. Removing one ends its access.">
        <Notice error={error} notice={notice} />
        {grants === undefined && <SkeletonRows rows={2} label="Loading connected apps" />}
        {grants === null && <p className="text-[13px] text-kxmist">Connected apps are not available right now. Try again in a moment.</p>}
        {grants && grants.length === 0 && <p className="text-[13px] text-kxmist">No apps connected yet.</p>}
        {grants && grants.map((g) => (
          <div key={g.client.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5 mb-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium break-words">{g.client.name || 'Unnamed app'}</p>
              <p className="text-[12.5px] text-kxmist">Approved {g.granted_at ? new Date(g.granted_at).toLocaleDateString() : ''}</p>
            </div>
            <Button variant="subtle" onClick={() => revoke(g)} loading={busyId === g.client.id} disabled={!!busyId}>Remove</Button>
          </div>
        ))}
      </Section>
    </>
  );
}

/* ---------------- Account activity ---------------- */

function AccountActivityTab() {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    listActivity(200).then(({ data, error: listError }) => {
      if (listError) {
        setError(/relation .*activity_log.* does not exist/i.test(listError.message) ? 'SETUP' : listError.message);
        return;
      }
      setEntries(data || []);
    }).catch((err) => setError(friendlyError(err, 'Could not load account activity.')));
  }, []);
  if (error === 'SETUP') {
    return <Section title="Account activity"><p className="text-[13px] text-kxmist">Activity logging isn't configured yet. Run <code className="text-white font-mono">supabase/migrations/007_activity_log.sql</code> in your Supabase SQL Editor to record account events.</p></Section>;
  }
  return (
    <Section title="Account activity" desc="A chronological record of events recorded for your account.">
      {error && <Notice error={error} />}
      {entries === null && !error && <SkeletonRows rows={4} avatar label="Loading activity" />}
      {entries?.length === 0 && <p className="text-[13px] text-kxmist">No account activity has been recorded yet.</p>}
      {entries?.length > 0 && <div className="flex flex-col min-w-0">
        {entries.map((entry, index) => (
          <div key={entry.id} className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 py-3.5 min-w-0 ${index !== entries.length - 1 ? 'border-b border-white/10' : ''}`}>
            <div className="min-w-0"><p className="text-sm font-medium">{entry.action}</p>{entry.detail && <p className="text-[12.5px] text-kxmist break-words">{entry.detail}</p>}</div>
            <span className="text-[11.5px] font-mono text-kxmistdim sm:text-right break-words">{new Date(entry.created_at).toLocaleString()}</span>
          </div>
        ))}
      </div>}
    </Section>
  );
}
