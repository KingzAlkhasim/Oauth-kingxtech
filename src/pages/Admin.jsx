import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import DashboardShell from '../components/DashboardShell';
import { Card, Button, Badge, SkeletonRows } from '../components/ui';
import { adminListAccounts, adminSetSuspension } from '../lib/account';
import { adminListFlags, adminResolveFlag, warnFlagByEmail } from '../lib/abuse';
import { adminGetServerOwner, adminSetServerAllowance } from '../lib/serverUsage';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import useIsAdmin, {
  TICKET_STATUSES, adminListTickets, adminListReplies, adminReply, adminSetStatus, adminAuditLog,
  FORM_TYPES, FORM_STATUSES, adminListForms, adminSetFormStatus,
} from '../lib/admin';
import { friendlyError } from '../lib/errors';

const label = (s) => String(s || '').replace('_', ' ');

function TicketThread({ ticket, onChanged }) {
  const [replies, setReplies] = useState(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: e } = await adminListReplies(ticket.id);
    if (e) setError(friendlyError(e)); else setReplies(data || []);
  }, [ticket.id]);
  useEffect(() => { load(); }, [load]);

  const send = async () => {
    if (!body.trim()) return;
    setBusy(true); setError('');
    const { error: e } = await adminReply(ticket.id, body.trim());
    setBusy(false);
    if (e) { setError(friendlyError(e)); return; }
    setBody(''); await load(); onChanged();
  };

  const setStatus = async (status) => {
    setBusy(true); setError('');
    const { error: e } = await adminSetStatus(ticket.id, status);
    setBusy(false);
    if (e) { setError(friendlyError(e)); return; }
    onChanged();
  };

  return (
    <div className="mt-3 pt-3 border-t border-kxfg/10 flex flex-col gap-3">
      <p className="text-[13px] whitespace-pre-wrap break-words">{ticket.message}</p>
      {replies?.map((r) => (
        <div key={r.id} className={`rounded-lg px-3 py-2 text-[13px] whitespace-pre-wrap break-words ${r.is_admin ? 'bg-kxpurple/10 border border-kxpurple/20' : 'bg-kxfg/[0.03] border border-kxfg/10'}`}>
          <p className="text-[11px] text-kxmist mb-1">{r.is_admin ? 'You (admin)' : 'User'} · {new Date(r.created_at).toLocaleString()}</p>
          {r.body}
        </div>
      ))}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={5000}
        placeholder="Write a reply…"
        className="w-full rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3.5 py-2.5 text-sm outline-none focus:border-kxblue resize-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="glow" onClick={send} loading={busy} disabled={busy || !body.trim()}>Send reply</Button>
        {TICKET_STATUSES.filter((s) => s !== ticket.status).map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => setStatus(s)} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">
            Mark {label(s)}
          </button>
        ))}
      </div>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
    </div>
  );
}

