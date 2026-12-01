import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import KXpertDrawer from '../components/KXpertDrawer';
import { useHideGlobalKXpert } from '../components/KXpertHost';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import useCurrentUser from '../lib/useCurrentUser';
import { supabase } from '../lib/supabase';
import { API_BASE } from '../lib/apiBase';
import { Card, Button, Input, Badge, ExpandableList, SkeletonRows, SkeletonLines, Skeleton } from '../components/ui';
import { listApiKeys, createApiKey, revokeApiKey, deleteApiKey } from '../lib/apiKeys';
import { listWebhooks, createWebhook, toggleWebhook, deleteWebhook, WEBHOOK_EVENTS } from '../lib/webhooks';
import { getLinkedIdentities, findIdentity, linkProvider, unlinkProvider } from '../lib/identities';
import { getCommunityStats } from '../lib/community';
import { runReadonlyQuery, KNOWN_TABLES } from '../lib/database';
import { listUsage, totalUsage } from '../lib/usage';
import { listProjects } from '../lib/projects';
import {
  githubStatus, saveGithubToken, removeGithubToken, listGithubRepos,
  linkProjectRepo, getProjectRepoLink,
} from '../lib/github';
import { listEnvVars, upsertEnvVar, deleteEnvVar } from '../lib/envVars';
import { logActivity } from '../lib/activity';
import {
  FlaskConical, Plug, Trophy, Cloud,
  Plus, Copy, Trash2, Check, X, Lock, Database,
  TerminalSquare, Table2, Play, KeyRound,
  Sparkles,
} from 'lucide-react';
import { friendlyError } from '../lib/errors';

function GithubIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2.1c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.4-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2A11 11 0 0112 5.8c1 0 2 .1 3 .4 2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.5 11.5 0 0023.5 12C23.5 5.7 18.3.5 12 .5z" /></svg>
  );
}

const TABS = [
  { id: 'kxpert', label: 'K-XpertAI', icon: Sparkles },
  { id: 'ailab', label: 'AI Lab', icon: FlaskConical },
  { id: 'integrations', label: 'Credentials', icon: Plug },
  { id: 'community', label: 'Community', icon: Trophy },
  { id: 'cloud', label: 'KX Cloud', icon: Cloud },
];

