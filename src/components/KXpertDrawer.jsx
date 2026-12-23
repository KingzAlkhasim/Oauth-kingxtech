import { useEffect, useState, useCallback, useRef } from 'react';
import { Plus as PlusIcon, ArrowUp as ArrowUpIcon, FolderOpen as FolderIcon, FileText as FileIcon } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getBillingProfile } from '../lib/billing';
import { API_BASE } from '../lib/apiBase';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { copyText } from '../lib/copyText';
import { Skeleton } from './ui';
import ProjectProposalCard from './ProjectProposalCard';
import { createProject } from '../lib/projects';
import { logActivity } from '../lib/activity';
import { looksLikeCode, fencePastedCode } from '../lib/codePaste';
import {
  Sparkles, X, Send, Wallet, RotateCcw, Trash2, Terminal, FilePlus,
  FileEdit, FolderPlus, FileX, Check, Undo2, Info, MoreHorizontal, ChevronDown, ChevronRight, Globe, Copy } from 'lucide-react';

const VIEW_LABELS = {
  '/welcome': 'Dashboard',
  '/projects': 'Projects',
  '/console': 'Console',
  '/kxpert': 'Kai',
  '/activity': 'Activity',
  '/settings': 'Settings',
  '/sessions': 'Sessions',
  '/billing': 'Billing & Wallet',
  '/domains': 'Custom Domain Routing',
};

const VIEW_TIPS = {
  '/domains': "If a domain won't verify, double check the CNAME host is just the subdomain (e.g. \"app\"), not the full domain.",
  '/billing': 'Wallet balance only updates once a real webhook confirms payment — there can be a short delay after checkout.',
  '/console': 'The SQL editor tab under KX Cloud only allows read-only SELECT queries — Row Level Security still applies.',
};

const STEP_ICONS = {
  proposeProject: FolderPlus,
  webSearch: Globe,
  checkLiveSite: Globe,
  executeTerminalCommand: Terminal,
  listProjectFiles: FileEdit,
  readProjectFile: FileEdit,
  writeProjectFile: FilePlus,
  createProjectFolder: FolderPlus,
  deleteProjectFile: FileX,
};

const PHASE_LABELS = {
  proposeProject: 'Asking permission',
  webSearch: 'Searching the web',
  checkLiveSite: 'Checking the live site',
  executeTerminalCommand: 'Running command',
  listProjectFiles: 'Checking project files',
  readProjectFile: 'Reading file',
  writeProjectFile: 'Building',
  createProjectFolder: 'Building',
  deleteProjectFile: 'Cleaning up',
};

const SESSION_KEY = 'kxpert_session_id';

function newSessionId() {
  const id = crypto.randomUUID();
  sessionStorage.setItem(SESSION_KEY, id);
  return id;
}

function StepLine({ step, wrap = false }) {
  const Icon = STEP_ICONS[step.tool] || Terminal;
  return (
    <div className={`flex ${wrap ? 'items-start' : 'items-center'} gap-1.5 text-[11.5px] ${step.status === 'error' ? 'text-red-400' : 'text-kxmist'}`}>
      <Icon size={11} className={`shrink-0 ${wrap ? 'mt-0.5' : ''}`} />
      <span className={wrap ? 'min-w-0 break-words [overflow-wrap:anywhere]' : 'truncate'}>{step.summary}</span>
    </div>
  );
}

// One quiet line that replaces the long list of commands. Tapping it opens the full list.
function StepsToggle({ steps, onOpen, className = '' }) {
  const n = steps.length;
  return (
    <button type="button" onClick={() => onOpen(steps)} className={`kxpert-steps-toggle ${className}`} aria-label={`Show ${n} step${n === 1 ? '' : 's'}`}>
      <Terminal size={12} className="shrink-0" />
      <span>{n === 1 ? 'Ran 1 command' : `Ran ${n} commands`}</span>
      <ChevronRight size={13} className="shrink-0" />
    </button>
  );
}

// Small "Copy" button used on code blocks and under whole replies.
function CopyButton({ text, label = 'Copy', className = '' }) {
  const [state, setState] = useState('idle');
  const onCopy = async () => {
    const ok = await copyText(text);
    setState(ok ? 'done' : 'failed');
    setTimeout(() => setState('idle'), 1600);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={label}
      className={`inline-flex items-center gap-1 min-h-8 px-2 rounded-md text-[10.5px] text-kxmist hover:text-kxfg hover:bg-kxfg/10 ${className}`}
    >
      {state === 'done' ? <Check size={11} className="text-green-400" /> : <Copy size={11} />}
      {state === 'done' ? 'Copied' : state === 'failed' ? 'Could not copy' : label}
    </button>
  );
}