function SupportInbox() {
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('active');
  const [openId, setOpenId] = useState(null);

  const refresh = useCallback(async () => {
    const { data, error: e } = await adminListTickets();
    if (e) setError(friendlyError(e)); else setTickets(data || []);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const visible = (tickets || []).filter((t) => filter === 'all' || t.status === 'open' || t.status === 'in_progress');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {[['active', 'Needs attention'], ['all', 'All']].map(([key, text]) => (
          <button key={key} type="button" onClick={() => setFilter(key)} className={`min-h-11 px-4 rounded-full text-[12.5px] border ${filter === key ? 'border-kxblue text-kxfg bg-kxfg/5' : 'border-kxfg/10 text-kxmist'}`}>{text}</button>
        ))}
      </div>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      {tickets === null && !error && <SkeletonRows rows={4} label="Loading tickets" />}
      {tickets && visible.length === 0 && <p className="text-[13px] text-kxmist">Nothing here.</p>}
      {visible.map((t) => (
        <Card key={t.id} className="p-4 rounded-xl">
          <button type="button" onClick={() => setOpenId(openId === t.id ? null : t.id)} className="w-full text-left flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium break-words">{t.subject}</p>
              <p className="text-[12px] text-kxmist break-words">{t.category} · {t.user_name || t.user_email} · {t.user_email} · {new Date(t.created_at).toLocaleString()}{t.reply_count > 0 ? ` · ${t.reply_count} repl${t.reply_count === 1 ? 'y' : 'ies'}` : ''}</p>
            </div>
            <Badge tone={t.status === 'open' ? 'beta' : 'default'}>{label(t.status)}</Badge>
          </button>
          {openId === t.id && <TicketThread ticket={t} onChanged={refresh} />}
        </Card>
      ))}
    </div>
  );
}

// Raise or lower one account's project-server allowance (a multiplier on the plan limits, 0 to 5).
function ServerAllowance({ userId }) {
  const [info, setInfo] = useState(undefined); // undefined = loading, null = unavailable
  const [value, setValue] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      const d = await adminGetServerOwner(userId);
      setInfo(d); setValue(String(d.controls.multiplier));
    } catch { setInfo(null); }
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 5) { setMessage('Use a number from 0 to 5.'); return; }
    setBusy(true); setMessage('');
    try { await adminSetServerAllowance(userId, n); setMessage('Saved.'); await load(); } catch (e) { setMessage(friendlyError(e)); }
    setBusy(false);
  };

  if (info === undefined) return <p className="text-kxmist">Loading server allowance…</p>;
  if (info === null) return <p className="text-kxmist">Server allowance is not available.</p>;
  const hrs = info.overview ? Math.round((info.overview.meters.hours.used / 3600000) * 10) / 10 : 0;
  const cap = info.overview && info.overview.meters.hours.limit ? Math.round((info.overview.meters.hours.limit / 3600000) * 10) / 10 : null;
  return (
    <div className="rounded-lg border border-kxfg/10 p-3 flex flex-col gap-2">
      <p className="font-medium">Server allowance</p>
      {info.overview
        ? <p className="text-kxmist">This month: {hrs} h{cap ? ` of ${cap} h` : ''} used. The multiplier scales every server limit on their plan (1 = normal).</p>
        : <p className="text-kxmist">This account is not on a plan with project servers.</p>}
      <div className="flex items-center gap-2">
        <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" aria-label="Allowance multiplier" className="w-24 rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3 py-2 text-sm outline-none focus:border-kxblue" />
        <Button variant="subtle" onClick={save} loading={busy} disabled={busy}>Save</Button>
        {[1, 2, 3].map((n) => <button key={n} type="button" onClick={() => setValue(String(n))} className="min-h-11 px-3 rounded-full text-[12px] border border-kxfg/10 text-kxmist">{n}x</button>)}
      </div>
      {message && <p className={message === 'Saved.' ? 'text-kxmist' : 'text-red-400'}>{message}</p>}
    </div>
  );
}

const PRODUCT_TEXT = { kingxtech: 'KingxTech user', altrobots: 'AltroBots user only', both: 'KingxTech and AltroBots' };
const PRODUCT_FILTERS = [['all', 'All'], ['kingxtech', 'KingxTech'], ['altrobots', 'AltroBots only'], ['both', 'Both']];

function AccountRow({ account, onChanged }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const change = async (suspend) => {
    if (suspend && reason.trim().length < 3) { setError('Give a reason first.'); return; }
    if (suspend && !window.confirm(`Suspend ${account.email}? They will be blocked and their sites go offline.`)) return;
    setBusy(true); setError('');
    const { error: e } = await adminSetSuspension(account.user_id, suspend, reason.trim());
    setBusy(false);
    if (e) { setError(friendlyError(e)); return; }
    setReason(''); setOpen(false); onChanged();
  };

  return (
    <Card className="p-4 rounded-xl">
      <button type="button" onClick={() => setOpen(!open)} className="w-full text-left flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium break-words">{account.full_name || account.email}</p>
          {account.product_use && <p className="text-[12px] text-kxpurple">{PRODUCT_TEXT[account.product_use]}{account.altrobots_plan ? ` · AltroBots ${account.altrobots_plan}` : ''}{account.signup_origin ? ` · signed up on ${account.signup_origin === 'altrobots' ? 'AltroBots' : 'KingxTech'}` : ''}</p>}
          <p className="text-[12px] text-kxmist break-words">{account.email} · {account.plan} · {account.project_count} project{Number(account.project_count) === 1 ? '' : 's'} · {account.ai_requests_30d} AI requests (30d)</p>
        </div>
        <Badge tone={account.suspended ? 'beta' : 'default'}>{account.suspended ? 'suspended' : 'active'}</Badge>
      </button>
      {open && (
        <div className="mt-3 pt-3 border-t border-kxfg/10 flex flex-col gap-3 text-[12.5px]">
          <p className="text-kxmist">Joined {new Date(account.created_at).toLocaleDateString()} · Last sign-in {account.last_sign_in_at ? new Date(account.last_sign_in_at).toLocaleString() : 'never'}</p>
          <ServerAllowance userId={account.user_id} />
          {account.suspended ? (
            <>
              <p className="break-words">Suspended {account.suspended_at ? new Date(account.suspended_at).toLocaleString() : ''}. Reason: {account.suspended_reason}</p>
              <Button variant="subtle" className="self-start" onClick={() => change(false)} loading={busy} disabled={busy}>Reinstate account</Button>
            </>
          ) : (
            <>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="Reason for suspension (shown to the user)" className="w-full rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3.5 py-2.5 text-sm outline-none focus:border-kxblue resize-none" />
              <Button variant="glow" className="self-start" onClick={() => change(true)} loading={busy} disabled={busy}>Suspend account</Button>
            </>
          )}
          {error && <p className="text-red-400">{error}</p>}
        </div>
      )}
    </Card>
  );
}