export default function Console() {
  useSeo({ title: 'Console — KingxTech', noindex: true });
  useRequireAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'kxpert'));
  useHideGlobalKXpert(tab === 'kxpert');

  return (
    <DashboardShell>
      <h1 className="font-display text-2xl font-semibold mb-1">Console</h1>
      <p className="text-kxmist text-sm mb-8">AI configuration, integrations, community, and cloud resources.</p>

      <div className="grid grid-cols-5 sm:flex sm:gap-2 gap-1 mb-8 rounded-[20px] border border-white/8 bg-white/[0.015] p-1.5 sm:p-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-12 px-1 sm:px-3.5 py-2 sm:py-2.5 rounded-2xl text-[11px] sm:text-[13px] sm:whitespace-nowrap transition-colors ${
              tab === id ? 'bg-white/8 text-white' : 'text-kxmist hover:text-white hover:bg-white/[0.03]'
            }`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="animate-fade-up">
        {tab === 'kxpert' && <KXpertDrawer embedded />}
        {tab === 'ailab' && <AiLabTab />}
        {tab === 'integrations' && <IntegrationsTab />}
        {tab === 'community' && <CommunityTab />}
        {tab === 'cloud' && <CloudConsoleTab />}
      </div>
    </DashboardShell>
  );
}

function Section({ title, desc, children }) {
  return (
    <Card className="p-4 sm:p-6 mb-5 rounded-[20px]">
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

function Fact({ label, value, good }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3">
      <span className="text-[13px] text-kxmist">{label}</span>
      <span className={`text-[13px] font-medium ${good === true ? 'text-emerald-300' : good === false ? 'text-kxmist' : ''}`}>{value}</span>
    </div>
  );
}

/* ================= Tab 1: AI Lab ================= */

function AiLabTab() {
  return (
    <>
      <ApiKeyVault />
      <AiUsageCard />
      <UsageTab />
      <ModelRouter />
    </>
  );
}

function GithubPushTab() {
  const [connected, setConnected] = useState(null);
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [repos, setRepos] = useState(null);
  const [projects, setProjects] = useState(null);
  const [projectSearch, setProjectSearch] = useState('');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [links, setLinks] = useState({}); // { [projectId]: {repo_full_name, branch} | null }
  const [error, setError] = useState('');

  const refresh = async () => {
    try {
      const isConnected = await githubStatus();
      setConnected(isConnected);
      if (isConnected) {
        const [repoList, { data: projectRows }] = await Promise.all([listGithubRepos(), listProjects()]);
        setRepos(repoList);
        setProjects(projectRows || []);
        const linkEntries = await Promise.all(
          (projectRows || []).map(async (p) => [p.id, await getProjectRepoLink(p.id).catch(() => null)])
        );
        setLinks(Object.fromEntries(linkEntries));
      }
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  useEffect(() => { refresh(); }, []);

  const connect = async () => {
    if (!token.trim()) return;
    setSaving(true); setError('');
    try {
      await saveGithubToken(token.trim());
      setToken('');
      await refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    if (!confirm('Remove your GitHub token? Linked projects will keep their repo mapping but pushes will fail until you reconnect.')) return;
    try {
      await removeGithubToken();
      setConnected(false);
      setRepos(null);
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const setLink = async (projectId, repoFullName, branch) => {
    try {
      await linkProjectRepo(projectId, repoFullName, branch);
      setLinks((l) => ({ ...l, [projectId]: { repo_full_name: repoFullName, branch } }));
    } catch (err) {
      setError(friendlyError(err));
    }
  };
  const filteredProjects = (projects || []).filter((project) => project.name.toLowerCase().includes(projectSearch.trim().toLowerCase()));
  const visibleProjects = showAllProjects || projectSearch.trim() ? filteredProjects : filteredProjects.slice(0, 3);

  return (
    <Section
      title="GitHub"
      desc="Push a project's files to a GitHub repo you control. Uses a Personal Access Token you provide — create one at github.com/settings/tokens with 'repo' scope. Treat it like a .env value, not a secrets vault, same as the rest of KX Cloud."
    >
      <Notice error={error} />

      {connected === null && <SkeletonRows rows={1} />}

      {connected === false && (
        <div className="flex items-end gap-3 flex-wrap">
          <Input
            label="Personal Access Token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="ghp_…"
            containerClassName="flex-1"
          />
          <Button variant="glow" onClick={connect} loading={saving} disabled={!token.trim()}>Connect</Button>
        </div>
      )}

      {connected === true && (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-[13px] text-emerald-300">Connected</p>
            <button onClick={disconnect} className="min-h-[44px] px-3 text-[13px] text-red-400 hover:text-red-300">Disconnect</button>
          </div>

          {projects !== null && projects.length === 0 && (
            <p className="text-[13px] text-kxmist">No projects yet — create one first, then come back here to link it to a repo.</p>
          )}

          {projects && projects.length > 8 && <input aria-label="Search projects" value={projectSearch} onChange={(e) => setProjectSearch(e.target.value)} placeholder="Search projects…" className="mb-3 min-h-[44px] w-full rounded-lg border border-white/10 bg-white/[0.02] px-3 text-[13px] outline-none focus:border-kxblue" />}
          <div className="flex flex-col gap-2.5">
            {visibleProjects.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 flex-wrap">
                <span className="text-[13px] font-medium">{p.name}</span>
                <select
                  className="min-h-[44px] max-w-full bg-black/30 border border-white/12 rounded-lg px-2.5 py-1.5 text-[12.5px] text-kxmist"
                  value={links[p.id]?.repo_full_name || ''}
                  onChange={(e) => e.target.value && setLink(p.id, e.target.value, repos.find((r) => r.full_name === e.target.value)?.default_branch || 'main')}
                >
                  <option value="">Not linked</option>
                  {repos?.map((r) => (
                    <option key={r.full_name} value={r.full_name}>{r.full_name}{r.private ? ' (private)' : ''}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          {projectSearch.trim() && filteredProjects.length === 0 && <p className="text-[12px] text-kxmist mt-2">No matching projects.</p>}
          {filteredProjects.length > 3 && !projectSearch.trim() && <button type="button" onClick={() => setShowAllProjects((value) => !value)} className="mt-3 min-h-[44px] rounded-lg border border-white/10 px-3 text-[12.5px] text-kxmist hover:text-white">{showAllProjects ? "Show less" : `See more (${filteredProjects.length - 3})`}</button>}
          <p className="text-[11.5px] text-kxmist mt-3">
            Push each project from its Workspace page (Terminal tab → "Push to GitHub"), once linked here.
          </p>
        </>
      )}
    </Section>
  );
}

function formatUsageReset(value) {
  if (!value) return 'Reset time unavailable';
  const ms = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 'Resets soon';
  if (ms < 24 * 60 * 60 * 1000) {
    const minutes = Math.floor(ms / 60000);
    return `Resets in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }
  return `Resets ${new Date(value).toLocaleDateString()}`;
}