// Renders assistant text as markdown (bold, headers, lists, links, fenced
// code blocks, tables, etc). Kept intentionally lightweight — no syntax
// highlighter dependency — but styled to fit the drawer's dark theme.
function MarkdownMessage({ text }) {
  return (
    <div className="kxpert-md min-w-0 break-words [overflow-wrap:anywhere] text-[13px] leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="mb-2 last:mb-0 whitespace-pre-wrap min-w-0 break-words [overflow-wrap:anywhere]">{children}</p>,
          strong: ({ children }) => <strong className="font-semibold text-kxfg">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-kxpurple underline underline-offset-2 hover:text-kxpurple/80"
            >
              {children}
            </a>
          ),
          h1: ({ children }) => <h1 className="text-[14.5px] font-semibold text-kxfg mt-3 mb-1.5 first:mt-0">{children}</h1>,
          h2: ({ children }) => <h2 className="text-[14px] font-semibold text-kxfg mt-3 mb-1.5 first:mt-0">{children}</h2>,
          h3: ({ children }) => <h3 className="text-[13.5px] font-semibold text-kxfg mt-2.5 mb-1 first:mt-0">{children}</h3>,
          ul: ({ children }) => <ul className="list-disc pl-4 mb-2 space-y-0.5 last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-4 mb-2 space-y-0.5 last:mb-0">{children}</ol>,
          li: ({ children }) => <li className="marker:text-kxmist/60">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-kxpurple/40 pl-2.5 my-2 text-kxmist/90 italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-kxfg/10" />,
          table: ({ children }) => (
            <div className="overflow-x-auto my-2">
              <table className="min-w-full text-[12px] border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-kxfg/10 bg-kxfg/[0.04] px-2 py-1 text-left font-semibold text-kxfg">
              {children}
            </th>
          ),
          td: ({ children }) => <td className="border border-kxfg/10 px-2 py-1 align-top">{children}</td>,
          // Fenced blocks arrive as <pre><code>; inline `code` arrives as a bare <code>.
          pre: ({ children }) => {
            const child = Array.isArray(children) ? children[0] : children;
            const className = child?.props?.className || '';
            const lang = /language-(\w+)/.exec(className)?.[1];
            const raw = String(child?.props?.children ?? '').replace(/\n$/, '');
            return (
              <div className="my-2 min-w-0 max-w-full rounded-lg border border-kxpurple/30 bg-black overflow-hidden kx-dark">
                <div className="flex items-center justify-between gap-2 pl-3 pr-1 border-b border-kxfg/10">
                  <span className="py-1 text-[10px] font-mono uppercase tracking-wider text-kxmist/60">{lang || 'code'}</span>
                  <CopyButton text={raw} label="Copy code" />
                </div>
                <pre className="max-w-full px-3 py-2 overflow-x-auto">
                  <code className="font-mono text-[12px] text-green-400 leading-relaxed">{raw}</code>
                </pre>
              </div>
            );
          },
          code: ({ children, node, ...props }) => (
            <code className="rounded bg-black/40 border border-kxfg/10 px-1 py-[1px] font-mono text-[12px] text-green-300 break-words" {...props}>
              {children}
            </code>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

// A run in progress is noted here, so its reply can be picked up after the screen
// is left, reloaded or loses the connection. The server saves the reply when it ends.
const RUN_KEY = (sessionId) => `kxpert_run_${sessionId}`;
const RUN_WAIT_MS = 6 * 60 * 1000; // the server stops a run well before this
const readRun = (sessionId) => { try { return JSON.parse(sessionStorage.getItem(RUN_KEY(sessionId))); } catch { return null; } };
const writeRun = (sessionId, run) => { try { if (run) sessionStorage.setItem(RUN_KEY(sessionId), JSON.stringify(run)); else sessionStorage.removeItem(RUN_KEY(sessionId)); } catch { /* storage blocked */ } };
const hasReply = (messages, run) => messages.some((m, i) => m.role === 'user' && m.text && run.prompt.endsWith(m.text.trim())
  && new Date(m.createdAt).getTime() >= run.at - 60000 && messages[i + 1]?.role === 'system');

function resetLabel(value){if(!value)return 'reset time unavailable';const ms=new Date(value).getTime()-Date.now();if(ms<=0)return 'resetting soon';if(ms<86400000){const mins=Math.floor(ms/60000);return `resets in ${Math.floor(mins/60)}h ${mins%60}m`;}return `resets ${new Date(value).toLocaleDateString()}`;}
function UsageBar({label,percent,resetsAt}){const value=Math.max(0,Math.min(100,Number(percent)||0));return <div className="min-w-0"><div className="flex items-center justify-between gap-2 text-[11px] mb-1"><span className="text-kxmist">{label}</span><span className="text-kxfg tabular-nums">{value}%</span></div><div className="h-1.5 w-full rounded-full bg-kxfg/10 overflow-hidden"><div className={`h-full rounded-full ${value>=100?'bg-red-400':value>=80?'bg-amber-400':'bg-kxblue'}`} style={{width:`${value}%`}}/></div><p className="text-[10px] text-kxmist/80 mt-1">{resetLabel(resetsAt)}</p></div>}

const DOCK_QUERY = '(min-width: 1024px)';

export default function KXpertDrawer({ embedded = false }) {
  const [open, setOpenState] = useState(embedded);
  const setOpen = (v) => { if (!embedded) setOpenState(v); };
  // On wide screens the drawer docks beside the page (the page shrinks and stays
  // clickable). On small screens there is no room, so it overlays like before.
  const [docked, setDocked] = useState(() => !embedded && typeof window !== 'undefined' && window.matchMedia(DOCK_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(DOCK_QUERY);
    const onChange = () => setDocked(!embedded && mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  // Other screens (the workspace bar and phone tab bar) open the chat with this event.
  useEffect(() => {
    if (embedded) return undefined;
    const openFromOutside = () => setOpen(true);
    // Same, with a message to send. If Kai is busy or at the limit, it waits in the box.
    const askFromOutside = (event) => {
      const text = String(event.detail?.text || '').trim();
      if (!text) return;
      setOpen(true);
      if (sendBlockedRef.current) setMessage(text);
      else sendRef.current?.(null, text);
    };
    window.addEventListener('kx:open-kxpert', openFromOutside);
    window.addEventListener('kx:ask-kxpert', askFromOutside);
    return () => {
      window.removeEventListener('kx:open-kxpert', openFromOutside);
      window.removeEventListener('kx:ask-kxpert', askFromOutside);
    };
  }, []);
  useEffect(() => {
    if (!open || !docked) return undefined;
    document.documentElement.classList.add('kxpert-docked');
    return () => document.documentElement.classList.remove('kxpert-docked');
  }, [open, docked]);
  const [balance, setBalance] = useState(null);
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [liveSteps, setLiveSteps] = useState([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [showModelHint, setShowModelHint] = useState(false);
  const [showOverflow, setShowOverflow] = useState(false);
  const [showModelSheet, setShowModelSheet] = useState(false);
  const [showUsageSheet, setShowUsageSheet] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(() => sessionStorage.getItem('kxpert_tip_dismissed') === '1');
  const [hasSentFirstMessage, setHasSentFirstMessage] = useState(() => sessionStorage.getItem('kxpert_tip_seen') === '1');
  const [models, setModels] = useState([]);
  const [usage, setUsage] = useState(null);
  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [mode, setMode] = useState('build');
  const [selectedTag, setSelectedTag] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [attachError, setAttachError] = useState('');
  const [projects, setProjects] = useState([]);
  const [showProjectSheet, setShowProjectSheet] = useState(false);
  // Either the steps of a finished reply, or 'live' to follow the run that is in progress.
  const [stepsSheet, setStepsSheet] = useState(null);
  const liveEndRef = useRef(null);
  const [modelQuery, setModelQuery] = useState('');
  const [pickedProjectId, setPickedProjectId] = useState(() => { try { return sessionStorage.getItem('kxpert_picked_project') || ''; } catch { return ''; } });
  const fileInputRef = useRef(null);
  const [sessionId, setSessionId] = useState(
    () => sessionStorage.getItem(SESSION_KEY) || newSessionId()
  );
  // The model tag currently "sticky" for this session — once the user types
  // e.g. :C-opus/, every following message in this session keeps using it
  // (silently re-attached under the hood) until they type a different tag.
  const [activeTag, setActiveTag] = useState(() => sessionStorage.getItem(`kxpert_active_tag_${sessionId}`) || null);
  const location = useLocation();
  const navigate = useNavigate();

  // Tracks which session we've already hydrated from the server, so
  // closing/reopening the drawer doesn't re-fetch and clobber local state
  // (e.g. pending Accept/Reject buttons, which only exist client-side —
  // the DB only stores plain text, not turn/changes metadata).
  const hydratedSessionRef = useRef(null);
  const sendRef = useRef(null);
  const sendBlockedRef = useRef(false);
  const historyDoneRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  const viewLabel = VIEW_LABELS[location.pathname] || 'KingxTech';
  const tip = VIEW_TIPS[location.pathname];

  const workspaceMatch = location.pathname.match(/^\/projects\/([^/]+)\/workspace/);
  const activeProjectId = workspaceMatch ? workspaceMatch[1] : (embedded && pickedProjectId ? pickedProjectId : null);
  const pickedProject = projects.find((p) => p.id === pickedProjectId);

  useEffect(() => {
    if (!embedded) return;
    supabase.from('projects').select('id, name').order('updated_at', { ascending: false }).limit(50)
      .then(({ data }) => {
        const list = data || [];
        setProjects(list);
        setPickedProjectId((cur) => (cur && !list.some((p) => p.id === cur) ? '' : cur));
      }, () => {});
  }, [embedded]);

  const chooseProject = (id) => {
    setPickedProjectId(id);
    try { id ? sessionStorage.setItem('kxpert_picked_project', id) : sessionStorage.removeItem('kxpert_picked_project'); } catch { /* ignore */ }
    setShowProjectSheet(false);
  };

  const addFiles = async (fileList) => {
    setAttachError('');
    const next = [];
    for (const f of Array.from(fileList || [])) {
      if (attachments.length + next.length >= 3) { setAttachError('You can attach up to 3 files.'); break; }
      if (f.type.startsWith('image/')) { setAttachError('Image reading is not available yet. Attach code or text files for now.'); continue; }
      if (f.size > 100 * 1024) { setAttachError(`${f.name} is over 100 KB.`); continue; }
      const text = await f.text().catch(() => '');
      if (!text || text.includes('\u0000')) { setAttachError(`${f.name} is not a text file.`); continue; }
      next.push({ name: f.name, text });
    }
    if (next.length) setAttachments((a) => [...a, ...next]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getAuthHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return null;
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    };
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers) return;
      const response = await fetch(`${API_BASE}/api/ai/usage`, { headers });
      const data = await response.json();
      if (data.tier) setUsage(data);
    } catch {
      // Usage display is advisory; never block chat if it cannot refresh.
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    if (!open) return;

    const usagePoll = window.setInterval(() => { refreshUsage(); }, 30000);
    getBillingProfile().then(({ data }) => setBalance(data?.credit_balance ?? null));

    getAuthHeaders().then((headers) => {
      if (!headers) return;
      fetch(`${API_BASE}/api/ai/models`,{headers}).then((r)=>r.json()).then((data)=>data.success&&setModels(data.models)).catch(()=>{});
      refreshUsage();
    });

    // Only hydrate from the server once per session. Reopening the drawer
    // with the same session already loaded keeps whatever's in local state
    // (including pending review buttons) instead of overwriting it.
    if (hydratedSessionRef.current !== sessionId) {
      hydratedSessionRef.current = sessionId;
      (async () => {
      setIsHistoryLoading(true);
      try {
        const headers = await getAuthHeaders();
        if (!headers) return;
        const response = await fetch(
          `${API_BASE}/api/ai/history?sessionId=${encodeURIComponent(sessionId)}`,
          { headers }
        );
        const data = await response.json();
        if (data.success) {
          setHistory(data.messages);
          const run = readRun(sessionId);
          if (run && hasReply(data.messages, run)) writeRun(sessionId, null);
          else if (run && Date.now() - run.at < RUN_WAIT_MS) {
            setHistory([...data.messages, { role: 'user', text: run.shown }]);
            recoverRun(run);
          }
        }
      } catch {
        // Silently ignore — history hydration failing shouldn't block chat.
      } finally {
        setIsHistoryLoading(false);
        historyDoneRef.current = true;
      }
      })();
    }
    return () => window.clearInterval(usagePoll);
  }, [open, sessionId, getAuthHeaders, refreshUsage]);

  // The dashboard card hands a question over through sessionStorage; send it once the chat is ready.
  const pendingSentRef = useRef(false);
  useEffect(() => {
    if (!embedded || pendingSentRef.current) return;
    let q = '';
    try { q = sessionStorage.getItem('kxpert_pending_prompt') || ''; sessionStorage.removeItem('kxpert_pending_prompt'); } catch { /* storage blocked */ }
    pendingSentRef.current = true;
    // An idea typed on the home page is only filled in, so the person reads it and presses send.
    try {
      const idea = sessionStorage.getItem('kxpert_prefill') || '';
      sessionStorage.removeItem('kxpert_prefill');
      if (idea.trim() && !q.trim()) setMessage(idea.trim().slice(0, 4000));
    } catch { /* storage blocked */ }
    if (!q.trim()) return;
    // Wait for the saved history to load first, or it would replace the message we are about to send.
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (historyDoneRef.current || tries > 50) {
        window.clearInterval(timer);
        sendRef.current?.(null, q.trim().slice(0, 4000));
      }
    }, 100);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // forProjectId is used right after a project is created, before the screen has caught up.
  // Keep the newest step in view while the list is open during a run.
  useEffect(() => {
    if (stepsSheet === 'live') liveEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [stepsSheet, liveSteps.length]);

  // Wait for a reply that this screen is no longer receiving directly.
  const recoverRun = async (run) => {
    setIsLoading(true);
    setLiveSteps([{ tool: 'status', status: 'ok', summary: 'Kai is still working. Waiting for the reply…' }]);
    let found = null;
    while (mountedRef.current) {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE}/api/ai/history?sessionId=${encodeURIComponent(sessionId)}`, { headers });
        const data = await response.json();
        if (data.success && hasReply(data.messages, run)) { found = data.messages; break; }
      } catch { /* offline for now; try again */ }
      if (Date.now() - run.at > RUN_WAIT_MS) break;
      await new Promise((resolve) => window.setTimeout(resolve, 5000));
    }
    if (!mountedRef.current) return;
    writeRun(sessionId, null);
    if (found) setHistory(found);
    else setHistory((h) => [...h, { role: 'system', text: 'The connection was lost and no reply arrived. Check your files, then press Continue.', type: 'text', unfinished: true }]);
    if (run.projectId) window.dispatchEvent(new CustomEvent('kxpert:files-changed', { detail: { projectId: run.projectId } }));
    refreshUsage();
    setIsLoading(false);
    setLiveSteps([]);
  };

  const send = async (e, override, forProjectId) => {
    e?.preventDefault?.();
    const typed = typeof override === 'string' ? override : message;
    const targetProjectId = forProjectId || activeProjectId;
    if (!typed.trim() || inputBlocked) return;
    const userText = typed;
    const filesBlock = attachments.length ? '\n\n' + attachments.map((a) => `Attached file: ${a.name}\n\`\`\`\n${a.text}\n\`\`\``).join('\n\n') : '';
    setHasSentFirstMessage(true);
    sessionStorage.setItem('kxpert_tip_seen', '1');
    const explicitTag = userText.match(/^:([A-Za-z]+)-([^/]+)\/\s*/);
    // Past the limit, Auto sends no tag so the server picks a free model.
    const tagToUse = explicitTag ? '' : (selectedTag || (freeStillWorks ? '' : activeTag) || '');
    const modePrefix = mode === 'plan'
      ? 'PLANNING MODE: Analyze the request and inspect only what is available read-only. Do NOT create, edit, delete, or modify any project file. Return a concrete implementation plan with goals, evidence, files to change, ordered steps, risks, and validation. End with "Ready to build when approved."\\n\\n'
      : '';
    const promptToSend = `${tagToUse} ${modePrefix}${userText}${filesBlock}`.trim();
    setHistory((h) => [...h, { role: 'user', text: attachments.length ? `${userText}\n\n📎 ${attachments.map((a) => a.name).join(', ')}` : userText }]);
    setMessage('');
    setAttachments([]);
    setIsLoading(true);
    setLiveSteps([]);

    // The model selector is the normal UI path now; legacy tags still work.
    // Planning/Build is encoded in the request prompt, while Build keeps the
    // current project context and Planning intentionally omits it.

    let streamStarted = false;
    let serverError = false;
    let recovering = false;
    const run = { at: Date.now(), prompt: `${modePrefix}${userText}${filesBlock}`.trim(), shown: userText, projectId: targetProjectId };
    try {
      const headers = await getAuthHeaders();
      if (!headers) throw new Error('You must be signed in to use Kai.');

      writeRun(sessionId, run);
      const response = await fetch(`${API_BASE}/api/ai/generate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: promptToSend,
          sessionId,
          projectId: targetProjectId,
        }),
      });

      if (response.status === 401) throw new Error('Your session expired — please sign in again.');
      if (response.status === 429) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.code === 'usage_limit' ? 'You have reached your usage limit. Free models still work: pick one in the model list.' : "You're sending messages too fast — give it a minute and try again.");
      }
      if (response.status === 402) {
        // Keep legacy backend credit-limit wording out of the UI until the later enforcement migration.
        throw new Error('This AI request is unavailable right now. Please try again later or check your plan.');
      }
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Generation failed');
      }

      // Read the SSE stream: "step" events update the live progress list,
      // the final "done" event carries the complete result.
      streamStarted = true;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const line = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          let payload;
          try {
            payload = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (payload.type === 'status') {
            setLiveSteps((s) => [...s, { tool: 'status', status: 'ok', summary: payload.label }]);
          } else if (payload.type === 'step') {
            setLiveSteps((s) => [...s, payload.step]);
            announceStep(payload.step, targetProjectId);
          } else if (payload.type === 'done') {
            finalPayload = payload;
          } else if (payload.type === 'error') {
            serverError = true;
            throw new Error(payload.error || 'Generation failed');
          }
        }
      }

      if (!finalPayload) throw new Error('No response received.');
      setStepsSheet((open) => (open === 'live' ? finalPayload.steps || [] : open));

      setHistory((h) => [
        ...h,
        {
          role: 'system',
          text: finalPayload.output,
          type: 'text',
          steps: finalPayload.steps || [],
          changes: finalPayload.changes || [],
          turnId: finalPayload.turnId,
          model: finalPayload.model,
          reviewState: finalPayload.changes?.length ? 'pending' : null,
          unfinished: Boolean(finalPayload.unfinished),
          proposal: finalPayload.projectProposal || null,
          proposalState: finalPayload.projectProposal ? 'pending' : null,
        },
      ]);
      // A free stand-in used past the limit is not remembered as this chat's model.
      if (finalPayload.model?.tag && !(freeStillWorks && !selectedTag)) {
        setActiveTag(finalPayload.model.tag);
        sessionStorage.setItem(`kxpert_active_tag_${sessionId}`, finalPayload.model.tag);
      }
      if (targetProjectId && finalPayload.changes?.length) {
        window.dispatchEvent(
          new CustomEvent('kxpert:files-changed', { detail: { projectId: targetProjectId } })
        );
      }
    } catch (err) {
      // The reply stream broke, but the server keeps working: wait for the saved reply.
      if (streamStarted && !serverError && mountedRef.current) {
        recovering = true;
        recoverRun(run);
        return;
      }
      setHistory((h) => [...h, { role: 'system', text: friendlyError(err, 'Kai could not finish that request.'), type: 'text', unfinished: streamStarted }]);
    } finally {
      // A screen that was left keeps the note, so the next one can pick the reply up.
      if (!recovering) {
        if (mountedRef.current) writeRun(sessionId, null);
        refreshUsage();
        setIsLoading(false);
        setStepsSheet((open) => (open === 'live' ? null : open));
        setLiveSteps([]);
      }
    }
  };

  // Tell the workspace what the AI just did, so it can open the file and show
  // the code being written instead of waiting for the whole turn to finish.
  const announceStep = (step, projectId) => {
    if (!projectId || step?.status !== 'ok') return;
    if (step.tool === 'writeProjectFile' && typeof step.args?.path === 'string' && typeof step.args?.content === 'string') {
      window.dispatchEvent(new CustomEvent('kxpert:file-written', {
        detail: { projectId, path: step.args.path, content: step.args.content },
      }));
    } else if (step.tool === 'createProjectFolder' || step.tool === 'deleteProjectFile') {
      window.dispatchEvent(new CustomEvent('kxpert:files-changed', { detail: { projectId, live: true } }));
    }
  };

  const patchMessage = (index, patch) => setHistory((h) => h.map((m, i) => (i === index ? { ...m, ...patch } : m)));

  const allowProject = async (index, proposal) => {
    if (isLoading) return;
    patchMessage(index, { proposalState: 'creating', proposalError: '' });
    let project;
    try {
      const { data, error } = await createProject({
        name: proposal.name,
        product: 'K-XpertAI',
        status: 'active',
        description: proposal.description || null,
        external_url: null,
      });
      if (error) throw error;
      project = data;
    } catch (err) {
      patchMessage(index, { proposalState: 'pending', proposalError: friendlyError(err, 'The project could not be created.') });
      return;
    }
    patchMessage(index, { proposalState: 'allowed' });
    logActivity('Project created', proposal.name);
    if (embedded) {
      setProjects((list) => [{ id: project.id, name: project.name }, ...list]);
      chooseProject(project.id);
    } else {
      navigate(`/projects/${project.id}/workspace`);
    }
    send(null, `I allowed it. The project "${project.name}" is created. Please build it now.`, project.id);
  };

  const rejectTurn = async (index, turnId) => {
    if (!activeProjectId || !turnId) return;
    try {
      const headers = await getAuthHeaders();
      await fetch(`${API_BASE}/api/projects/${activeProjectId}/turns/${turnId}/reject`, {
        method: 'POST',
        headers,
      });
      setHistory((h) => h.map((m, i) => (i === index ? { ...m, reviewState: 'rejected' } : m)));
      window.dispatchEvent(new CustomEvent('kxpert:files-changed', { detail: { projectId: activeProjectId } }));
    } catch {
      setHistory((h) => [...h, { role: 'system', text: 'Error: failed to revert those changes.', type: 'text' }]);
    }
  };

  const acceptTurn = (index) => {
    setHistory((h) => h.map((m, i) => (i === index ? { ...m, reviewState: 'accepted' } : m)));
  };

  sendRef.current = send;

  const startNewChat = () => {
    if (isLoading) return;
    const newId = newSessionId();
    setSessionId(newId);
    setHistory([]);
    setActiveTag(null);
  };

  const clearChat = async () => {
    if (isLoading) return;
    try {
      const headers = await getAuthHeaders();
      if (headers) {
        await fetch(`${API_BASE}/api/ai/history?sessionId=${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
          headers,
        });
      }
    } catch {
      // Even if the server delete fails, still clear the local view.
    }
    setHistory([]);
    setActiveTag(null);
    sessionStorage.removeItem(`kxpert_active_tag_${sessionId}`);
  };

  const currentPhase = liveSteps.length === 0
    ? 'Starting…'
    : liveSteps[liveSteps.length - 1]?.tool === 'status'
      ? liveSteps[liveSteps.length - 1].summary
      : PHASE_LABELS[liveSteps[liveSteps.length - 1]?.tool] || 'Working…';

  const usagePercent = Math.max(0, Math.min(100, Number(usage?.sessionPercent) || 0), Math.max(0, Math.min(100, Number(usage?.weekPercent) || 0)));
  const usageAtLimit = Number(usage?.sessionPercent) >= 100 || Number(usage?.weekPercent) >= 100;
  const usageResetAt = Number(usage?.sessionPercent) >= 100 ? usage?.sessionResetsAt : usage?.weekResetsAt;
  const modelLocked = (m) => (m.minTier === 'pro' && (usage?.tier || 'free') === 'free') || (m.minTier === 'pro_plus' && (usage?.tier || 'free') !== 'pro_plus');
  const resolvedAutoModel = (usage?.tier || 'free') === 'free' ? models.find((m) => m.tag.toLowerCase().includes('qwen')) : models.find((m) => m.tag.toLowerCase().includes('gemma'));
  const chooseModel = (tag) => {
    const next = models.find((m) => m.tag === tag);
    if (next && modelLocked(next)) {
      setUpgradePrompt(next.minTier === 'pro_plus' ? 'Prime is required for this model.' : 'Plus is required for this model.');
      setShowModelSheet(false);
      return;
    }
    setUpgradePrompt('');
    setSelectedTag(tag);
    if (!tag) {
      setActiveTag(null);
      sessionStorage.removeItem(`kxpert_active_tag_${sessionId}`);
    }
    setShowModelSheet(false);
  };

  const heroMode = embedded && !isHistoryLoading && history.length === 0 && !isLoading;
  const atLimit = (usage?.tier === 'free' || usage?.enforced) && (usage?.sessionPercent >= 100 || usage?.weekPercent >= 100);
  // Paid plans can carry on with a free model: the one they picked, or Auto.
  const freeStillWorks = atLimit && usage?.tier !== 'free' && (!selectedTag || models.find((m) => m.tag === selectedTag)?.minTier === 'free');
  const inputBlocked = isLoading || (atLimit && !freeStillWorks);
  const composerEl = (
    <form onSubmit={send} className={heroMode
      ? 'kxpert-hero-composer'
      : `kxpert-composer shrink-0 flex flex-col gap-2 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] ${embedded ? 'px-4 sm:px-6 lg:px-[max(1.5rem,calc((100%-56rem)/2))]' : 'px-3'}`}>
      {embedded && (attachments.length > 0 || attachError) && (
        <div className="flex flex-wrap items-center gap-2">
          {attachments.map((a, i) => (
            <span key={a.name + i} className="kxpert-file-chip"><FileIcon size={12} /> {a.name}<button type="button" aria-label={`Remove ${a.name}`} onClick={() => setAttachments((l) => l.filter((_, x) => x !== i))}><X size={12} /></button></span>
          ))}
          {attachError && <span className="text-[11px] text-amber-400">{attachError}</span>}
        </div>
      )}
      <div className={embedded ? 'kxpert-pill' : 'flex items-end gap-2 w-full'}>
        {embedded && (
          <>
            <input ref={fileInputRef} type="file" multiple hidden accept=".txt,.md,.json,.js,.jsx,.ts,.tsx,.css,.html,.py,.sql,.yml,.yaml,.toml,.csv,.env.example,text/*" onChange={(e) => addFiles(e.target.files)} />
            <button type="button" className="kxpert-pill-btn" aria-label="Attach files" onClick={() => fileInputRef.current?.click()}><PlusIcon size={18} /></button>
          </>
        )}
        {!embedded && activeTag && <span className="kxpert-active-tag" title="Model selected for this conversation">{models.find((m) => m.tag === activeTag)?.label || activeTag}</span>}
        <textarea
          value={message}
          rows={1}
          style={message ? undefined : { height: 'auto' }}
          onChange={(e) => setMessage(e.target.value)}
          onInput={(e) => { e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 160)}px`; }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData('text') || '';
            if (!looksLikeCode(pasted)) return;
            e.preventDefault();
            const box = e.currentTarget;
            const start = box.selectionStart ?? message.length;
            const end = box.selectionEnd ?? message.length;
            const before = message.slice(0, start);
            const lead = before && !before.endsWith('\n') ? '\n' : '';
            setMessage(before + lead + fencePastedCode(pasted) + message.slice(end));
          }}
          onKeyDown={(e) => {
            const phone = window.matchMedia?.('(pointer: coarse)').matches;
            if (e.key === 'Enter' && !e.shiftKey && !phone) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
          }}
          placeholder={isLoading ? 'Working...' : mode === 'plan' ? 'Describe what you want to plan…' : (embedded && pickedProject) ? `Ask Kai to build in ${pickedProject.name}…` : 'Ask Kai to build…'}
          disabled={inputBlocked}
          className={embedded ? 'kxpert-pill-input' : 'kxpert-message-input flex-1 min-w-0 resize-none max-h-40 bg-kxfg/[0.02] border border-kxfg/10 rounded-lg px-3 py-2.5 text-[13px] outline-none focus:border-kxblue'}
        />
        <button type="submit" disabled={inputBlocked} className={embedded ? 'kxpert-pill-send' : 'w-11 h-11 rounded-lg bg-kx-gradient flex items-center justify-center shrink-0 disabled:opacity-40'} aria-label="Send message">
          {embedded ? <ArrowUpIcon size={17} /> : <Send size={15} />}
        </button>
      </div>
    </form>
  );

  const projectButton = embedded && (
    <button type="button" className="kxpert-project-btn" onClick={() => setShowProjectSheet(true)}>
      <FolderIcon size={13} /> {pickedProject ? pickedProject.name : 'Work on a project'} <ChevronDown size={12} />
    </button>
  );
  const activeModelLabel = activeTag ? (models.find((m) => m.tag === activeTag)?.label || activeTag) : '';
  const metaRow = embedded && (
    <div className="flex flex-wrap items-center justify-start gap-2">
      {projectButton}
      {activeModelLabel && <span className="kxpert-model-chip" title="Model selected for this conversation">{activeModelLabel}</span>}
    </div>
  );

  sendBlockedRef.current = inputBlocked;
  return (
    <>
      {!embedded && <button
        onClick={() => setOpen(true)}
        className={`kxpert-fab fixed bottom-6 right-6 z-30 w-12 h-12 rounded-full bg-kx-gradient items-center justify-center shadow-lg hover:scale-105 transition-transform ${open && docked ? 'hidden' : 'flex'}`}
        aria-label="Open Kai"
      >
        <Sparkles size={18} />
      </button>}

      {open && (
        <div className={embedded ? 'kxpert-embedded' : `kxpert-overlay fixed z-40 flex justify-end ${docked ? 'top-0 right-0 bottom-0' : 'inset-0'}`}>
          {!docked && !embedded && <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />}
          <section className={embedded ? 'kxpert-drawer relative w-full h-[calc(100dvh-3.5rem)] lg:h-[100dvh] overflow-hidden flex flex-col min-w-0' : 'kxpert-drawer relative w-full max-w-sm h-[100dvh] bg-kxsurface border-l border-kxfg/10 flex flex-col min-w-0'} aria-label="Kai chat">
            <header className={`kxpert-header flex items-center justify-between gap-2 border-b border-kxfg/10 shrink-0 ${embedded ? "px-4 sm:px-6" : "px-3"}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <Sparkles size={16} className="text-kxpurple shrink-0" />
                <span className="font-display font-medium text-[14px] whitespace-nowrap">Kai</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <div className="flex items-center rounded-lg bg-kxfg/[0.03] border border-kxfg/10 p-0.5" role="group" aria-label="Chat mode">
                  <button type="button" onClick={() => setMode('plan')} className={"kxpert-mode-btn " + (mode === 'plan' ? 'is-plan' : '')}>Plan</button>
                  <button type="button" onClick={() => setMode('build')} className={"kxpert-mode-btn " + (mode === 'build' ? 'is-build' : '')}>Build</button>
                </div>
                <button type="button" onClick={() => setShowOverflow((s) => !s)} className="kxpert-icon-btn" aria-label="More chat options" aria-expanded={showOverflow}><MoreHorizontal size={19} /></button>
                {!embedded && <button type="button" onClick={() => setOpen(false)} className="kxpert-icon-btn" aria-label="Close Kai"><X size={18} /></button>}
              </div>
              {showOverflow && (
                <div className="kxpert-overflow absolute right-3 top-12 z-50 rounded-xl border border-kxfg/10 bg-kxsurface2 shadow-xl p-1.5 min-w-[210px]">
                  <div className="px-3 py-2 text-[12px] text-kxmist">Viewing: <span className="text-kxfg">{viewLabel}</span></div>
                  <div className="px-3 py-2 text-[12px] text-kxmist flex items-center gap-2"><Wallet size={14} /> Wallet balance · compute/storage: <span className="text-kxfg">{balance === null ? '—' : '$' + Math.max(0, Number(balance) || 0).toFixed(2)}</span></div>
                  <a href="/billing" className="kxpert-menu-item">Billing &amp; wallet</a>
                  <button type="button" onClick={() => { setShowModelHint((s) => !s); setShowOverflow(false); setShowModelSheet(true); }} className="kxpert-menu-item"><Info size={14} /> Model information</button>
                  <button type="button" onClick={() => { startNewChat(); setShowOverflow(false); }} disabled={isLoading} className="kxpert-menu-item"><RotateCcw size={14} /> New chat</button>
                  <button type="button" onClick={() => { clearChat(); setShowOverflow(false); }} disabled={isLoading} className="kxpert-menu-item text-red-300"><Trash2 size={14} /> Clear conversation</button>
                </div>
              )}
            </header>

            <div className={`kxpert-context-row flex items-center justify-between gap-2 shrink-0 ${embedded ? "px-4 sm:px-6" : "px-3"}`}>
              <button type="button" onClick={() => { setModelQuery(''); setShowModelSheet(true); }} className="kxpert-chip min-w-0" aria-label="Choose AI model">
                <span className="truncate">{models.find((m) => m.tag === selectedTag)?.label || (activeTag ? models.find((m) => m.tag === activeTag)?.label || activeTag : 'Auto')}</span>
                <ChevronDown size={13} className="shrink-0 opacity-70" />
              </button>
              <button type="button" onClick={() => setShowUsageSheet(true)} className={"kxpert-usage-pill " + (usagePercent >= 100 ? 'is-limit' : usagePercent >= 80 ? 'is-warn' : '')} aria-label="View usage details">
                <span className="kxpert-usage-dot" /> Usage {usagePercent}%
              </button>
            </div>

            {usageAtLimit && (
              <p className="kxpert-limit-notice shrink-0" role="status">Usage limit reached · {resetLabel(usageResetAt)}{usage?.tier !== 'free' && ' · free models still work'}</p>
            )}
            {upgradePrompt && (
              <div className="mx-3 mt-1 rounded-lg border border-amber-400/20 bg-amber-400/5 p-2.5 text-[12px] text-amber-200 flex items-center justify-between gap-2 shrink-0">
                <span className="min-w-0">{upgradePrompt}</span><a href="/billing" className="shrink-0 underline min-h-[44px] inline-flex items-center">Upgrade</a>
                <button type="button" className="kxpert-icon-btn" aria-label="Dismiss upgrade message" onClick={() => setUpgradePrompt('')}><X size={14}/></button>
              </div>
            )}

            {showModelSheet && (
              <div className="kxpert-sheet-backdrop" onClick={() => setShowModelSheet(false)}>
                <section className="kxpert-sheet" role="dialog" aria-modal="true" aria-label="Choose model" onClick={(e) => e.stopPropagation()}>
                  <div className="kxpert-sheet-handle" />
                  <div className="flex items-center justify-between mb-2"><h2 className="text-[14px] font-semibold">Choose a model</h2><button type="button" className="kxpert-icon-btn" aria-label="Close model list" onClick={() => setShowModelSheet(false)}><X size={18}/></button></div>
                  <input type="search" value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} placeholder="Search models" aria-label="Search models" className="w-full min-h-11 mb-2 bg-kxfg/[0.02] border border-kxfg/10 rounded-lg px-3 text-[16px] outline-none focus:border-kxblue" />
                  <div className="kxpert-sheet-list">
                    {!modelQuery.trim() && <button type="button" className={"kxpert-model-option " + (!selectedTag ? 'is-selected' : '')} onClick={() => chooseModel('')}><span><strong>Auto</strong><small>Default for your plan: {resolvedAutoModel?.label || ((usage?.tier || 'free') === 'free' ? 'Qwen3 Coder (free)' : 'Gemma 4 31B (free, Google)')}</small></span>{!selectedTag && <Check size={16}/>}</button>}
                    {models.filter((m) => m.label.toLowerCase().includes(modelQuery.trim().toLowerCase())).map((m) => (
                      <button type="button" key={m.tag} className={"kxpert-model-option " + (selectedTag === m.tag ? 'is-selected' : '')} onClick={() => chooseModel(m.tag)}>
                        <span className="min-w-0"><strong className="block truncate">{m.label}</strong><small>{m.tag}</small></span>
                        <span className="kxpert-model-tier">{modelLocked(m) ? (m.minTier === 'pro_plus' ? '🔒 Prime' : '🔒 Plus') : (m.minTier === 'pro_plus' ? 'Prime' : m.minTier === 'pro' ? 'Plus' : 'Free')}</span>
                      </button>
                    ))}
                    {!models.length && <p className="text-[12px] text-kxmist px-3 py-4">Loading models…</p>}
                    {!!models.length && !!modelQuery.trim() && !models.some((m) => m.label.toLowerCase().includes(modelQuery.trim().toLowerCase())) && <p className="text-[12px] text-kxmist px-3 py-4">No model has that name.</p>}
                  </div>
                </section>
              </div>
            )}

            {showProjectSheet && (
              <div className="kxpert-sheet-backdrop" onClick={() => setShowProjectSheet(false)}>
                <section className="kxpert-sheet" role="dialog" aria-modal="true" aria-label="Choose a project" onClick={(e) => e.stopPropagation()}>
                  <div className="kxpert-sheet-handle" />
                  <div className="flex items-center justify-between mb-3"><h2 className="text-[14px] font-semibold">Work on a project</h2><button type="button" className="kxpert-icon-btn" aria-label="Close" onClick={() => setShowProjectSheet(false)}><X size={18}/></button></div>
                  <div className="kxpert-sheet-list">
                    <button type="button" className={"kxpert-model-option " + (!pickedProjectId ? 'is-selected' : '')} onClick={() => chooseProject('')}><span><strong>No project</strong><small>General chat</small></span></button>
                    {projects.map((pr) => <button key={pr.id} type="button" className={"kxpert-model-option " + (pr.id === pickedProjectId ? 'is-selected' : '')} onClick={() => chooseProject(pr.id)}><span><strong>{pr.name}</strong><small>Kai can read and edit its files</small></span></button>)}
                    {projects.length === 0 && <p className="text-[12px] text-kxmist px-2 py-3">You have no projects yet. Create one in Projects.</p>}
                  </div>
                </section>
              </div>
            )}

            {stepsSheet && (
              <div className="kxpert-sheet-backdrop" onClick={() => setStepsSheet(null)}>
                <section className="kxpert-sheet" role="dialog" aria-modal="true" aria-label="Commands and steps" onClick={(e) => e.stopPropagation()}>
                  <div className="kxpert-sheet-handle" />
                  <div className="flex items-center justify-between mb-3"><h2 className="text-[14px] font-semibold">Commands and steps</h2><button type="button" className="kxpert-icon-btn" aria-label="Close" onClick={() => setStepsSheet(null)}><X size={18}/></button></div>
                  <div className="space-y-2">
                    {(stepsSheet === 'live' ? liveSteps : stepsSheet).map((st, i) => <StepLine key={i} step={st} wrap />)}
                    {stepsSheet === 'live' && (
                      <p ref={liveEndRef} className="flex items-center gap-1.5 text-[11.5px] text-kxpurple" role="status">
                        <span className="w-2 h-2 shrink-0 rounded-full bg-kxpurple animate-pulse" /> Working on the next step…
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}

            {showUsageSheet && (
              <div className="kxpert-sheet-backdrop" onClick={() => setShowUsageSheet(false)}>
                <section className="kxpert-sheet" role="dialog" aria-modal="true" aria-label="Usage details" onClick={(e) => e.stopPropagation()}>
                  <div className="kxpert-sheet-handle" />
                  <div className="flex items-center justify-between mb-4"><h2 className="text-[14px] font-semibold">Usage</h2><button type="button" className="kxpert-icon-btn" aria-label="Close usage details" onClick={() => setShowUsageSheet(false)}><X size={18}/></button></div>
                  {usage ? <div className="space-y-5"><UsageBar label="Session usage" percent={usage.sessionPercent} resetsAt={usage.sessionResetsAt}/><UsageBar label="Weekly usage" percent={usage.weekPercent} resetsAt={usage.weekResetsAt}/>{usage.tier === 'free' && <a href="/billing" className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-[12.5px] font-medium bg-kx-gradient text-kxon">Upgrade to Plus</a>}</div> : <p className="text-[12px] text-kxmist">Usage details are loading.</p>}
                </section>
              </div>
            )}

            {showModelHint && showModelSheet && (
              <div className="sr-only">Model tags are available in the model list.</div>
            )}

            {activeProjectId && !heroMode && (
              <div className={"kxpert-project-context shrink-0 " + (mode === 'plan' ? 'is-plan' : 'is-build')}>
                {mode === 'plan' ? 'Planning mode — project files will not be changed.' : (pickedProject && !workspaceMatch ? `Working on ${pickedProject.name}` : 'Workspace active')}
              </div>
            )}

            <div className={`kxpert-messages flex-1 min-h-0 overflow-y-auto py-3 flex flex-col gap-3 ${embedded ? "px-4 sm:px-6 lg:px-[max(1.5rem,calc((100%-56rem)/2))]" : "px-3"}`} aria-live="polite">
              {isHistoryLoading && (
                <div role="status" aria-busy="true" className="flex flex-col gap-3">
                  <span className="sr-only">Loading conversation</span>
                  <Skeleton className="h-10 w-2/3 self-end rounded-2xl" />
                  <Skeleton className="h-16 w-4/5 rounded-2xl" />
                  <Skeleton className="h-10 w-1/2 self-end rounded-2xl" />
                </div>
              )}
              {heroMode && (
                <div className="kxpert-hero">
                  <h1 className="kxpert-hero-title">What are we building today?</h1>
                  {composerEl}
                  <div className="kxpert-hero-meta">{metaRow}</div>
                  <div className="kxpert-suggestions">
                    {(activeProjectId ? ['Review my project structure','Find and fix bugs','Add a new page'] : ['Build a landing page','Help me plan a project','Explain how this platform works']).map((t) => <button key={t} type="button" onClick={() => setMessage(t)}>{t}</button>)}
                  </div>
                </div>
              )}
              {!heroMode && !isHistoryLoading && history.length === 0 && (
                <div className="kxpert-empty-state">
                  <div className="kxpert-empty-icon"><Sparkles size={21}/></div>
                  <p className="text-[14px] font-medium text-kxfg">Hey! What are we working on?</p>
                  <p className="text-[12px] text-kxmist mt-1">Ask a question or pick a starting point.</p>
                  {tip && !tipDismissed && !hasSentFirstMessage && (
                    <div className="kxpert-empty-tip">
                      <button type="button" className="kxpert-tip-dismiss" aria-label="Dismiss tip" onClick={() => { setTipDismissed(true); sessionStorage.setItem('kxpert_tip_dismissed', '1'); }}><X size={13}/></button>
                      <span className="block text-[10px] uppercase tracking-wider text-kxpurple mb-1">Quick tip</span>{tip}
                    </div>
                  )}
                  <div className="kxpert-suggestions">
                    {[
                      'Explain this page to me',
                      activeProjectId ? 'Review my project structure' : 'Help me plan a project',
                      mode === 'plan' ? 'Make an implementation plan' : 'Help me fix a bug',
                    ].map((suggestion) => <button key={suggestion} type="button" onClick={() => setMessage(suggestion)}>{suggestion}</button>)}
                  </div>
                </div>
              )}
              {history.map((m, i) => (
                <div
                  key={i}
                  className={`max-w-[90%] min-w-0 break-words [overflow-wrap:anywhere] rounded-xl px-3.5 py-2.5 text-[13px] ${
                    m.role === 'user'
                      ? 'self-end bg-kxsurface2'
                      : m.type === 'tool'
                        ? 'self-start bg-black border border-kxpurple/30 font-mono text-green-400 kx-dark'
                        : embedded
                          ? 'self-start max-w-full !px-0 text-kxmist'
                          : 'self-start border border-kxfg/10 bg-kxfg/[0.02] text-kxmist'
                  }`}
                >
                  {m.type === 'tool' && <div className="text-[10px] opacity-50 mb-1">TERMINAL OUTPUT</div>}

                  {m.steps?.length > 0 && (
                    <div className="mb-2">
                      <StepsToggle steps={m.steps} onOpen={setStepsSheet} />
                    </div>
                  )}

                  {m.type === 'tool' || (m.role === 'user' && !m.text?.includes('```')) ? (
                    <div className="whitespace-pre-wrap">{m.text}</div>
                  ) : (
                    <>
                      <MarkdownMessage text={m.text} />
                      {m.text && m.role !== 'user' && <div className="mt-1 -ml-2"><CopyButton text={m.text} label="Copy reply" /></div>}
                    </>
                  )}

                  {m.unfinished && i === history.length - 1 && !isLoading && (
                    <button type="button" onClick={() => send(null, 'Continue')} disabled={inputBlocked} className="mt-3 w-full min-h-11 rounded-lg bg-kx-gradient text-kxon text-[13px] font-medium disabled:opacity-50">
                      Continue
                    </button>
                  )}

                  {m.proposal && (
                    <ProjectProposalCard
                      proposal={m.proposal}
                      state={m.proposalState}
                      error={m.proposalError}
                      busy={inputBlocked}
                      onAllow={() => allowProject(i, m.proposal)}
                      onDeny={() => patchMessage(i, { proposalState: 'denied' })}
                    />
                  )}

                  {m.model && <div className="mt-1.5 text-[10px] opacity-40">{m.model.label}</div>}

                  {m.changes?.length > 0 && m.reviewState === 'pending' && (
                    <div className="mt-3 pt-3 border-t border-kxfg/10">
                      <p className="text-[11px] text-kxmist mb-2">
                        Changed {m.changes.length} file{m.changes.length > 1 ? 's' : ''}: {m.changes.map((c) => c.path).join(', ')}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => acceptTurn(i)}
                          className="flex items-center gap-1 text-[11.5px] px-2.5 py-1 rounded-md bg-green-500/15 text-green-400 hover:bg-green-500/25"
                        >
                          <Check size={12} /> Accept
                        </button>
                        <button
                          onClick={() => rejectTurn(i, m.turnId)}
                          className="flex items-center gap-1 text-[11.5px] px-2.5 py-1 rounded-md bg-red-500/15 text-red-400 hover:bg-red-500/25"
                        >
                          <Undo2 size={12} /> Reject &amp; undo
                        </button>
                      </div>
                    </div>
                  )}
                  {m.reviewState === 'accepted' && (
                    <p className="mt-2 text-[11px] text-green-400 flex items-center gap-1"><Check size={11} /> Accepted</p>
                  )}
                  {m.reviewState === 'rejected' && (
                    <p className="mt-2 text-[11px] text-red-400 flex items-center gap-1"><Undo2 size={11} /> Reverted</p>
                  )}
                </div>
              ))}

              {isLoading && (
                <div className={`self-start max-w-[90%] rounded-xl py-2.5 text-[13px] text-kxmist ${embedded ? 'px-0' : 'px-3.5 border border-kxfg/10 bg-kxfg/[0.02]'}`}>
                  <p className="text-[11px] font-mono uppercase tracking-wider mb-1.5 bg-gradient-to-r from-kxpurple via-kxfg to-kxpurple bg-[length:200%_100%] bg-clip-text text-transparent animate-shimmer">{currentPhase}</p>
                  {liveSteps.length > 0 && <StepsToggle steps={liveSteps} onOpen={() => setStepsSheet('live')} />}
                </div>
              )}
            </div>

            {!heroMode && embedded && <div className="px-4 sm:px-6 lg:px-[max(1.5rem,calc((100%-56rem)/2))] pt-1">{metaRow}</div>}
            {!heroMode && composerEl}
          </section>
        </div>
      )}
    </>
  );
}