function Accounts() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [product, setProduct] = useState('all');
  const refresh = useCallback(async () => {
    const { data, error: e } = await adminListAccounts();
    if (e) setError(friendlyError(e)); else setRows(data || []);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const q = query.trim().toLowerCase();
  const visible = (rows || []).filter((r) => (!q || `${r.email} ${r.full_name || ''}`.toLowerCase().includes(q))
    && (product === 'all' || r.product_use === product));
  const counts = (rows || []).reduce((m, r) => { if (r.product_use) m[r.product_use] = (m[r.product_use] || 0) + 1; return m; }, {});

  return (
    <div className="flex flex-col gap-3">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email" className="w-full rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3.5 py-2.5 text-sm outline-none focus:border-kxblue" />
      {rows?.[0]?.product_use !== undefined && (
        <div className="flex flex-wrap gap-2">
          {PRODUCT_FILTERS.map(([key, text]) => (
            <button key={key} type="button" onClick={() => setProduct(key)} className={`min-h-11 px-4 rounded-full text-[12.5px] border ${product === key ? 'border-kxblue text-kxfg bg-kxfg/5' : 'border-kxfg/10 text-kxmist'}`}>{text}{key !== 'all' ? ` (${counts[key] || 0})` : ''}</button>
          ))}
        </div>
      )}
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      {rows === null && !error && <SkeletonRows rows={5} avatar label="Loading accounts" />}
      {rows && visible.length === 0 && <p className="text-[13px] text-kxmist">No accounts match.</p>}
      {visible.map((a) => <AccountRow key={a.user_id} account={a} onChanged={refresh} />)}
    </div>
  );
}

const SEVERITY_TONE = { high: 'beta', medium: 'default', low: 'default' };
const VERDICT_TEXT = { likely_abuse: 'AI: likely abuse', likely_fine: 'AI: likely fine', unclear: 'AI: unclear' };

function FlagCard({ flag, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [suspending, setSuspending] = useState(false);
  const [warning, setWarning] = useState(false);
  const [warnNote, setWarnNote] = useState('');
  const [warned, setWarned] = useState(false);

  const warn = async () => {
    setBusy(true); setError('');
    try {
      await warnFlagByEmail(flag.id, warnNote.trim());
      setWarned(true); setWarning(false); setWarnNote('');
    } catch (e) { setError(friendlyError(e)); }
    setBusy(false);
  };

  const resolve = async (decision) => {
    setBusy(true); setError('');
    const { error: e } = await adminResolveFlag(flag.id, decision, '');
    setBusy(false);
    if (e) { setError(friendlyError(e)); return; }
    onChanged();
  };

  const suspend = async () => {
    if (reason.trim().length < 3) { setError('Give a reason first.'); return; }
    setBusy(true); setError('');
    const { error: e1 } = await adminSetSuspension(flag.user_id, true, reason.trim());
    if (e1) { setBusy(false); setError(friendlyError(e1)); return; }
    const { error: e2 } = await adminResolveFlag(flag.id, 'confirmed', `Suspended: ${reason.trim()}`);
    setBusy(false);
    if (e2) { setError(friendlyError(e2)); return; }
    onChanged();
  };

  const isNew = flag.status === 'new';
  return (
    <Card className="p-4 rounded-xl flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={SEVERITY_TONE[flag.severity]}>{flag.severity}</Badge>
        <span className="text-[13px] font-medium">{String(flag.category).replace('_', ' ')}</span>
        <span className="text-[11.5px] text-kxmist">{flag.source === 'ai_prompt' ? 'AI prompt' : 'Published site'}{flag.hit_count > 1 ? ` · seen ${flag.hit_count}x` : ''}</span>
        {flag.ai_verdict && <span className="text-[11.5px] text-kxpurple">{VERDICT_TEXT[flag.ai_verdict]}</span>}
        {!isNew && <span className="text-[11.5px] text-kxmist">· {String(flag.status).replace('_', ' ')}</span>}
      </div>
      <p className="text-[12.5px] text-kxmist break-words">
        {flag.user_name || flag.user_email} · {flag.user_email}{flag.project_name ? ` · project: ${flag.project_name}` : ''} · {new Date(flag.last_seen_at).toLocaleString()}
        {Number(flag.user_open_flags) > 1 ? ` · ${flag.user_open_flags} open flags for this user` : ''}{flag.user_suspended ? ' · already suspended' : ''}
      </p>
      {flag.excerpt ? (
        <p className="rounded-lg border border-kxfg/10 bg-kxfg/[0.03] px-3 py-2 text-[12.5px] font-mono whitespace-pre-wrap break-words">{flag.excerpt}</p>
      ) : (
        <p className="text-[12px] text-kxmist">Text not stored for this category.</p>
      )}
      {flag.ai_reason && <p className="text-[12.5px] break-words">{flag.ai_reason}</p>}
      {isNew && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => resolve('dismissed')} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">Dismiss (false alarm)</button>
            <button type="button" disabled={busy} onClick={() => resolve('confirmed')} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">Confirm abuse</button>
            <button type="button" disabled={busy || warned} onClick={() => setWarning(!warning)} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-amber-500/30 text-amber-300 hover:text-amber-200 disabled:opacity-50">{warned ? 'Warning sent' : 'Warn by email…'}</button>
            {!flag.user_suspended && (
              <button type="button" disabled={busy} onClick={() => setSuspending(!suspending)} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-red-500/30 text-red-300 hover:text-red-200 disabled:opacity-50">Suspend account…</button>
            )}
          </div>
          {warning && (
            <>
              <p className="text-[12px] text-kxmist">Sends a standard warning to {flag.user_email}. It never quotes their prompt. Add a note if you want.</p>
              <textarea value={warnNote} onChange={(e) => setWarnNote(e.target.value)} rows={2} maxLength={500} placeholder="Optional note to include" className="w-full rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3.5 py-2.5 text-sm outline-none focus:border-kxblue resize-none" />
              <Button variant="glow" className="self-start" onClick={warn} loading={busy} disabled={busy}>Send warning</Button>
            </>
          )}
          {suspending && (
            <>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="Reason (shown to the user)" className="w-full rounded-lg border border-kxfg/12 bg-kxfg/[0.02] px-3.5 py-2.5 text-sm outline-none focus:border-kxblue resize-none" />
              <Button variant="glow" className="self-start" onClick={suspend} loading={busy} disabled={busy}>Suspend and confirm flag</Button>
            </>
          )}
        </div>
      )}
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
    </Card>
  );
}