function AiUsageCard() {
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const response = await fetch(`${API_BASE}/api/ai/usage`, { headers: { Authorization: `Bearer ${session.access_token}` } });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load usage');
        if (active && data.tier) { setUsage(data); setError(''); }
      } catch {
        if (active) setError('Usage is temporarily unavailable.');
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const bars = usage ? [
    { label: 'Session usage', percent: usage.sessionPercent, reset: usage.sessionResetsAt },
    { label: 'Weekly usage', percent: usage.weekPercent, reset: usage.weekResetsAt },
  ] : [];
  const tierLabel = usage?.tier === 'pro_plus' ? 'Pro+' : usage?.tier === 'pro' ? 'Pro' : 'Free';
  return (
    <Section title="K-XpertAI usage" desc="Your session and weekly usage windows, including their reset times.">
      <div className="flex items-center justify-between gap-3 mb-4">
        <Badge tone={tierLabel === 'Free' ? 'default' : 'live'}>{tierLabel}</Badge>
        {tierLabel === 'Free' && <a href="/billing" className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-[12.5px] font-medium bg-kx-gradient text-white">Upgrade to Pro</a>}
      </div>
      {error && <p className="text-[12px] text-kxmist mb-3">{error}</p>}
      {!usage && !error && <SkeletonLines lines={3} label="Loading usage" />}
      <div className="grid sm:grid-cols-2 gap-4">
        {bars.map((item) => {
          const percent = Math.max(0, Math.min(100, Number(item.percent) || 0));
          return <div key={item.label} className="min-w-0">
            <div className="flex items-center justify-between gap-2 text-[12px] mb-1.5"><span className="text-kxmist">{item.label}</span><span className="tabular-nums">{percent}%</span></div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-label={item.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <div className={`h-full rounded-full transition-all ${percent >= 100 ? 'bg-red-400' : percent >= 80 ? 'bg-amber-400' : 'bg-kxblue'}`} style={{ width: `${percent}%` }} />
            </div>
            <p className="text-[11px] text-kxmist mt-1">{formatUsageReset(item.reset)}</p>
          </div>;
        })}
      </div>
    </Section>
  );
}

function UsageTab() {
  const [total, setTotal] = useState(null);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    totalUsage().then(({ total, count, error: e }) => {
      if (e) { setError(/relation .*usage_log.* does not exist/i.test(e.message) ? 'SETUP' : e.message); return; }
      setTotal({ total, count });
    });
    listUsage(100).then(({ data, error: e }) => { if (!e) setEntries(data); });
  }, []);

  if (error === 'SETUP') {
    return (
      <Section title="API key usage">
        <p className="text-[13px] text-kxmist">
          Run <code className="text-white font-mono">supabase/migrations/012_usage_log.sql</code> in your Supabase SQL Editor to enable this.
        </p>
      </Section>
    );
  }

  return (
    <Section title="API key usage" desc="Usage from your own API keys calling KingxTech directly. Metered API requests draw from your wallet balance for compute and storage.">
      <Notice error={error && error !== 'SETUP' ? error : ''} />
      <div className="flex items-center gap-8 mb-5">
        <div>
          <p className="text-[12px] font-mono uppercase tracking-wider text-kxmist mb-1">Total spent</p>
          <p className="font-display text-xl font-semibold">${(total?.total ?? 0).toFixed(2)}</p>
        </div>
        <div>
          <p className="text-[12px] font-mono uppercase tracking-wider text-kxmist mb-1">Charged actions</p>
          <p className="font-display text-xl font-semibold">{total?.count ?? 0}</p>
        </div>
      </div>
      {entries !== null && (
        <ExpandableList
          items={entries}
          emptyLabel="No usage recorded yet."
          title="API usage — full history"
          renderItem={(e) => (
            <div key={e.id} className="flex items-center justify-between text-[13px] text-kxmist border-b border-white/6 py-2 last:border-0">
              <span>{new Date(e.created_at).toLocaleString()}</span>
              <span className="font-mono">${Number(e.cost).toFixed(2)}</span>
            </div>
          )}
        />
      )}
    </Section>
  );
}

