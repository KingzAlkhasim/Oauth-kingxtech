import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import DashboardShell from '../components/DashboardShell';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import { listProjects } from '../lib/projects';
import { supabase } from '../lib/supabase';
import { Card, Badge, Button } from '../components/ui';
import { siteUrl } from '../lib/apiBase';
import { ArrowUpRight, ArrowUp, Sparkles, User, Settings as SettingsIcon, FolderKanban, Plus, ShieldAlert, X } from 'lucide-react';
import { redirectWithSession } from '../lib/ssoHandoff';
import { safeInternalPath, safeSsoTarget } from '../lib/safeRedirect';

export default function Welcome() {
  useSeo({ title: 'Welcome — KingxTech', noindex: true });
  useRequireAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirect = searchParams.get('redirect');
  const safeInternal = safeInternalPath(redirect);
  const safeSso = safeSsoTarget(redirect);
  const [projects, setProjects] = useState(null);
  const [mfaEnabled, setMfaEnabled] = useState(null); // null = still checking
  const [dismissed, setDismissed] = useState(false);
  const [user, setUser] = useState(null);
  const [explore, setExplore] = useState(null);

  useEffect(() => {
    if (safeInternal) {
      navigate(safeInternal, { replace: true });
      return;
    }
    if (safeSso) {
      void redirectWithSession(safeSso);
      return;
    }
    listProjects().then(({ data, error }) => setProjects(error ? [] : data.slice(0, 3)));
    supabase.auth.mfa.listFactors().then(({ data }) => {
      setMfaEnabled(!!data?.totp?.find((f) => f.status === 'verified'));
    });
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    supabase.rpc('list_explore_projects', { p_limit: 6 }).then(({ data, error }) => setExplore(error ? [] : data || []));
  }, [navigate, safeInternal, safeSso]);

  const displayName = user?.user_metadata?.full_name || user?.user_metadata?.user_name || user?.email?.split('@')[0];
  // last_sign_in_at sits within a couple seconds of created_at on the very
  // first sign-in that follows account creation — a meaningful gap between
  // them means this is a genuinely later, separate login.
  const isReturning =
    user?.last_sign_in_at &&
    user?.created_at &&
    new Date(user.last_sign_in_at).getTime() - new Date(user.created_at).getTime() > 2 * 60 * 1000;

  return (
    <DashboardShell>
      {mfaEnabled === false && !dismissed && (
        <div className="flex items-start gap-3 rounded-[20px] border border-amber-400/25 bg-amber-400/8 px-5 py-4 mb-8">
          <ShieldAlert size={18} className="text-amber-300 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-[13.5px] font-medium">Add two-factor authentication</p>
            <p className="text-[12.5px] text-kxmist mt-0.5">Your account doesn't have 2FA enabled yet — it takes under a minute in Settings → Security.</p>
          </div>
          <Link to="/settings" className="text-[13px] text-amber-300 hover:text-amber-200 shrink-0 mt-0.5">Enable now</Link>
          <button onClick={() => setDismissed(true)} className="text-kxmist hover:text-white shrink-0"><X size={15} /></button>
        </div>
      )}
      <div className="animate-fade-up">
        <span className="font-mono text-[11px] uppercase tracking-widest text-kxmist">
          {isReturning ? 'Welcome back' : 'Account created'}
        </span>
        <h1 className="font-display text-3xl font-semibold mt-2 mb-2">
          {isReturning ? `Welcome back${displayName ? `, ${displayName}` : ''}.` : 'Welcome to KingxTech.'}
        </h1>
        <p className="text-kxmist max-w-lg">
          {isReturning
            ? 'Good to see you again — jump back into a product, or check your projects below.'
            : 'Your account is ready. Jump into a product, or finish setting up your developer profile.'}
        </p>
      </div>

      <button
        type="button"
        onClick={() => redirectWithSession('kxpertai.kingxtech.name.ng')}
        aria-label="Open K-XpertAI chat"
        className="group mt-8 w-full text-left rounded-[22px] border border-white/10 bg-white/[0.03] hover:border-kxblue/50 hover:bg-white/[0.05] transition-colors p-4 sm:p-5"
      >
        <span className="flex items-center gap-2 text-[13px] text-kxmist mb-3">
          <Sparkles size={15} className="text-kxpurple" /> K-XpertAI
        </span>
        <span className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/30 pl-4 pr-2 py-2">
          <span className="flex-1 min-w-0 text-[15px] text-kxmist truncate">What do you want to build today?</span>
          <span className="w-10 h-10 rounded-xl bg-kx-gradient grid place-items-center shrink-0 group-hover:scale-105 transition-transform">
            <ArrowUp size={18} />
          </span>
        </span>
      </button>

      <div className="grid sm:grid-cols-2 gap-5 mt-5">
        <Card className="p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg">K-XpertAI</h3>
            <Badge tone="live">Live</Badge>
          </div>
          <p className="text-[13.5px] text-kxmist leading-relaxed">Chat-first AI assistant with code generation and live artifacts.</p>
          <button
            onClick={() => redirectWithSession('kxpertai.kingxtech.name.ng')}
            className="inline-flex items-center gap-1.5 text-[13px] text-kxblue mt-1"
          >
            Open K-XpertAI <ArrowUpRight size={13} />
          </button>
        </Card>
        <Card className="p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg">SynthCode IDE</h3>
            <Badge tone="beta">Early access</Badge>
          </div>
          <p className="text-[13.5px] text-kxmist leading-relaxed">AI-native code editor with live preview and inline assistance.</p>
          <button
            onClick={() => redirectWithSession('synthcode.kingxtech.name.ng')}
            className="inline-flex items-center gap-1.5 text-[13px] text-kxblue mt-1"
          >
            Open SynthCode <ArrowUpRight size={13} />
          </button>
        </Card>
      </div>

      <div className="grid sm:grid-cols-2 gap-5 mt-5">
        <Link to="/settings">
          <Card className="p-5 flex items-center gap-3 hover:border-white/25 transition-colors">
            <User size={18} className="text-kxpurple" />
            <div>
              <p className="text-sm font-medium">Developer profile</p>
              <p className="text-[12.5px] text-kxmist">Role, tech stack, experience level</p>
            </div>
          </Card>
        </Link>
        <Link to="/settings">
          <Card className="p-5 flex items-center gap-3 hover:border-white/25 transition-colors">
            <SettingsIcon size={18} className="text-kxblue" />
            <div>
              <p className="text-sm font-medium">Account settings</p>
              <p className="text-[12.5px] text-kxmist">Security, sessions, API keys</p>
            </div>
          </Card>
        </Link>
      </div>

      <div className="flex items-center justify-between mt-12 mb-4">
        <h2 className="font-display text-lg font-medium">Your projects</h2>
        <Link to="/projects" className="text-[13px] text-kxblue">View all</Link>
      </div>

      {projects === null && <p className="text-sm text-kxmist">Loading…</p>}

      {projects !== null && projects.length === 0 && (
        <Card className="p-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <FolderKanban size={18} className="text-kxmist" />
            <p className="text-[13.5px] text-kxmist">Nothing tracked yet across the ecosystem.</p>
          </div>
          <Link to="/projects"><Button variant="subtle"><Plus size={14} /> Add project</Button></Link>
        </Card>
      )}

      {projects !== null && projects.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Link to="/projects" key={p.id}>
              <Card className="p-5 flex flex-col gap-2 hover:border-white/25 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-mono text-kxmist">{p.product}</span>
                  <Badge tone={p.status === 'active' ? 'live' : p.status === 'paused' ? 'beta' : 'default'}>{p.status}</Badge>
                </div>
                <p className="text-sm font-medium">{p.name}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mt-12 mb-4">
        <h2 className="font-display text-lg font-medium">Explore</h2>
      </div>
      {explore !== null && explore.length === 0 && (
        <Card className="p-5">
          <p className="text-[13.5px] text-kxmist leading-relaxed">No shared projects yet. Publish one of yours and turn on <span className="text-white">Show in Explore</span> in its settings to be the first.</p>
        </Card>
      )}
      {explore !== null && explore.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {explore.map((p) => (
            <a key={p.id} href={siteUrl(`/${p.slug}/`)} target="_blank" rel="noreferrer">
              <Card className="p-5 h-full flex flex-col gap-2 hover:border-white/25 transition-colors">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-kxmist truncate">{p.product}</span>
                  <Badge tone="live">Live</Badge>
                </div>
                <p className="text-[15px] font-medium truncate">{p.name}</p>
                {p.description && <p className="text-[12.5px] text-kxmist leading-relaxed line-clamp-2">{p.description}</p>}
                <span className="inline-flex items-center gap-1 text-[12.5px] text-kxblue mt-auto pt-1">Visit site <ArrowUpRight size={12} /></span>
              </Card>
            </a>
          ))}
        </div>
      )}
    </DashboardShell>
  );
}