function Flags() {
  const [view, setView] = useState('open');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const { data, error: e } = await adminListFlags(view);
    if (e) setError(friendlyError(e)); else { setError(''); setRows(data || []); }
  }, [view]);
  useEffect(() => { setRows(null); refresh(); }, [refresh]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {[['open', 'Needs review'], ['all', 'All']].map(([key, text]) => (
          <button key={key} type="button" onClick={() => setView(key)} className={`min-h-11 px-4 rounded-full text-[12.5px] border ${view === key ? 'border-kxblue text-kxfg bg-kxfg/5' : 'border-kxfg/10 text-kxmist'}`}>{text}</button>
        ))}
      </div>
      <p className="text-[12px] text-kxmist leading-relaxed">Flags come from automatic checks on AI prompts and published sites. A flag is a reason to look, not proof. Items the AI judged harmless and low-risk are tucked under "All".</p>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      {rows === null && !error && <SkeletonRows rows={3} label="Loading flags" />}
      {rows?.length === 0 && <p className="text-[13px] text-kxmist">Nothing to review.</p>}
      {rows?.map((f) => <FlagCard key={f.id} flag={f} onChanged={refresh} />)}
    </div>
  );
}

const FORM_FIELDS = [['message', 'Message'], ['product', 'Product'], ['issue', 'Issue'], ['company', 'Company'], ['proposal', 'Proposal']];