function ApiKeyVault() {
  const [keys, setKeys] = useState(null);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState(null);

  const needsSetup = (e) => /relation .*api_keys.* does not exist/i.test(e.message || '');

  const refresh = async () => {
    const { data, error: listError } = await listApiKeys();
    if (listError) { setError(needsSetup(listError) ? 'SETUP' : listError.message); return; }
    setKeys(data);
  };
  useEffect(() => { refresh(); }, []);

  const create = async () => {
    setError(''); setCreating(true);
    const { data, error: createError } = await createApiKey({ name: newName || 'Untitled key' });
    setCreating(false);
    if (createError) { setError(friendlyError(createError)); return; }
    setRevealed({ name: data.name, fullKey: data.fullKey });
    setNewName(''); setShowForm(false);
    logActivity('API key created', data.name);
    refresh();
  };

  const revoke = async (id, name) => { await revokeApiKey(id); logActivity('API key revoked', name); refresh(); };
  const remove = async (id) => { if (confirm('Delete this key permanently?')) { await deleteApiKey(id); refresh(); } };

  if (error === 'SETUP') {
    return (
      <Section title="API Key Vault">
        <p className="text-[13px] text-kxmist">
          Run <code className="text-white font-mono">supabase/migrations/003_api_keys.sql</code> in your Supabase SQL Editor to enable this.
        </p>
      </Section>
    );
  }

  return (
    <Section
      title="API Key Vault"
      desc="Generate, reveal once, and revoke KingxTech API keys. Use the key as a Bearer token when calling the public AI API from your own app."
    >
      <Notice error={error && error !== 'SETUP' ? error : ''} />

      {revealed && (
        <div className="mb-5 rounded-lg border border-kxblue/30 bg-kxblue/10 p-4">
          <p className="text-[13px] font-medium mb-2">Copy your key now — it won't be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-[12.5px] font-mono bg-black/30 rounded px-2.5 py-2 break-all">{revealed.fullKey}</code>
            <button
              onClick={() => navigator.clipboard.writeText(revealed.fullKey)}
              className="shrink-0 w-9 h-9 rounded-lg border border-white/15 flex items-center justify-center hover:bg-white/5"
            >
              <Copy size={14} />
            </button>
          </div>
          <button onClick={() => setRevealed(null)} className="text-[12.5px] text-kxmist hover:text-white mt-3">Done, hide this</button>
        </div>
      )}

      {keys === null && <SkeletonRows rows={2} label="Loading keys" />}

      {keys !== null && (
        <div className="flex flex-col gap-2.5 mb-5">
          {keys.length === 0 && <p className="text-[13px] text-kxmist">No keys yet — generate one below.</p>}
          {keys.map((k) => (
            <div key={k.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
              <div>
                <p className="text-sm font-medium flex items-center gap-2">
                  {k.name}
                  {k.revoked_at ? <Badge>Revoked</Badge> : <Badge tone="live">{k.environment}</Badge>}
                </p>
                <p className="text-[12.5px] font-mono text-kxmist">{k.key_prefix}•••• · Created {new Date(k.created_at).toLocaleDateString()}</p>
              </div>
              <div className="flex items-center gap-3 text-kxmist">
                {!k.revoked_at && <button onClick={() => revoke(k.id, k.name)} className="text-[12.5px] hover:text-white">Revoke</button>}
                <button onClick={() => remove(k.id)} className="hover:text-red-400"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <div className="flex items-end gap-3">
          <Input label="Key name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Production" containerClassName="flex-1" />
          <Button variant="glow" onClick={create} loading={creating}>Generate</Button>
          <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
        </div>
      ) : (
        <Button variant="subtle" onClick={() => setShowForm(true)}><Plus size={14} /> Generate new key</Button>
      )}
    </Section>
  );
}

function ModelRouter() {
  const { user } = useCurrentUser();
  const [pref, setPref] = useState('auto');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (user) setPref(user.user_metadata?.model_router_preference || 'auto');
  }, [user]);

  const options = [
    // Saved ids stay the same as before ('neurocore' and 'opensource') so nobody's choice is lost.
    { id: 'auto', label: 'Auto-Route', desc: 'A strong model first, then cheaper ones as your allowance fills up. Free plan uses the free model.' },
    { id: 'neurocore', label: 'Best quality', desc: 'Stays on the strongest model your plan allows for longer. Uses your allowance faster.' },
    { id: 'opensource', label: 'Free models only', desc: 'Always uses free open-source models. Never uses your paid allowance.' },
  ];

  const save = async (id) => {
    setPref(id); setSaving(true); setNotice('');
    const { error } = await supabase.auth.updateUser({ data: { model_router_preference: id } });
    setSaving(false);
    if (!error) setNotice('Preference saved.');
  };

  return (
    <Section title="Model Router" desc="Chooses which model K-XpertAI uses when you do not pick one yourself. If you pick a model in a message, that choice always wins.">
      <Notice notice={notice} />
      <div className="grid sm:grid-cols-3 gap-3">
        {options.map((o) => (
          <button
            key={o.id}
            onClick={() => save(o.id)}
            disabled={saving}
            className={`text-left rounded-lg border px-4 py-3 transition-colors ${
              pref === o.id ? 'border-kxblue bg-kxblue/10' : 'border-white/10 bg-white/[0.02] hover:border-white/25'
            }`}
          >
            <p className="text-[13.5px] font-medium flex items-center gap-2">{o.label} {pref === o.id && <Check size={13} className="text-kxblue" />}</p>
            <p className="text-[12px] text-kxmist mt-0.5">{o.desc}</p>
          </button>
        ))}
      </div>
    </Section>
  );
}

/* ================= Tab 2: Credentials & Integrations ================= */

function IntegrationsTab() {
  return (
    <>
      <OAuthLinkers />
      <GithubPushTab />
      <WebhookManager />
      
    </>
  );
}

function OAuthLinkers() {
  const [identities, setIdentities] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const refresh = async () => {
    const { data, error: idError } = await getLinkedIdentities();
    if (idError) { setError(friendlyError(idError)); return; }
    setIdentities(data.identities);
  };
  useEffect(() => { refresh(); }, []);

  const connect = async (provider) => {
    setError(''); setBusy(provider);
    const { error: linkError } = await linkProvider(provider, 'https://auth.kingxtech.name.ng/console');
    setBusy('');
    if (linkError) setError(`${linkError.message} (enable "manual linking" + the ${provider} provider in Supabase → Authentication)`);
  };

  const disconnect = async (identity) => {
    setError(''); setBusy(identity.provider);
    const { error: unlinkError } = await unlinkProvider(identity);
    setBusy('');
    if (unlinkError) { setError(friendlyError(unlinkError)); return; }
    refresh();
  };

  const github = identities ? findIdentity(identities, 'github') : null;

  return (
    <Section title="Connected Accounts" desc="Single sign-on identities linked to your KingxTech account.">
      <Notice error={error} />
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-kx-gradient flex items-center justify-center">
              <Check size={15} />
            </div>
            <div>
              <p className="text-sm font-medium">KingxTech Auth</p>
              <p className="text-[12.5px] text-emerald-300">Connected — this is your identity provider</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full border border-white/15 flex items-center justify-center">
              <GithubIcon size={16} />
            </div>
            <div>
              <p className="text-sm font-medium">GitHub</p>
              <p className="text-[12.5px] text-kxmist">{github ? `Connected as ${github.identity_data?.user_name || github.identity_data?.email || 'linked account'}` : 'Not connected'}</p>
            </div>
          </div>
          {github ? (
            <button onClick={() => disconnect(github)} disabled={busy === 'github'} className="text-[13px] text-red-400 hover:text-red-300 disabled:opacity-50">Disconnect</button>
          ) : (
            <Button variant="subtle" onClick={() => connect('github')} loading={busy === 'github'}>Connect</Button>
          )}
        </div>
      </div>
    </Section>
  );
}

function WebhookManager() {
  const [hooks, setHooks] = useState(null);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState([]);
  const [saving, setSaving] = useState(false);

  const needsSetup = (e) => /relation .*webhooks.* does not exist/i.test(e.message || '');

  const refresh = async () => {
    const { data, error: listError } = await listWebhooks();
    if (listError) { setError(needsSetup(listError) ? 'SETUP' : listError.message); return; }
    setHooks(data);
  };
  useEffect(() => { refresh(); }, []);

  const toggleEvent = (e) => setEvents((cur) => cur.includes(e) ? cur.filter((x) => x !== e) : [...cur, e]);

  const create = async () => {
    setError(''); setSaving(true);
    const { error: createError } = await createWebhook({ url, events });
    setSaving(false);
    if (createError) { setError(friendlyError(createError)); return; }
    logActivity('Webhook added', url);
    setUrl(''); setEvents([]); setShowForm(false);
    refresh();
  };

  const toggle = async (hook) => { await toggleWebhook(hook.id, !hook.active); refresh(); };
  const remove = async (id, url) => { if (confirm('Delete this webhook?')) { await deleteWebhook(id); logActivity('Webhook removed', url); refresh(); } };

  if (error === 'SETUP') {
    return (
      <Section title="Webhook Manager">
        <p className="text-[13px] text-kxmist">
          Run <code className="text-white font-mono">supabase/migrations/004_webhooks.sql</code> in your Supabase SQL Editor to enable this.
        </p>
      </Section>
    );
  }

  return (
    <Section title="Webhook Manager" desc="Outbound event triggers. Configuration is real and saved — delivery history isn't available yet since nothing dispatches these events yet.">
      <Notice error={error && error !== 'SETUP' ? error : ''} />

      <div className="flex flex-col gap-2.5 mb-5">
        {hooks === null && <SkeletonRows rows={2} label="Loading webhooks" />}
        {hooks !== null && hooks.length === 0 && <p className="text-[13px] text-kxmist">No webhooks configured.</p>}
        {hooks?.map((h) => (
          <div key={h.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-mono truncate max-w-xs">{h.url}</p>
              <p className="text-[12px] text-kxmist">{h.events.join(', ') || 'No events selected'}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button onClick={() => toggle(h)} className={`text-[12.5px] ${h.active ? 'text-emerald-300' : 'text-kxmist'}`}>{h.active ? 'Active' : 'Paused'}</button>
              <button onClick={() => remove(h.id, h.url)} className="text-kxmist hover:text-red-400"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
      </div>

      {showForm ? (
        <div className="flex flex-col gap-4">
          <Input label="Payload URL" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourapp.com/webhooks/kingxtech" />
          <div>
            <span className="block text-[13px] font-medium text-white/85 mb-2">Events</span>
            <div className="flex flex-wrap gap-2">
              {WEBHOOK_EVENTS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => toggleEvent(e)}
                  className={`text-[12.5px] font-mono px-3 py-1.5 rounded-full border ${
                    events.includes(e) ? 'border-kxpurple bg-kxpurple/15 text-white' : 'border-white/12 text-kxmist'
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-3">
            <Button variant="glow" onClick={create} loading={saving} disabled={!url}>Save webhook</Button>
            <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button variant="subtle" onClick={() => setShowForm(true)}><Plus size={14} /> Add webhook</Button>
      )}
    </Section>
  );
}

/* ================= Tab 4: Community Profile ================= */

function CommunityTab() {
  const [stats, setStats] = useState(null);
  const [identities, setIdentities] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const s = await getCommunityStats();
    setStats(s);
    const { data } = await getLinkedIdentities();
    setIdentities(data?.identities || []);
  };
  useEffect(() => { refresh(); }, []);

  const discord = identities ? findIdentity(identities, 'discord') : null;

  const connectDiscord = async () => {
    setError(''); setBusy(true);
    const { error: linkError } = await linkProvider('discord', 'https://auth.kingxtech.name.ng/console');
    setBusy(false);
    if (linkError) setError(`${linkError.message} (enable "manual linking" + Discord provider in Supabase → Authentication)`);
  };

  const disconnectDiscord = async () => {
    setBusy(true);
    await unlinkProvider(discord);
    setBusy(false);
    refresh();
  };

  if (!stats) return <Section title="Community"><SkeletonLines lines={3} label="Loading community" /></Section>;

  return (
    <>
      <Section title="Your ecosystem profile" desc="Plain facts from your account — no invented scoring.">
        <div className="grid sm:grid-cols-2 gap-3">
          <Fact label="Account created" value={stats.accountCreated.toLocaleDateString()} />
          <Fact label="Email confirmed" value={stats.emailConfirmed ? 'Yes' : 'No'} good={stats.emailConfirmed} />
          <Fact label="Two-factor authentication" value={stats.mfaEnabled ? 'Enabled' : 'Disabled'} good={stats.mfaEnabled} />
          <Fact label="Developer profile" value={stats.profileComplete ? 'Complete' : 'Incomplete'} good={stats.profileComplete} />
          <Fact label="Projects tracked" value={String(stats.projectCount)} good={stats.projectCount > 0} />
        </div>
      </Section>

      <Section title="Badges">
        <div className="grid sm:grid-cols-3 gap-3">
          {stats.badges.map((b) => (
            <div key={b.id} className={`rounded-lg border px-4 py-3.5 ${b.earned ? 'border-kxblue/40 bg-kxblue/8' : 'border-white/8 bg-white/[0.015] opacity-50'}`}>
              <p className="text-[13.5px] font-medium flex items-center gap-2">
                {b.earned ? <Check size={14} className="text-kxblue" /> : <Lock size={13} className="text-kxmistdim" />}
                {b.label}
              </p>
              <p className="text-[12px] text-kxmist mt-1">{b.desc}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Discord" desc="Link your Discord identity to show it on your profile.">
        <Notice error={error} />
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3.5">
          <div>
            <p className="text-sm font-medium">{discord ? `Connected as ${discord.identity_data?.full_name || discord.identity_data?.name || 'linked account'}` : 'Not connected'}</p>
            <p className="text-[12.5px] text-kxmist">Requires the Discord provider enabled in your Supabase project</p>
          </div>
          {discord ? (
            <button onClick={disconnectDiscord} disabled={busy} className="text-[13px] text-red-400 hover:text-red-300">Disconnect</button>
          ) : (
            <Button variant="subtle" onClick={connectDiscord} loading={busy}>Connect</Button>
          )}
        </div>
      </Section>
    </>
  );
}

/* ================= Tab 5: KX Cloud ================= */

function CloudConsoleTab() {
  const [sub, setSub] = useState('database');
  const SUBS = [
    { id: 'database', label: 'Database', icon: TerminalSquare },
    { id: 'env', label: 'Env Vars', icon: KeyRound },
  ];
  return (
    <>
      <div className="flex flex-wrap gap-2 mb-5">
        {SUBS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setSub(id)} className={`flex items-center gap-2 px-3 py-2 rounded-full text-[12.5px] whitespace-nowrap border transition-colors ${
            sub === id ? 'border-kxblue bg-kxblue/10 text-white' : 'border-white/12 text-kxmist hover:border-white/25'
          }`}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>
      {sub === 'database' && <DatabaseSubTab />}
      {sub === 'env' && <EnvVarsSubTab />}
    </>
  );
}

function EnvVarsSubTab() {
  const [vars, setVars] = useState(null);
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState({});

  const needsSetup = (e) => /relation .*env_vars.* does not exist/i.test(e.message || '');

  const refresh = async () => {
    const { data, error: listError } = await listEnvVars();
    if (listError) { setError(needsSetup(listError) ? 'SETUP' : listError.message); return; }
    setVars(data);
  };
  useEffect(() => { refresh(); }, []);

  const save = async () => {
    if (!key.trim()) return;
    setError(''); setSaving(true);
    const { error: saveError } = await upsertEnvVar(key.trim(), value, isPublic);
    setSaving(false);
    if (saveError) { setError(friendlyError(saveError)); return; }
    setKey(''); setValue(''); setIsPublic(false);
    refresh();
  };

  const remove = async (id) => { if (confirm('Delete this variable?')) { await deleteEnvVar(id); refresh(); } };
  const toggleReveal = (id) => setRevealed((r) => ({ ...r, [id]: !r[id] }));

  if (error === 'SETUP') {
    return (
      <Section title="Environment variables">
        <p className="text-[13px] text-kxmist">
          Run <code className="text-white font-mono">supabase/migrations/014_env_vars.sql</code> (and <code className="text-white font-mono">022_env_vars_public_flag.sql</code>) in your Supabase SQL Editor to enable this.
        </p>
      </Section>
    );
  }

  return (
    <Section title="Environment variables" desc="Settings shared by all your projects. They are available to your project builds and server code (process.env.NAME). Stored as plain text, so this is not a vault. A variable marked Public is also visible to anyone who opens your published sites (as window.KX_ENV), so never mark a real secret as Public. A variable with the same name set inside a project overrides this one.">
      <Notice error={error && error !== 'SETUP' ? error : ''} />

      <div className="flex flex-col gap-2.5 mb-5">
        {vars === null && <SkeletonRows rows={2} label="Loading variables" />}
        {vars !== null && vars.length === 0 && <p className="text-[13px] text-kxmist">No variables yet. Add your first one below.</p>}
        {vars?.map((v) => (
          <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3">
            <div className="font-mono text-[13px] flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 break-all">
              <span className="text-kxblue">{v.key}</span>
              <span className="text-kxmist"> = </span>
              <span>{revealed[v.id] ? v.value : '••••••••'}</span>
              {v.is_public && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-sans">Public</span>}
            </div>
            <div className="flex items-center gap-1 text-kxmist shrink-0">
              <button onClick={() => toggleReveal(v.id)} className="min-h-11 px-2 text-[12px] hover:text-white">{revealed[v.id] ? 'Hide' : 'Reveal'}</button>
              <button onClick={() => remove(v.id)} aria-label={`Delete ${v.key}`} className="min-h-11 min-w-11 inline-flex items-center justify-center hover:text-red-400"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Key" value={key} onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} placeholder="MY_API_KEY" />
        <Input label="Value" value={value} onChange={(e) => setValue(e.target.value)} placeholder="value" />
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap mt-3">
        <label className="flex items-center gap-2 text-[12.5px] text-kxmist cursor-pointer select-none min-h-11">
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="h-4 w-4" />
          Public (visible on your published site)
        </label>
        <Button variant="glow" onClick={save} loading={saving} disabled={!key.trim()}><Plus size={14} /> Set</Button>
      </div>
    </Section>
  );
}

function DatabaseSubTab() {
  const [query, setQuery] = useState('select * from projects limit 10');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  const needsSetup = (e) => /function .*run_readonly_query.* does not exist/i.test(e.message || '');

  const run = async () => {
    setError(''); setRunning(true); setRows(null);
    const { data, error: queryError } = await runReadonlyQuery(query);
    setRunning(false);
    if (queryError) {
      setError(needsSetup(queryError) ? 'SETUP' : queryError.message);
      return;
    }
    setRows(data || []);
  };

  const browse = (table) => setQuery(`select * from ${table} limit 50`);
  const columns = rows && rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <>
      <Section
        title="SQL editor"
        desc="Runs a real, read-only query against your own Supabase data — Row Level Security still applies, so this only ever sees what your account can already see."
      >
        {error === 'SETUP' ? (
          <p className="text-[13px] text-kxmist">
            Run <code className="text-white font-mono">supabase/migrations/006_readonly_sql.sql</code> in your Supabase SQL Editor to enable this.
          </p>
        ) : (
          <>
            <Notice error={error} />
            <div className="flex flex-wrap gap-2 mb-3">
              {KNOWN_TABLES.map((t) => (
                <button
                  key={t}
                  onClick={() => browse(t)}
                  className="flex items-center gap-1.5 text-[12px] font-mono px-2.5 py-1.5 rounded-full border border-white/12 text-kxmist hover:border-white/25 hover:text-white"
                >
                  <Table2 size={12} /> {t}
                </button>
              ))}
            </div>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              rows={4}
              spellCheck={false}
              className="w-full rounded-lg border border-white/12 bg-black/30 px-3.5 py-2.5 text-[13px] font-mono outline-none focus:border-kxblue resize-y mb-3"
            />
            <Button variant="glow" onClick={run} loading={running} disabled={!query.trim()}>
              <Play size={13} /> Run query
            </Button>

            {rows !== null && (
              <div className="mt-5 overflow-x-auto">
                {rows.length === 0 ? (
                  <p className="text-[13px] text-kxmist">Query ran fine — no rows returned.</p>
                ) : (
                  <table className="w-full text-[12.5px] border-collapse">
                    <thead>
                      <tr className="border-b border-white/10">
                        {columns.map((c) => (
                          <th key={c} className="text-left font-mono font-medium text-kxmist px-3 py-2 whitespace-nowrap">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => (
                        <tr key={i} className="border-b border-white/6">
                          {columns.map((c) => (
                            <td key={c} className="px-3 py-2 font-mono whitespace-nowrap max-w-xs truncate">
                              {typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '—')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="Security model" desc="What this can and can't do.">
        <ul className="flex flex-col gap-2 text-[13px] text-kxmist">
          <li className="flex gap-2"><Check size={14} className="text-emerald-300 shrink-0 mt-0.5" /> Runs as you — Row Level Security still filters every result</li>
          <li className="flex gap-2"><Check size={14} className="text-emerald-300 shrink-0 mt-0.5" /> Only a single SELECT statement is allowed</li>
          <li className="flex gap-2"><X size={14} className="text-red-400 shrink-0 mt-0.5" /> No INSERT / UPDATE / DELETE / DROP / ALTER — rejected outright</li>
          <li className="flex gap-2"><X size={14} className="text-red-400 shrink-0 mt-0.5" /> No access to other users' rows, or tables your account can't already read</li>
        </ul>
      </Section>
    </>
  );
}