function FormCard({ form, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setStatus = async (status) => {
    setBusy(true); setError('');
    const { error: e } = await adminSetFormStatus(form.id, status);
    setBusy(false);
    if (e) { setError(friendlyError(e)); return; }
    onChanged();
  };
  return (
    <Card className="p-4 rounded-xl flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={form.status === 'new' ? 'beta' : 'default'}>{form.status}</Badge>
        <span className="text-[13px] font-medium">{label(form.form_type)}</span>
        <span className="text-[11.5px] text-kxmist">{new Date(form.created_at).toLocaleString()}</span>
      </div>
      <p className="text-[12.5px] text-kxmist break-words">
        {form.name ? `${form.name} · ` : ''}{form.email ? <a href={`mailto:${form.email}`} className="text-kxblue">{form.email}</a> : 'no email'}
      </p>
      {FORM_FIELDS.filter(([k]) => form[k]).map(([k, text]) => (
        <p key={k} className="text-[12.5px] break-words whitespace-pre-wrap"><span className="text-kxmist">{text}: </span>{form[k]}</p>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        {FORM_STATUSES.filter((st) => st !== form.status).map((st) => (
          <button key={st} type="button" disabled={busy} onClick={() => setStatus(st)} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">Mark {st}</button>
        ))}
      </div>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
    </Card>
  );
}

function Forms() {
  const [type, setType] = useState('all');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const { data, error: e } = await adminListForms(type);
    if (e) setError(friendlyError(e)); else { setError(''); setRows(data || []); }
  }, [type]);
  useEffect(() => { setRows(null); refresh(); }, [refresh]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {FORM_TYPES.map(([key, text]) => (
          <button key={key} type="button" onClick={() => setType(key)} className={`min-h-11 px-4 rounded-full text-[12.5px] border ${type === key ? 'border-kxblue text-kxfg bg-kxfg/5' : 'border-kxfg/10 text-kxmist'}`}>{text}</button>
        ))}
      </div>
      <p className="text-[12px] text-kxmist leading-relaxed">Messages and waitlist sign-ups from kingxtech.name.ng. Newest first. Replies go by email.</p>
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      {rows === null && !error && <SkeletonRows rows={3} label="Loading forms" />}
      {rows?.length === 0 && <p className="text-[13px] text-kxmist">Nothing here yet.</p>}
      {rows?.map((f) => <FormCard key={f.id} form={f} onChanged={refresh} />)}
    </div>
  );
}

function AuditLog() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminAuditLog().then(({ data, error: e }) => { if (e) setError(friendlyError(e)); else setRows(data || []); });
  }, []);
  return (
    <div className="flex flex-col gap-2">
      {error && <p className="text-[12.5px] text-red-400">{error}</p>}
      {rows === null && !error && <SkeletonRows rows={4} />}
      {rows?.length === 0 && <p className="text-[13px] text-kxmist">No admin actions recorded yet.</p>}
      {rows?.map((r) => (
        <div key={r.id} className="rounded-lg border border-kxfg/10 bg-kxfg/[0.02] px-3.5 py-2.5 text-[12.5px] break-words">
          <span className="font-mono text-kxblue">{r.action}</span>{' '}
          <span className="text-kxmist">{r.target_type} {String(r.target_id || '').slice(0, 8)} {r.details && Object.keys(r.details).length ? JSON.stringify(r.details) : ''}</span>
          <p className="text-[11px] text-kxmistdim">{new Date(r.created_at).toLocaleString()}</p>
        </div>
      ))}
    </div>
  );
}

export default function Admin() {
  useSeo({ title: 'Admin — KingxTech', noindex: true });
  useRequireAuth();
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const [tab, setTab] = useState('support');

  useEffect(() => { if (isAdmin === false) navigate('/welcome', { replace: true }); }, [isAdmin, navigate]);
  if (!isAdmin) return null;

  return (
    <DashboardShell>
      <div className="flex items-center gap-2 mb-5">
        <ShieldCheck size={20} className="text-kxpurple" />
        <h1 className="font-display text-2xl">Admin</h1>
      </div>
      <div className="flex flex-wrap gap-2 mb-5">
        {[['support', 'Support inbox'], ['flags', 'Flags'], ['accounts', 'Accounts'], ['forms', 'Forms'], ['audit', 'Audit log']].map(([key, text]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`min-h-11 px-4 rounded-full text-[13px] border ${tab === key ? 'border-kxblue text-kxfg bg-kxfg/5' : 'border-kxfg/10 text-kxmist'}`}>{text}</button>
        ))}
      </div>
      {tab === 'support' ? <SupportInbox /> : tab === 'flags' ? <Flags /> : tab === 'accounts' ? <Accounts /> : tab === 'forms' ? <Forms /> : <AuditLog />}
    </DashboardShell>
  );
}
