import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import { Card, Button, Input, SkeletonRows } from '../components/ui';
import SiteAiCard from '../components/SiteAiCard';
import SiteDataCard from '../components/SiteDataCard';
import SiteServerCard from '../components/SiteServerCard';
import AutoDeployCard from '../components/AutoDeployCard';
import {
  listFiles, readFile, writeFile, createFolder, deleteFile, revertFile,
  previewUrl, publishProject, PublishError, getSiteViews, listSnapshots, saveSnapshot, restoreSnapshot, deleteSnapshot, runTerminalCommand, startProjectRuntime, syncProjectRuntime, getProjectServer, stopProjectServer,
} from '../lib/projectFiles';
import { friendlyPublishError } from '../lib/publishErrors';
import { formatBytes } from '../lib/formatBytes';
import { getProjectRepoLink, pushProjectToGithub, importRepoFromGithub } from '../lib/github';
import { listProjectEnvVars, setProjectEnvVar, deleteProjectEnvVar } from '../lib/projectEnvVars';
import { runSecurityCheck } from '../lib/securityCheck';
import { getBillingProfile } from '../lib/billing';
import { publishedSiteUrl } from '../lib/apiBase';
import { supabase } from '../lib/supabase';
import { getProjectPwa, setProjectPwa, uploadProjectPwaIcon, removeProjectPwaIcon } from '../lib/projectPwa';
import ShareSettingsCard from '../components/ShareSettingsCard';
import ExploreSettingsCard from '../components/ExploreSettingsCard';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { vscodeDark } from '@uiw/codemirror-theme-vscode';
import {
  File as FileIcon,
  FileImage,
  Folder,
  FolderPlus,
  FilePlus,
  Trash2,
  Save,
  RefreshCw,
  Undo2,
  Copy,
  ExternalLink,
  Code2,
  Eye,
  Rocket,
  TerminalSquare,
  Upload,
  Download,
  Maximize2,
  Minimize2,
  FolderInput,
  Move,
  SlidersHorizontal,
  Info,
  Plus,
  ChevronRight,
  ChevronDown,
  PanelLeft,
  PanelLeftClose,
  Shield,
  Lock,
  Loader2,
  Smartphone,
  KeyRound,
  Database,
  Server,
  History,
  Sparkles,
  MoreHorizontal,
  FolderTree,
  X as CloseIcon,
} from 'lucide-react';
import { friendlyError } from '../lib/errors';
import { folderPaths, canMoveInto, movedPath, joinPath } from '../lib/filePaths';

function Github({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.3.8-.6v-2.1c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.4-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2A11 11 0 0112 5.8c1 0 2 .1 3 .4 2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.5 11.5 0 0023.5 12C23.5 5.7 18.3.5 12 .5z" /></svg>
  );
}

/** Picks a CodeMirror language extension based on the file's extension. */
function languageForPath(path) {
  const ext = path.split('.').pop()?.toLowerCase();
  if (ext === 'html' || ext === 'htm') return html();
  if (ext === 'css') return css();
  if (ext === 'jsx') return javascript({ jsx: true });
  if (ext === 'tsx') return javascript({ jsx: true, typescript: true });
  if (ext === 'ts') return javascript({ typescript: true });
  if (ext === 'js' || ext === 'mjs') return javascript();
  if (ext === 'json') return javascript(); // close enough for highlighting, no dedicated json mode needed here
  return null;
}

const BINARY_PREFIX = '__KX_BINARY_BASE64__:';
const BINARY_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'pdf']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'svg']);
const ASSET_EXTS = new Set([...BINARY_EXTS, 'svg']);
const UNSUPPORTED_BINARY_EXTS = new Set(['eot', 'mp4', 'mp3', 'zip', 'wasm']);
const MAX_LOCAL_IMPORT_FILES = 300;
const MAX_LOCAL_IMPORT_BYTES = 5 * 1024 * 1024;
function extensionOf(path) { return path.split('/').pop()?.split('.').pop()?.toLowerCase() || ''; }
function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function mimeForPath(path) {
  const ext = extensionOf(path);
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', svg: 'image/svg+xml', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf' })[ext] || 'application/octet-stream';
}
function isUnsafeSvg(text) { return /<script\b/i.test(text) || /\bon[a-z][a-z0-9_-]*\s*=/i.test(text) || /javascript\s*:/i.test(text); }
function formatFileSize(bytes) { return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`; }
function isProbablyBinary(buffer) {
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    const value = bytes[i];
    if (value === 0) return true;
    if (value < 0x20 && value !== 0x09 && value !== 0x0a && value !== 0x0c && value !== 0x0d) return true;
  }
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return false; }
  catch { return true; }
}

/** Turns the flat [{path, is_folder}] list into a nested tree for rendering. */
function buildTree(files) {
  const root = { name: '', children: {}, isFolder: true };
  for (const f of files) {
    const parts = f.path.split('/');
    let node = root;
    parts.forEach((part, i) => {
      const isLast = i === parts.length - 1;
      if (!node.children[part]) {
        node.children[part] = {
          name: part,
          path: parts.slice(0, i + 1).join('/'),
          isFolder: isLast ? f.is_folder : true,
          children: {},
        };
      }
      node = node.children[part];
    });
  }
  return root;
}

function TreeNode({ node, depth, selectedPath, onSelect, onDelete, onMove, collapsed, onToggleFolder }) {
  const entries = Object.values(node.children).sort((a, b) =>
    a.isFolder === b.isFolder ? a.name.localeCompare(b.name) : a.isFolder ? -1 : 1
  );

  return (
    <>
      {entries.map((child) => {
        const hasChildren = child.isFolder && Object.keys(child.children).length > 0;
        const isOpen = !collapsed.has(child.path);
        return (
          <div key={child.path}>
            <div
              className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-[13px] cursor-pointer transition-colors duration-150 hover:bg-kxfg/5 ${
                selectedPath === child.path ? 'bg-kxfg/8 text-kxfg' : 'text-kxmist'
              }`}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              onClick={() => (child.isFolder ? onToggleFolder(child.path) : onSelect(child.path))}
            >
              <span className="flex items-center gap-1 min-w-0 flex-1">
                {child.isFolder ? (
                  hasChildren ? (
                    isOpen ? <ChevronDown size={12} className="shrink-0" /> : <ChevronRight size={12} className="shrink-0" />
                  ) : (
                    <span className="w-3 shrink-0" />
                  )
                ) : (
                  <span className="w-3 shrink-0" />
                )}
                <span className="flex items-center gap-1.5 truncate">
                  {child.isFolder ? <Folder size={13} className="shrink-0" /> : (ASSET_EXTS.has(extensionOf(child.name)) ? <FileImage size={13} className="shrink-0 text-kxpurple" /> : <FileIcon size={13} className="shrink-0" />)}
                  <span className="truncate">{child.name}</span>
                </span>
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(child.path, child.isFolder);
                }}
                className="opacity-40 md:opacity-0 md:group-hover:opacity-100 shrink-0 text-kxmist hover:text-kxfg p-1 -m-1 mr-1"
                title={`Move ${child.isFolder ? 'folder' : 'file'}`}
                aria-label={`Move ${child.name}`}
              >
                <Move size={12} />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(child.path);
                }}
                className="opacity-40 md:opacity-0 md:group-hover:opacity-100 shrink-0 text-kxmist hover:text-red-400 p-1 -m-1"
                title={`Delete ${child.isFolder ? 'folder' : 'file'}`}
              >
                <Trash2 size={12} />
              </button>
            </div>
            {child.isFolder && hasChildren && isOpen && (
              <TreeNode
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelect={onSelect}
                onDelete={onDelete}
                onMove={onMove}
                collapsed={collapsed}
                onToggleFolder={onToggleFolder}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

const ALLOWED_COMMANDS_HINT = 'git status|log|diff|branch, npm test|run|ls|lint, node --version, tsc --noEmit, ls, pwd';

function TerminalTab({ projectId, publishedUrl }) {
  const [lines, setLines] = useState([]);
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [runtime, setRuntime] = useState(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const [githubLink, setGithubLink] = useState(null);
  const [isPushing, setIsPushing] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    getProjectRepoLink(projectId).then(setGithubLink).catch(() => setGithubLink(null));
  }, [projectId]);

  useEffect(() => {
    startProjectRuntime(projectId)
      .then((result) => {
        setRuntime(result);
        setRuntimeError('');
        setLines((l) => [...l, { type: 'out', text: `Sandbox ready: ${result.framework} / ${result.packageManager}` }]);
      })
      .catch((err) => setRuntimeError(friendlyError(err)));
  }, [projectId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines]);

  const startRuntime = async () => {
    setRuntimeLoading(true);
    setRuntimeError('');
    try {
      const result = await startProjectRuntime(projectId);
      setRuntime(result);
      setLines((l) => [...l, { type: 'out', text: `Runtime started: ${result.url}` }]);
    } catch (err) {
      setRuntimeError(friendlyError(err));
      setLines((l) => [...l, { type: 'err', text: err.message }]);
    } finally {
      setRuntimeLoading(false);
    }
  };

  const syncRuntime = async () => {
    setRuntimeLoading(true);
    setRuntimeError('');
    try {
      const result = await syncProjectRuntime(projectId);
      setLines((l) => [...l, { type: 'out', text: `Synced ${result.fileCount} file(s) into the sandbox.` }]);
      const refreshed = await startProjectRuntime(projectId);
      setRuntime(refreshed);
      setLines((l) => [...l, { type: 'out', text: `Preview: ${refreshed.url}` }]);
    } catch (err) {
      setRuntimeError(friendlyError(err));
      setLines((l) => [...l, { type: 'err', text: err.message }]);
    } finally {
      setRuntimeLoading(false);
    }
  };

  const run = async (e) => {
    e.preventDefault();
    const raw = input.trim();
    if (!raw || isRunning) return;
    setInput('');
    const [command, ...args] = raw.split(/\s+/);
    setLines((l) => [...l, { type: 'cmd', text: raw }]);
    setIsRunning(true);
    try {
      const { ok, output } = await runTerminalCommand(projectId, command, args);
      setLines((l) => [...l, { type: ok ? 'out' : 'err', text: output }]);
    } catch (err) {
      setLines((l) => [...l, { type: 'err', text: err.message }]);
    } finally {
      setIsRunning(false);
    }
  };

  const pushToGithub = async () => {
    if (!githubLink) return;
    const commitMessage = prompt('Commit message:', 'Update from KingxTech workspace');
    if (commitMessage === null) return;
    setIsPushing(true);
    setLines((l) => [...l, { type: 'cmd', text: `push to ${githubLink.repo_full_name} (${githubLink.branch})` }]);
    try {
      const { commitUrl, filesChanged, filesSkipped } = await pushProjectToGithub(projectId, commitMessage);
      setLines((l) => [...l, { type: 'out', text: `Pushed ${filesChanged} file(s); skipped ${filesSkipped} generated/dependency file(s). ${commitUrl}` }]);
    } catch (err) {
      setLines((l) => [...l, { type: 'err', text: err.message }]);
    } finally {
      setIsPushing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[12px] text-kxmist font-mono truncate" title="Commands run inside this project's isolated runtime">Terminal</p>
        <div className="flex items-center gap-1.5 shrink-0">
          {runtime?.url && (
            <a href={runtime.url} target="_blank" rel="noreferrer" aria-label="Open preview" className="h-8 w-8 grid place-items-center rounded-lg border border-kxblue/30 text-kxblue hover:bg-kxblue/10">
              <ExternalLink size={14} />
            </a>
          )}
          <button type="button" onClick={syncRuntime} disabled={runtimeLoading} className="h-8 px-3 rounded-lg border border-kxfg/10 text-[12.5px] text-kxfg hover:bg-kxfg/[0.05] disabled:opacity-50">{runtimeLoading ? 'Working…' : 'Sync'}</button>
          <button type="button" onClick={startRuntime} disabled={runtimeLoading} className="h-8 px-3 rounded-lg bg-kx-gradient text-[12.5px] font-medium text-kxon disabled:opacity-50">Start</button>
        </div>
      </div>

      {runtime && (
        <div className="mb-2 rounded-lg border border-green-500/20 bg-green-500/5 px-3 py-2 text-[11px] font-mono text-green-300 break-all">
          ● {runtime.framework} · {runtime.packageManager} ·{' '}
          {publishedUrl ? (
            <>
              <a href={publishedUrl} target="_blank" rel="noreferrer" className="text-green-200 hover:text-kxfg underline underline-offset-2">
                {publishedUrl}
              </a>
              <span className="ml-2 inline-flex max-w-full items-center gap-1 text-[10px] text-kxmist/70">
                · <a href={runtime.url} target="_blank" rel="noreferrer" className="truncate hover:text-kxfg" title={runtime.url}>
                  Live dev preview
                </a>
              </span>
            </>
          ) : (
            <a href={runtime.url} target="_blank" rel="noreferrer" className="hover:text-kxfg underline underline-offset-2">
              {runtime.url}
            </a>
          )}
        </div>
      )}
      {runtimeError && (
        <div className="mb-2 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-[12px] text-red-300">
          {runtimeError}
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto bg-black/50 rounded-lg border border-kxfg/10 p-3 font-mono text-[12.5px] space-y-1.5">
        {lines.length === 0 && <p className="text-kxmist opacity-60">The isolated project terminal is ready.</p>}
        {lines.map((l, i) => (
          <div key={i} className={l.type === 'cmd' ? 'text-kxfg' : l.type === 'err' ? 'text-red-400' : 'text-green-400'}>
            {l.type === 'cmd' && <span className="text-kxpurple">$ </span>}
            <span className="whitespace-pre-wrap break-words">{l.text}</span>
          </div>
        ))}
      </div>

      <form onSubmit={run} className="flex items-center gap-2 mt-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isRunning ? 'Running…' : 'npm run build'}
          disabled={isRunning || runtimeLoading}
          className="flex-1 bg-black/40 border border-kxfg/10 rounded-lg px-3 py-2 text-[13px] font-mono text-kxmist outline-none focus:border-kxblue"
        />
        <Button type="submit" disabled={isRunning || runtimeLoading || !input.trim()}>Run</Button>
      </form>

      <div className="flex items-center justify-between gap-3 mt-2 min-h-8">
        <details className="text-[11px] text-kxmist min-w-0">
          <summary className="cursor-pointer select-none hover:text-kxfg">Allowed commands</summary>
          <p className="mt-1 leading-relaxed">npm, pnpm, yarn, bun, node, npx, git, tsc, vite, ls, pwd, cat. Runs inside this project's isolated runtime.</p>
        </details>
        {githubLink ? (
          <button
            onClick={pushToGithub}
            disabled={isPushing}
            className="flex items-center gap-1.5 text-[12px] px-2.5 py-1 rounded-md bg-kx-gradient disabled:opacity-50 shrink-0"
          >
            <Upload size={12} /> {isPushing ? 'Pushing…' : 'Push to GitHub'}
          </button>
        ) : (
          <span className="text-[11px] text-kxmist text-right">No GitHub repo linked. Link one in Console, then Credentials.</span>
        )}
      </div>
    </div>
  );
}

/** True on phones. Matches the workspace's own `md` breakpoint (768px), so desktop keeps the full cards. */
function useIsPhone() {
  const query = '(max-width: 767px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** A popup for one settings section: a bottom sheet on a phone. Closes on the backdrop, the X and Escape. */
function SettingsSheet({ title, onClose, children }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-h-[92dvh] flex flex-col rounded-t-2xl border-t border-kxfg/10 bg-kxsurface shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 h-14 border-b border-kxfg/10 shrink-0">
          <h2 className="text-[15px] font-semibold truncate">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={`Close ${title}`} className="min-w-11 min-h-11 -mr-2 flex items-center justify-center rounded-lg text-kxmist hover:text-kxfg">
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-6 space-y-3">{children}</div>
      </div>
    </div>
  );
}

/** Pick a folder in the project (or the project root): used for "Upload to…" and "Move to…". */
function FolderPickerSheet({ title, folders, disabled, onPick, onNewFolder, onClose }) {
  const row = 'w-full min-h-12 flex items-center gap-2.5 rounded-xl border border-kxfg/10 bg-kxfg/[0.02] px-3.5 py-2.5 text-left text-[13.5px] active:bg-kxfg/[0.06] disabled:opacity-40';
  return (
    <SettingsSheet title={title} onClose={onClose}>
      <button type="button" className={row} disabled={disabled('')} onClick={() => onPick('')}>
        <Folder size={15} className="shrink-0 text-kxpurple" /> <span className="truncate">Project root</span>
      </button>
      {folders.map((dir) => (
        <button key={dir} type="button" className={row} disabled={disabled(dir)} onClick={() => onPick(dir)} style={{ paddingLeft: `${14 + (dir.split('/').length - 1) * 14}px` }}>
          <Folder size={15} className="shrink-0 text-kxmist" /> <span className="truncate font-mono text-[12.5px]">{dir}</span>
        </button>
      ))}
      <button type="button" className={`${row} text-kxpurple`} onClick={onNewFolder}>
        <FolderPlus size={15} className="shrink-0" /> <span>New folder…</span>
      </button>
    </SettingsSheet>
  );
}

/**
 * One settings section. On desktop it renders the full card inline, as before. On a phone it shows a single compact
 * row (icon, name, one line of help); tapping it opens the same card in a popup, so the list stays short.
 */
function SettingsSection({ icon: Icon, title, summary, children }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!phone) return children;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-14 flex items-center gap-3 rounded-xl border border-kxfg/10 bg-kxfg/[0.02] px-3.5 py-2.5 text-left active:bg-kxfg/[0.06]"
        aria-haspopup="dialog"
      >
        <span className="w-9 h-9 rounded-lg bg-kxfg/5 flex items-center justify-center shrink-0"><Icon size={16} className="text-kxpurple" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium truncate">{title}</span>
          {summary && <span className="block text-[11.5px] text-kxmist truncate">{summary}</span>}
        </span>
        <ChevronRight size={16} className="text-kxmist shrink-0" />
      </button>
      {open && <SettingsSheet title={title} onClose={close}>{children}</SettingsSheet>}
    </>
  );
}

function SettingsGroupLabel({ children }) {
  // The group headings are only needed when the full cards are stacked; on a phone each row names itself.
  return <h2 className="hidden md:block pt-2 text-[11px] font-mono uppercase tracking-wider text-kxmist">{children}</h2>;
}

function SiteViewsCard({ projectId }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setStats(await getSiteViews(projectId)); } catch (err) { setError(friendlyError(err)); }
    setLoading(false);
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const max = stats ? Math.max(1, ...stats.daily.map((d) => d.views)) : 1;
  const fmt = (n) => Number(n).toLocaleString();
  return (
    <Card className="p-4 rounded-xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold">Visits</h3>
          <p className="text-[11.5px] text-kxmist mt-0.5 leading-relaxed">Page views of your published site.</p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="min-h-11 px-3 text-[12px] text-kxmist hover:text-kxfg disabled:opacity-50">{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && <p className="text-[12.5px] text-red-400 mt-2">{error}</p>}
      {stats && (
        <>
          <div className="grid grid-cols-4 gap-2 mt-3 text-center">
            {[['Today', stats.today], ['7 days', stats.last7], ['30 days', stats.last30], ['All time', stats.total]].map(([label, n]) => (
              <div key={label} className="rounded-lg border border-kxfg/10 bg-kxfg/[0.02] py-2 min-w-0">
                <p className="font-display text-[17px] leading-tight break-words">{fmt(n)}</p>
                <p className="text-[10.5px] text-kxmist">{label}</p>
              </div>
            ))}
          </div>
          {stats.total === 0 ? (
            <p className="text-[12px] text-kxmist mt-3">No visits yet. Publish your site and share the link, and visits will show up here.</p>
          ) : (
            <div className="mt-3 flex items-end gap-1 h-16" role="img" aria-label="Visits per day for the last 14 days">
              {stats.daily.map((d) => (
                <div key={d.day} title={`${d.day}: ${d.views}`} className="flex-1 rounded-t bg-kxpurple/80 min-h-[2px]" style={{ height: `${Math.max(3, Math.round((d.views / max) * 100))}%`, opacity: d.views === 0 ? 0.25 : 1 }} />
              ))}
            </div>
          )}
          <p className="text-[11px] text-kxmist mt-3 leading-relaxed">Counts page loads in real browsers. No cookies or IP addresses are stored. Bots and your own previews are not counted, and numbers are approximate. Days use UTC time.</p>
        </>
      )}
    </Card>
  );
}

function RestorePointsCard({ projectId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try { setData(await listSnapshots(projectId)); setError(''); } catch (err) { setError(friendlyError(err)); }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const run = async (key, action, success) => {
    setBusy(key); setError(''); setNotice('');
    try { const result = await action(); setNotice(typeof success === 'function' ? success(result) : success); await load(); return true; }
    catch (err) { setError(friendlyError(err)); return false; }
    finally { setBusy(''); }
  };

  const saveNow = () => run('save', () => saveSnapshot(projectId, 'Manual'), (r) => (r.created ? 'Restore point saved.' : 'Nothing has changed since your latest restore point.'));
  const restore = async (snap) => {
    if (!window.confirm(`Restore "${snap.label}" from ${new Date(snap.created_at).toLocaleString()}?\n\nYour current files will be replaced. Your current version is saved first, so you can undo this.`)) return;
    const ok = await run(`restore-${snap.id}`, () => restoreSnapshot(projectId, snap.id), (r) => `Restored ${r.restoredFiles} file(s). Publish again to put this version live.`);
    if (ok) window.dispatchEvent(new CustomEvent('kxpert:files-changed', { detail: { projectId } }));
  };
  const remove = (snap) => {
    if (!window.confirm('Delete this restore point? This cannot be undone.')) return;
    return run(`delete-${snap.id}`, () => deleteSnapshot(projectId, snap.id), 'Restore point deleted.');
  };

  return (
    <Card className="p-4 rounded-xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold">Restore points</h3>
          <p className="text-[11.5px] text-kxmist mt-0.5 leading-relaxed">
            A copy of your files is saved every time you publish. Go back to an earlier version if an edit or an AI change goes wrong.
          </p>
        </div>
        <button type="button" onClick={saveNow} disabled={busy !== ''} className="shrink-0 min-h-11 px-3 text-[12px] rounded-lg border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">{busy === 'save' ? 'Saving…' : 'Save now'}</button>
      </div>
      {error && <p className="text-[12.5px] text-red-400 mt-2">{error}</p>}
      {notice && <p className="text-[12.5px] text-emerald-300 mt-2">{notice}</p>}
      {data === null && !error && <SkeletonRows rows={2} className="mt-3" label="Loading restore points" />}
      {data && data.snapshots.length === 0 && (
        <p className="text-[12px] text-kxmist mt-3">No restore points yet. One is saved automatically the next time you publish.</p>
      )}
      <div className="flex flex-col gap-2 mt-3">
        {data?.snapshots.map((snap) => (
          <div key={snap.id} className="rounded-lg border border-kxfg/10 bg-kxfg/[0.02] p-3">
            <p className="text-[13px] font-medium break-words">{snap.label}</p>
            <p className="text-[11.5px] text-kxmist">{new Date(snap.created_at).toLocaleString()} · {snap.file_count} file{snap.file_count === 1 ? '' : 's'} · {formatBytes(snap.bytes)}</p>
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={() => restore(snap)} disabled={busy !== ''} className="min-h-11 px-3 text-[12.5px] rounded-lg border border-kxfg/10 hover:border-kxfg/30 disabled:opacity-50">{busy === `restore-${snap.id}` ? 'Restoring…' : 'Restore'}</button>
              <button type="button" onClick={() => remove(snap)} disabled={busy !== ''} className="min-h-11 px-3 text-[12.5px] rounded-lg text-kxmist hover:text-red-300 disabled:opacity-50">Delete</button>
            </div>
          </div>
        ))}
      </div>
      {data && <p className="text-[11px] text-kxmist mt-3 leading-relaxed">Your plan keeps the latest {data.keep} restore points. Older ones are removed automatically. They do not use your storage limit.</p>}
    </Card>
  );
}

function SiteSettingsTab({ projectId, publishedAt, autoDeploy, onAutoDeployToggle, deployState, autoDeployBusy }) {
  const [vars, setVars] = useState(null);
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState({});
  const [isPro, setIsPro] = useState(null);
  const [scRunning, setScRunning] = useState(false);
  const [scError, setScError] = useState('');
  const [scResult, setScResult] = useState(null);
  const [pwaEnabled, setPwaEnabled] = useState(false);
  const [pwaLoading, setPwaLoading] = useState(true);
  const [pwaSaving, setPwaSaving] = useState(false);
  const [pwaIconUrl, setPwaIconUrl] = useState(null);
  const [pwaIconBusy, setPwaIconBusy] = useState(false);
  const pwaIconInputRef = useRef(null);

  useEffect(() => {
    getBillingProfile().then(({ data }) => setIsPro(!!data?.is_pro_member));
    getProjectPwa(projectId)
      .then((pwa) => {
        setPwaEnabled(!!pwa?.enabled);
        setPwaIconUrl(pwa?.customIconUrl || null);
      })
      .catch((e) => setError(friendlyError(e)))
      .finally(() => setPwaLoading(false));
  }, [projectId]);

  const togglePwa = async (enabled) => {
    const confirmed = confirm(enabled
      ? 'Enable Install as App for this published site? KingxTech will add a scoped PWA manifest and service worker without changing your project files.'
      : 'Disable Install as App for this published site? New visits will stop registering the PWA. Existing installed app icons cannot be removed remotely.');
    if (!confirmed) return;
    setPwaSaving(true);
    setError('');
    try {
      await setProjectPwa(projectId, enabled);
      setPwaEnabled(enabled);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPwaSaving(false);
    }
  };

  const uploadIcon = async (file) => {
    if (!file) return;
    if (file.type !== 'image/png') {
      setError('Icon must be a PNG image. SVG and all other file types are not supported.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setError('Icon must be 1 MB or smaller.');
      return;
    }

    setPwaIconBusy(true);
    setError('');
    try {
      const data = await uploadProjectPwaIcon(projectId, file);
      setPwaIconUrl((data.customIconUrl || '') + '?v=' + Date.now());
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPwaIconBusy(false);
    }
  };

  const removeIcon = async () => {
    if (!pwaIconUrl || !confirm('Remove this custom PWA icon and return to the default KingxTech icon?')) return;
    setPwaIconBusy(true);
    setError('');
    try {
      await removeProjectPwaIcon(projectId);
      setPwaIconUrl(null);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPwaIconBusy(false);
    }
  };

  const runSecureCheck = async () => {
    setScRunning(true);
    setScError('');
    try {
      const result = await runSecurityCheck(projectId);
      setScResult(result);
    } catch (err) {
      setScError(friendlyError(err));
    } finally {
      setScRunning(false);
    }
  };

  const refresh = useCallback(() => {
    listProjectEnvVars(projectId).then(setVars).catch((e) => setError(friendlyError(e)));
  }, [projectId]);

  useEffect(() => { refresh(); }, [refresh]);

  const save = async () => {
    if (!key.trim()) return;
    setSaving(true);
    setError('');
    try {
      await setProjectEnvVar(projectId, key.trim(), value, isPublic);
      setKey('');
      setValue('');
      setIsPublic(false);
      refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteProjectEnvVar(projectId, id);
      refresh();
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  return (
    <div className="flex-1 min-w-0 overflow-y-auto space-y-2 md:space-y-4">
      <SettingsSection icon={Eye} title="Visits" summary="Page views of your published site">
        <SiteViewsCard projectId={projectId} />
      </SettingsSection>
      <AutoDeployCard enabled={autoDeploy} onToggle={onAutoDeployToggle} state={deployState} busy={autoDeployBusy} />
      <ShareSettingsCard projectId={projectId} />
      <ExploreSettingsCard projectId={projectId} published={!!publishedAt} />

      <SettingsGroupLabel>App &amp; install</SettingsGroupLabel>
      <SettingsSection icon={Smartphone} title="Install as App" summary="Let visitors add your site to their home screen">
      <Card className="p-4 rounded-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold">Install as App</h3>
            <p className="text-[11.5px] text-kxmist mt-0.5 leading-relaxed">
              Add PWA install support to this project only. It stays off for every project until its owner enables it here.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" className="sr-only peer" checked={pwaEnabled} disabled={pwaLoading || pwaSaving} onChange={(e) => togglePwa(e.target.checked)} />
            <span className="w-11 h-6 rounded-full bg-kxfg/10 peer-checked:bg-kxpurple transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-kxfg after:transition-transform peer-checked:after:translate-x-5" />
          </label>
        </div>
        <div className="mt-3 text-[11px] text-kxmist">
          {pwaLoading ? 'Loading PWA setting…' : pwaEnabled ? 'Enabled for this project.' : 'Disabled — the published site stays a normal website.'}
        </div>

        <div className="my-4 border-t border-kxfg/10" />

        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[14px] font-semibold min-w-0">Custom PWA icon</h3>
            <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full border border-kxpurple/30 bg-kxpurple/10 text-kxpurple">Plus</span>
          </div>
          <p className="text-[11.5px] text-kxmist leading-relaxed w-full min-w-0">Use a square PNG from 512×512 to 1024×1024, up to 1 MB.</p>
          {isPro ? (
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {pwaIconUrl && <img src={pwaIconUrl} alt="Custom PWA icon preview" className="w-12 h-12 rounded-xl border border-kxfg/10 object-cover bg-kxfg shrink-0" />}
              <button type="button" disabled={pwaIconBusy} onClick={() => pwaIconInputRef.current?.click()} className="text-[12px] px-2.5 py-1.5 rounded-lg bg-kxfg/5 border border-kxfg/10 text-kxmist hover:text-kxfg disabled:opacity-50">
                {pwaIconBusy ? 'Uploading…' : 'Upload icon'}
              </button>
              {pwaIconUrl && <button type="button" disabled={pwaIconBusy} onClick={removeIcon} className="text-[12px] text-red-300 hover:text-red-200 disabled:opacity-50">Remove icon</button>}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 text-[11.5px] text-kxmist">
                <Lock size={13} className="text-kxpurple shrink-0" />
                <span className="min-w-0">Custom icon is a Plus feature</span>
              </div>
              <a href="/billing" className="text-[12px] text-kxpurple hover:text-kxfg underline underline-offset-2">Upgrade in Billing</a>
            </div>
          )}
        </div>
        <input ref={pwaIconInputRef} type="file" accept="image/png" className="hidden" onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          uploadIcon(file);
        }} />
      </Card>
      </SettingsSection>

      <SettingsGroupLabel>Secrets &amp; environment</SettingsGroupLabel>
      <SettingsSection icon={KeyRound} title="Variables &amp; secrets" summary="Keys and settings your project can read">
      <Card className="p-4 rounded-xl">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-[14px] font-semibold">Environment variables &amp; secrets</h3>
            <p className="text-[11.5px] text-kxmist mt-0.5">Private by default, hidden until you reveal them. Injected into this project's runtime.</p>
          </div>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-kxfg/5 text-kxmist">Project only</span>
        </div>

        <div className="flex items-start gap-2 text-[12px] text-kxmist leading-relaxed mb-3">
          <Info size={13} className="mt-0.5 shrink-0" />
          <p>
            Variables belong only to this project. Public variables are exposed to the published site through{' '}
            <code className="text-kxfg">window.KX_ENV</code>. Never mark a secret as public.
          </p>
        </div>

        {error && (
          <p className="text-[12.5px] text-red-400 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 mb-3">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2 mb-4">
          {vars === null && <SkeletonRows rows={2} label="Loading variables" />}
          {vars?.length === 0 && <p className="text-[13px] text-kxmist">No variables set for this project yet.</p>}
          {vars?.map((v) => (
            <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border border-kxfg/10 bg-kxfg/[0.02] px-3 py-2.5">
              <div className="font-mono text-[13px] flex items-center gap-2 min-w-0">
                <span className="text-kxblue truncate">{v.key}</span>
                <span className="text-kxmist">=</span>
                <span className="truncate">{revealed[v.id] ? v.value : '••••••••'}</span>
                {v.is_public && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-sans shrink-0">Public</span>}
              </div>
              <div className="flex items-center gap-3 text-kxmist shrink-0">
                <button onClick={() => setRevealed((r) => ({ ...r, [v.id]: !r[v.id] }))} className="text-[11.5px] hover:text-kxfg">
                  {revealed[v.id] ? 'Hide' : 'Reveal'}
                </button>
                <button onClick={() => remove(v.id)} className="hover:text-red-400" title="Delete variable"><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] items-end gap-3">
          <Input label="Key" value={key} onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} placeholder="API_URL" />
          <Input label="Value" value={value} onChange={(e) => setValue(e.target.value)} />
          <label className="flex items-center gap-1.5 text-[12px] text-kxmist pb-2.5 cursor-pointer select-none">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            Public
          </label>
          <Button variant="glow" onClick={save} loading={saving} disabled={!key.trim()}><Plus size={14} /> Set</Button>
        </div>
      </Card>
      </SettingsSection>

      <SettingsGroupLabel>AI</SettingsGroupLabel>
      <SettingsSection icon={Sparkles} title="AI for your site" summary="Add an AI assistant to your published site">
        <SiteAiCard projectId={projectId} />
      </SettingsSection>
      <SettingsGroupLabel>Data</SettingsGroupLabel>
      <SettingsSection icon={Database} title="Data for your site" summary="Save forms, sign-ups and other records">
        <SiteDataCard projectId={projectId} />
      </SettingsSection>
      <SettingsGroupLabel>Server</SettingsGroupLabel>
      <SettingsSection icon={Server} title="Server for your site" summary="Your own Node API (Plus)">
        <SiteServerCard projectId={projectId} />
      </SettingsSection>

      <SettingsGroupLabel>Versions</SettingsGroupLabel>
      <SettingsSection icon={History} title="Restore points" summary="Go back to an earlier version">
        <RestorePointsCard projectId={projectId} />
      </SettingsSection>

      <SettingsGroupLabel>Security</SettingsGroupLabel>
      <SettingsSection icon={Shield} title="SecureCheck" summary="AI security review of your project (Plus)">
      <Card className="p-4 rounded-xl">
        <div className="flex items-center gap-2 mb-1">
          <Shield size={15} className="text-kxblue" />
          <h3 className="text-[14px] font-semibold">SecureCheck</h3>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-kxblue/15 text-kxblue font-sans">Plus</span>
        </div>
        <p className="text-[12.5px] text-kxmist mb-3 leading-relaxed">
          Dual-model security review for secrets, missing auth checks, injection risks, and similar issues.
        </p>

        {isPro === false && (
          <div className="flex items-start gap-2 rounded-lg border border-kxfg/10 bg-kxfg/[0.02] px-3.5 py-3 text-[12.5px] text-kxmist">
            <Lock size={13} className="shrink-0 mt-0.5" />
            <span>SecureCheck is available on the Plus plan. <a href="/billing" className="text-kxblue hover:underline">Upgrade to run it</a>.</span>
          </div>
        )}

        {isPro === true && (
          <>
            <Button variant="glow" onClick={runSecureCheck} loading={scRunning}>
              <Shield size={14} /> Run SecureCheck
            </Button>

            {scError && <p className="text-[12.5px] text-red-400 mt-3">{scError}</p>}

            {scResult && (
              <div className="mt-4 flex flex-col gap-4">
                <p className="text-[11.5px] text-kxmist">
                  Reviewed {scResult.filesReviewed} file(s)
                </p>
                <div className="rounded-lg border border-kxfg/10 bg-kxfg/[0.02] p-3.5">
                  <p className="text-[12px] font-semibold text-kxblue mb-2">Claude's review</p>
                  <pre className="text-[12px] whitespace-pre-wrap font-sans">{scResult.claude}</pre>
                </div>
                <div className="rounded-lg border border-kxfg/10 bg-kxfg/[0.02] p-3.5">
                  <p className="text-[12px] font-semibold text-kxblue mb-2">Gemini's review</p>
                  <pre className="text-[12px] whitespace-pre-wrap font-sans">{scResult.gemini}</pre>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      </SettingsSection>
    </div>
  );
}
export default function ProjectWorkspace() {
  useSeo({ title: 'Project Workspace — KingxTech', noindex: true });
  useRequireAuth();

  const { id: projectId } = useParams();
  const [files, setFiles] = useState([]);
  const [selectedPath, setSelectedPath] = useState(null);
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  // 'editor' | 'preview' | 'terminal' | 'settings'. Settings and Terminal live in the address (?tab=) so a refresh keeps you there.
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTabState] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'settings' || t === 'terminal' ? t : 'editor';
  });
  const setTab = useCallback((next) => {
    setTabState(next);
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === 'settings' || next === 'terminal') params.set('tab', next); else params.delete('tab');
      return params;
    }, { replace: true });
  }, [setSearchParams]);
  const [previewKey, setPreviewKey] = useState(0);
  const [runtimePreviewUrl, setRuntimePreviewUrl] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [copied, setCopied] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState(null);
  const [publishedAt, setPublishedAt] = useState(null);
  const [publishNotice, setPublishNotice] = useState(null); // { kind: 'success', url } | { kind: 'error', title, hint, details }
  const [publishSeconds, setPublishSeconds] = useState(0);
  const [isPublishing, setIsPublishing] = useState(false);
  // Auto deploy: any change to the project's files (save, AI edit, upload) re-publishes and restarts the server after a short pause.
  const [autoDeploy, setAutoDeploy] = useState(false);
  const [autoDeployBusy, setAutoDeployBusy] = useState(false);
  const [deployState, setDeployState] = useState({ phase: 'idle', at: null, message: '' });
  const [changeTick, setChangeTick] = useState(0);
  const noteChange = useCallback(() => setChangeTick((n) => n + 1), []);
  const autoDeployRef = useRef(false);
  const deployingRef = useRef(false);
  const deployPendingRef = useRef(false);
  const runAutoDeployRef = useRef(() => {});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState(null); // { label, done, total }
  const [collapsedFolders, setCollapsedFolders] = useState(() => new Set());
  const [mobileView, setMobileView] = useState('workspace'); // 'files' | 'workspace' — mobile only, both shown side-by-side on desktop
  const [barMenu, setBarMenu] = useState(false);
  const askAi = () => window.dispatchEvent(new Event('kx:open-kxpert'));
  const sendErrorToAi = (notice) => {
    const text = `Publishing my project failed: ${notice.title}\nPlease find the cause and fix it.\n\nError:\n${String(notice.details).slice(-3500)}`;
    window.dispatchEvent(new CustomEvent('kx:ask-kxpert', { detail: { text } }));
  };
  // Phone bottom bar: hide the floating chat button while it is showing (it has its own Ask AI tab).
  useEffect(() => {
    document.documentElement.classList.add('kx-ws-mobilenav');
    return () => document.documentElement.classList.remove('kx-ws-mobilenav');
  }, []);
  const folderInputRef = useRef(null);
  const uploadInputRef = useRef(null);
  const [pendingUpload, setPendingUpload] = useState(null); // files waiting for a destination folder
  const [moveTarget, setMoveTarget] = useState(null); // { path, isFolder } waiting for a destination folder

  // Live "AI is writing" view: Kai announces each file it writes and the
  // editor opens it and types the code in, like watching an agent in VS Code.
  const [aiTyping, setAiTyping] = useState(false);
  const [followAi, setFollowAi] = useState(() => {
    try { return localStorage.getItem('kx_follow_ai') !== '0'; } catch { return true; }
  });
  const followRef = useRef(followAi);
  const selectedPathRef = useRef(null);
  const dirtyRef = useRef(false);
  const aiTypingRef = useRef(false);
  const typingQueueRef = useRef(Promise.resolve());
  const typingJobsRef = useRef(0);
  const aliveRef = useRef(true);
  const editorViewRef = useRef(null);
  followRef.current = followAi;
  dirtyRef.current = dirty;
  const toggleFollowAi = () => setFollowAi((v) => {
    const next = !v;
    try { localStorage.setItem('kx_follow_ai', next ? '1' : '0'); } catch { /* ignore */ }
    return next;
  });
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const toggleFolder = (path) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  useEffect(() => {
    if (folderInputRef.current) folderInputRef.current.webkitdirectory = true;
  }, []);

  const tree = useMemo(() => buildTree(files), [files]);
  const url = previewUrl(projectId);
  const previewSrc = runtimePreviewUrl || publishedUrl || url;
  const hasUnpublishedChanges = Boolean(
    publishedAt && files.some((file) => file.updated_at && new Date(file.updated_at).getTime() > new Date(publishedAt).getTime())
  );

  const refreshFiles = useCallback(async () => {
    setIsLoadingFiles(true);
    setError('');
    try {
      const data = await listFiles(projectId);
      setFiles(data);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsLoadingFiles(false);
    }
  }, [projectId]);

  useEffect(() => {
    refreshFiles();
  }, [refreshFiles]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('projects')
      .select('slug, published_at')
      .eq('id', projectId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setPublishedAt(data?.published_at || null);
        const slug = data?.published_at && data?.slug ? data.slug : null;
        setPublishedUrl(slug ? publishedSiteUrl(slug) : null);
      });
    return () => { cancelled = true; };
  }, [projectId]);


  // The Kai drawer broadcasts this after it edits files in this
  // project, so the tree/editor/preview here stay in sync automatically.
  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.projectId !== projectId) return;
      refreshFiles();
      noteChange();
      if (tab === 'preview') setPreviewKey((k) => k + 1);
      // keep the open file's content current, unless the AI is still typing it or the user has unsaved edits
      if (selectedPath && !aiTypingRef.current && !dirtyRef.current) openFile(selectedPath);
    };
    window.addEventListener('kxpert:files-changed', handler);
    return () => window.removeEventListener('kxpert:files-changed', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, refreshFiles, tab, selectedPath]);

  // Types `next` into the editor over ~1.5s (never longer), then settles on the exact text.
  const typeIntoEditor = useCallback(async (path, next) => {
    setTab('editor');
    setMobileView('workspace');
    selectedPathRef.current = path;
    setSelectedPath(path);
    setDirty(false);
    if (next.length > 60000) { setContent(next); return; }
    setContent('');
    const frames = 90; // ~1.5s at 60fps
    const step = Math.max(24, Math.ceil(next.length / frames));
    for (let i = step; i < next.length; i += step) {
      if (!aliveRef.current || !followRef.current) break;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      setContent(next.slice(0, i));
      const scroller = editorViewRef.current?.scrollDOM;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }
    if (aliveRef.current) { setContent(next); setDirty(false); }
  }, []);

  useEffect(() => {
    const onWritten = (e) => {
      const { projectId: pid, path, content: next } = e.detail || {};
      if (pid !== projectId || typeof path !== 'string' || typeof next !== 'string') return;
      refreshFiles();
      if (!followRef.current) return;
      // never pull the user away from a file they have unsaved edits in
      if (dirtyRef.current && selectedPathRef.current !== path) return;
      typingJobsRef.current += 1;
      aiTypingRef.current = true;
      setAiTyping(true);
      typingQueueRef.current = typingQueueRef.current
        .then(() => typeIntoEditor(path, next))
        .catch(() => {})
        .finally(() => {
          typingJobsRef.current -= 1;
          if (typingJobsRef.current <= 0) {
            typingJobsRef.current = 0;
            aiTypingRef.current = false;
            if (aliveRef.current) setAiTyping(false);
          }
        });
    };
    window.addEventListener('kxpert:file-written', onWritten);
    return () => window.removeEventListener('kxpert:file-written', onWritten);
  }, [projectId, refreshFiles, typeIntoEditor]);

  // Backup of unsaved edits on this device, so a reload (phone power change, memory kill, sign-in prompt) cannot lose them.
  const draftKey = (path) => `kx_draft:${projectId}:${path}`;
  const clearDraft = (path) => { try { localStorage.removeItem(draftKey(path)); } catch { /* ignore */ } };
  const [draftRestored, setDraftRestored] = useState(false);
  useEffect(() => {
    if (!dirty || !selectedPath || aiTyping) return undefined;
    const timer = setTimeout(() => {
      try { localStorage.setItem(draftKey(selectedPath), JSON.stringify({ content, savedAt: Date.now() })); } catch { /* storage full or blocked */ }
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, dirty, selectedPath, aiTyping, projectId]);

  const openFile = async (path) => {
    try {
      const file = await readFile(projectId, path);
      selectedPathRef.current = path;
      setSelectedPath(path);
      const saved = file.content ?? '';
      let draft = null;
      try { draft = JSON.parse(localStorage.getItem(draftKey(path)) || 'null'); } catch { /* ignore */ }
      const restore = draft && typeof draft.content === 'string' && draft.content !== saved && Date.now() - draft.savedAt < 14 * 86400000;
      if (draft && !restore) clearDraft(path);
      setContent(restore ? draft.content : saved);
      setDirty(!!restore);
      setDraftRestored(!!restore);
      setMobileView('workspace');
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const save = async () => {
    if (!selectedPath) return;
    setIsSaving(true);
    try {
      await writeFile(projectId, selectedPath, content);
      clearDraft(selectedPath);
      setDraftRestored(false);
      setDirty(false);
      await refreshFiles();
      noteChange();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const undoFile = async () => {
    if (!selectedPath) return;
    if (!confirm(`Revert "${selectedPath}" to its previous saved version?`)) return;
    setIsUndoing(true);
    try {
      await revertFile(projectId, selectedPath);
      await openFile(selectedPath);
      await refreshFiles();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsUndoing(false);
    }
  };

  const newFile = async () => {
    const path = prompt('New file path (e.g. index.html):');
    if (!path) return;
    try {
      await writeFile(projectId, path, '');
      await refreshFiles();
      noteChange();
      openFile(path);
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const newFolder = async () => {
    const path = prompt('New folder path (e.g. src/components):');
    if (!path) return;
    try {
      await createFolder(projectId, path);
      await refreshFiles();
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const removePath = async (path) => {
    if (!confirm(`Delete "${path}"? You can undo this from the version history if needed.`)) return;
    try {
      await deleteFile(projectId, path);
      noteChange();
      if (selectedPath === path) {
        setSelectedPath(null);
        setContent('');
      }
      await refreshFiles();
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  const newFolderFromPicker = async () => {
    const name = prompt('New folder name (e.g. images or assets/photos):');
    const path = (name || '').trim().replace(/^\/+|\/+$/g, '');
    if (!path) return null;
    try {
      await createFolder(projectId, path);
      await refreshFiles();
      return path;
    } catch (err) {
      setError(friendlyError(err));
      return null;
    }
  };

  // Moves a file, or a folder with everything in it. Copies first and deletes the original only after every copy worked.
  const movePath = async (src, isFolder, destDir) => {
    setMoveTarget(null);
    if (!canMoveInto(src, isFolder, destDir)) return;
    const dest = movedPath(src, destDir);
    const clash = files.some((f) => f.path === dest || (isFolder && f.path.startsWith(`${dest}/`)));
    if (clash && !confirm(`"${dest}" already exists. Replace it?`)) return;
    setIsImporting(true);
    setError('');
    try {
      if (isFolder) {
        const inside = files.filter((f) => f.path.startsWith(`${src}/`));
        setImportStatus({ label: `Moving ${src}`, done: 0, total: inside.length });
        await createFolder(projectId, dest);
        let done = 0;
        for (const f of inside) {
          const target = dest + f.path.slice(src.length);
          if (f.is_folder) await createFolder(projectId, target);
          else await writeFile(projectId, target, (await readFile(projectId, f.path)).content ?? '');
          done += 1;
          setImportStatus({ label: `Moving ${src}`, done, total: inside.length });
        }
      } else {
        await writeFile(projectId, dest, (await readFile(projectId, src)).content ?? '');
      }
      await deleteFile(projectId, src);
      noteChange();
      if (selectedPath && (selectedPath === src || selectedPath.startsWith(`${src}/`))) {
        const next = dest + selectedPath.slice(src.length);
        setSelectedPath(null);
        setContent('');
        await refreshFiles();
        await openFile(next).catch(() => {});
      } else {
        await refreshFiles();
      }
    } catch (err) {
      setError(`Could not move "${src}". Nothing was deleted. ${friendlyError(err)}`);
      await refreshFiles();
    } finally {
      setIsImporting(false);
      setImportStatus(null);
    }
  };

  const openProjectPreview = async () => {
    setPreviewLoading(true);
    setPreviewError('');
    try {
      // Modern projects must be rendered by the isolated sandbox runtime.
      // The old /preview route only serves virtual text files and cannot compile TSX/JSX.
      const runtime = await startProjectRuntime(projectId);
      setRuntimePreviewUrl(runtime.url);
      setPreviewKey((k) => k + 1);
      setTab('preview');
    } catch (err) {
      // Fall back to the classic preview for simple HTML/CSS/JS projects.
      setPreviewError(friendlyError(err));
      setRuntimePreviewUrl(null);
      setPreviewKey((k) => k + 1);
      setTab('preview');
    } finally {
      setPreviewLoading(false);
    }
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publishedUrl || runtimePreviewUrl || url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API can fail silently on some browsers/permissions — no-op.
    }
  };

  useEffect(() => {
    if (!isPublishing) return undefined;
    setPublishSeconds(0);
    const timer = setInterval(() => setPublishSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [isPublishing]);

  const publish = async () => {
    setIsPublishing(true);
    setPublishNotice(null);
    setError('');
    const startedAt = Date.now();
    const loadPublishedAt = async () => {
      const { data, error: publishedAtError } = await supabase
        .from('projects')
        .select('published_at, slug')
        .eq('id', projectId)
        .maybeSingle();
      if (publishedAtError) throw publishedAtError;
      return data;
    };
    try {
      const { url: hostedUrl } = await publishProject(projectId);
      setPublishedUrl(hostedUrl);
      const row = await loadPublishedAt().catch(() => null);
      if (row) setPublishedAt(row.published_at || null);
      setPublishNotice({ kind: 'success', url: hostedUrl });
    } catch (err) {
      // If the connection dropped or timed out, the server may still have finished. Check before reporting failure.
      if (err instanceof PublishError && (err.network || err.status >= 502)) {
        const row = await loadPublishedAt().catch(() => null);
        if (row?.slug && row.published_at && new Date(row.published_at).getTime() >= startedAt - 5000) {
          const recoveredUrl = publishedSiteUrl(row.slug);
          setPublishedUrl(recoveredUrl);
          setPublishedAt(row.published_at);
          setPublishNotice({ kind: 'success', url: recoveredUrl });
          setIsPublishing(false);
          return;
        }
      }
      setPublishNotice({ kind: 'error', ...friendlyPublishError({ message: err?.message, status: err?.status, network: err?.network }) });
    } finally {
      setIsPublishing(false);
    }
  };

  useEffect(() => {
    let live = true;
    supabase.from('projects').select('auto_deploy').eq('id', projectId).maybeSingle()
      .then(({ data }) => { if (live) { const on = !!data?.auto_deploy; autoDeployRef.current = on; setAutoDeploy(on); } }, () => {});
    return () => { live = false; };
  }, [projectId]);

  const toggleAutoDeploy = async () => {
    const next = !autoDeploy;
    setAutoDeployBusy(true);
    setError('');
    const { error: err } = await supabase.from('projects').update({ auto_deploy: next }).eq('id', projectId);
    if (err) setError(friendlyError(err));
    else {
      autoDeployRef.current = next;
      setAutoDeploy(next);
      setDeployState({ phase: 'idle', at: null, message: '' });
    }
    setAutoDeployBusy(false);
  };

  const publishedAtRef = useRef(null);
  publishedAtRef.current = publishedAt;
  const runAutoDeploy = async () => {
    if (!autoDeployRef.current) return;
    if (deployingRef.current) { deployPendingRef.current = true; return; }
    if (dirtyRef.current) { setDeployState({ phase: 'waiting', at: null, message: 'Waiting for you to save your edits.' }); return; }
    deployingRef.current = true;
    setDeployState({ phase: 'deploying', at: null, message: '' });
    const done = [];
    try {
      const srv = await getProjectServer(projectId).catch(() => null);
      if (srv?.settings?.enabled) { await stopProjectServer(projectId); done.push('Server restarted with the new code'); }
      if (publishedAtRef.current) { await publishProject(projectId); setPublishedAt(new Date().toISOString()); done.push('live site updated'); }
      setDeployState({
        phase: 'done', at: new Date(),
        message: done.length ? `${done.join(', ')}.` : 'Nothing to deploy yet. Publish your site once and it will update by itself after that.',
      });
    } catch (err) {
      setDeployState({ phase: 'error', at: null, message: friendlyError(err) });
    } finally {
      deployingRef.current = false;
      if (deployPendingRef.current) { deployPendingRef.current = false; noteChange(); }
    }
  };
  runAutoDeployRef.current = runAutoDeploy;

  useEffect(() => {
    if (!changeTick || !autoDeployRef.current) return undefined;
    setDeployState((st) => (st.phase === 'deploying' ? st : { phase: 'waiting', at: null, message: 'Change noticed. Deploying in a few seconds…' }));
    const timer = setTimeout(() => { runAutoDeployRef.current(); }, 8000);
    return () => clearTimeout(timer);
  }, [changeTick]);

  const importFromGithub = async () => {
    const repoFullName = prompt('GitHub repo to import from (owner/repo):');
    if (!repoFullName) return;
    const branch = prompt('Branch:', 'main') || 'main';
    setIsImporting(true);
    setImportStatus({ label: `Downloading ${repoFullName.trim()} from GitHub. Big repos can take a minute.`, done: 0, total: 0 });
    setError('');
    try {
      const { filesImported, skipped } = await importRepoFromGithub(projectId, repoFullName.trim(), branch.trim());
      await refreshFiles();
      noteChange();
      alert(`Imported ${filesImported} file(s).${skipped.length ? `\n\nSkipped ${skipped.length}:\n${skipped.slice(0, 10).join('\n')}${skipped.length > 10 ? '\n…' : ''}` : ''}`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsImporting(false);
      setImportStatus(null);
    }
  };

  const importLocalFolder = () => folderInputRef.current?.click();

  const handleAssetUploads = async (inputFiles, dir = '') => {
    const selected = Array.from(inputFiles || []);
    if (!selected.length) return;
    setIsImporting(true);
    setError('');
    let imported = 0;
    const importedPaths = [];
    const skipped = [];
    let seen = 0;
    for (const file of selected) {
      setImportStatus({ label: `Uploading ${file.name}`, done: seen, total: selected.length });
      seen += 1;
      const ext = extensionOf(file.name);
      if (!ASSET_EXTS.has(ext)) { skipped.push(`${file.name} (unsupported type; use PNG, JPG/JPEG, GIF, WebP, AVIF, ICO, SVG, WOFF/WOFF2, TTF, OTF, or PDF)`); continue; }
      if (file.size > MAX_LOCAL_IMPORT_BYTES) { skipped.push(`${file.name} (over 5 MB; choose a smaller file)`); continue; }
      try {
        let content;
        if (ext === 'svg') {
          content = await file.text();
          if (isUnsafeSvg(content)) throw new Error('SVG contains script, an on* event handler, or a javascript: URL.');
          if (!/<svg(?:\s|>)/i.test(content)) throw new Error('This .svg file does not contain an SVG image.');
        } else {
          content = BINARY_PREFIX + bytesToBase64(await file.arrayBuffer());
        }
        const target = joinPath(dir, file.name);
        await writeFile(projectId, target, content);
        imported += 1;
        importedPaths.push(target);
      } catch (err) { skipped.push(`${file.name} (${err.message})`); }
    }
    if (imported > 0) noteChange();
    await refreshFiles();
    if (importedPaths.length > 0) await openFile(importedPaths[importedPaths.length - 1]).catch(() => {});
    setIsImporting(false);
    setImportStatus(null);
    if (skipped.length) setError(`Uploaded ${imported} file(s). ${skipped.length} file(s) were not uploaded: ${skipped.slice(0, 4).join('; ')}${skipped.length > 4 ? '; …' : ''}`);
  };

  const handleUploadInputChange = async (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length) setPendingUpload(selected);
  };

  const handleLocalFolderSelected = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = ''; // allow re-selecting the same folder later
    if (fileList.length === 0) return;

    setIsImporting(true);
    setError('');
    setImportStatus({ label: 'Reading your folder', done: 0, total: 0 });
    let imported = 0;
    const skipped = [];
    const queue = [];

    for (const file of fileList) {
      const relPath = file.webkitRelativePath.split('/').slice(1).join('/') || file.name;
      if (relPath.split('/').some((part) => part === '.env' || part.startsWith('.env.'))) { skipped.push(`${relPath} (environment files are not imported)`); continue; }
      if (relPath.includes('node_modules/') || relPath.includes('.git/')) continue;
      if (queue.length >= MAX_LOCAL_IMPORT_FILES) { skipped.push(`${relPath} (file limit reached)`); continue; }
      const ext = extensionOf(relPath);
      if (file.size > MAX_LOCAL_IMPORT_BYTES) { skipped.push(`${relPath} (over 5 MB)`); continue; }
      if (UNSUPPORTED_BINARY_EXTS.has(ext)) { skipped.push(`${relPath} (unsupported binary type)`); continue; }
      queue.push({ file, relPath, ext });
    }

    let done = 0;
    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length) {
        const { file, relPath, ext } = queue[cursor]; cursor += 1;
        setImportStatus({ label: `Importing ${relPath}`, done, total: queue.length });
        try {
          let text;
          if (BINARY_EXTS.has(ext)) text = BINARY_PREFIX + bytesToBase64(await file.arrayBuffer());
          else {
            const raw = await file.arrayBuffer();
            if (isProbablyBinary(raw)) throw new Error('Unsupported binary type; import only text files and supported image/font/PDF assets.');
            text = await file.text();
            if (ext === 'svg' && isUnsafeSvg(text)) throw new Error('SVG contains unsafe script or event code.');
          }
          await writeFile(projectId, relPath, text);
          imported += 1;
        } catch (err) {
          skipped.push(`${relPath} (${err.message})`);
        }
        done += 1;
        setImportStatus({ label: `Importing ${relPath}`, done, total: queue.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));

    setImportStatus({ label: 'Refreshing files', done: queue.length, total: queue.length });
    await refreshFiles();
    setIsImporting(false);
    setImportStatus(null);
    alert(`Imported ${imported} file(s).${skipped.length ? `\n\nSkipped ${skipped.length}:\n${skipped.slice(0, 10).join('\n')}${skipped.length > 10 ? '\n…' : ''}` : ''}`);
  };

  const selectedExt = selectedPath ? extensionOf(selectedPath) : '';
  const selectedIsBinary = typeof content === 'string' && content.startsWith(BINARY_PREFIX);
  const selectedIsImage = Boolean(selectedPath && IMAGE_EXTS.has(selectedExt));
  const selectedIsAssetPreview = selectedIsImage || selectedIsBinary;
  const selectedImageSrc = selectedExt === 'svg'
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`
    : `data:${mimeForPath(selectedPath || '')};base64,${content.startsWith(BINARY_PREFIX) ? content.slice(BINARY_PREFIX.length) : ''}`;
  const selectedSize = selectedIsBinary ? (() => { const encoded = content.slice(BINARY_PREFIX.length); const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0; return Math.max(0, Math.floor(encoded.length * 3 / 4) - padding); })() : selectedExt === 'svg' ? new Blob([content || '']).size : 0;
  const downloadSelectedBinary = () => {
    if (!selectedPath || !selectedIsBinary) return;
    const raw = atob(content.slice(BINARY_PREFIX.length));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    const objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeForPath(selectedPath) }));
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = selectedPath.split('/').pop() || 'download';
    anchor.click();
    URL.revokeObjectURL(objectUrl);
  };

  return (
    <DashboardShell fullWidth>
      {/* Workspace bar: where the site stands, and the one action that matters (Publish) */}
      <div className="kx-ws-bar flex flex-wrap items-center gap-x-2 gap-y-1 mb-3">
        <h1 className="font-display text-[17px] sm:text-xl font-semibold min-w-0 flex-1">Workspace</h1>
        <button type="button" onClick={askAi} className="hidden md:flex items-center gap-1.5 min-h-11 px-3 rounded-xl border border-kxfg/10 text-[13px] text-kxmist hover:text-kxfg hover:border-kxfg/25">
          <Sparkles size={14} className="text-kxpurple" /> Ask Kai
        </button>
        <button
          type="button"
          onClick={publish}
          disabled={isPublishing}
          className={`flex items-center gap-1.5 min-h-11 px-4 rounded-xl text-[13.5px] font-medium shrink-0 disabled:opacity-60 transition-colors ${
            publishedUrl && !hasUnpublishedChanges
              ? 'border border-kxfg/15 text-kxmist hover:text-kxon'
              : 'bg-kx-gradient text-kxon shadow-lg shadow-kxpurple/20 hover:brightness-110'
          }`}
        >
          <Rocket size={15} />
          {isPublishing
            ? `Publishing… ${publishSeconds}s`
            : publishedUrl
              ? hasUnpublishedChanges ? 'Publish changes' : 'Republish'
              : 'Publish'}
        </button>
        <div className="relative shrink-0">
          <button type="button" onClick={() => setBarMenu((v) => !v)} aria-label="More workspace actions" aria-expanded={barMenu} aria-haspopup="menu" className="min-h-11 min-w-11 grid place-items-center rounded-xl border border-kxfg/10 text-kxmist hover:text-kxfg">
            <MoreHorizontal size={18} />
          </button>
          {barMenu && (
            <>
              <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setBarMenu(false)} />
              <div role="menu" className="absolute right-0 top-12 z-50 w-48 rounded-xl border border-kxfg/10 bg-kxsurface p-1.5 shadow-xl shadow-black/40">
                <button role="menuitem" type="button" onClick={() => { setBarMenu(false); copyLink(); }} className="w-full flex items-center gap-2.5 min-h-11 px-3 rounded-lg text-[13px] text-kxmist hover:text-kxfg hover:bg-kxfg/[0.05]">
                  <Copy size={14} /> {copied ? 'Copied' : 'Copy link'}
                </button>
                {publishedUrl && (
                  <a role="menuitem" href={publishedUrl} target="_blank" rel="noreferrer" onClick={() => setBarMenu(false)} className="w-full flex items-center gap-2.5 min-h-11 px-3 rounded-lg text-[13px] text-kxmist hover:text-kxfg hover:bg-kxfg/[0.05]">
                    <ExternalLink size={14} /> Open live site
                  </a>
                )}
                <button role="menuitem" type="button" onClick={() => { setBarMenu(false); refreshFiles(); }} className="w-full flex items-center gap-2.5 min-h-11 px-3 rounded-lg text-[13px] text-kxmist hover:text-kxfg hover:bg-kxfg/[0.05]">
                  <RefreshCw size={14} className={isLoadingFiles ? 'animate-spin' : ''} /> Refresh files
                </button>
              </div>
            </>
          )}
        </div>
        <div className="basis-full flex items-center gap-2 min-w-0 order-last">
          {publishedUrl && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-green-500/15 text-green-400 shrink-0">Live</span>}
          {hasUnpublishedChanges && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 shrink-0">Unpublished changes</span>}
          <p className="text-[12px] text-kxmist truncate">
            {publishedUrl ? publishedUrl.replace(/^https?:\/\//, '') : 'Not published yet. Preview runs in an isolated sandbox.'}
          </p>
        </div>
      </div>

      {isPublishing && (
        <Card className="p-3 mb-4 rounded-xl border border-kxpurple/30 bg-kxpurple/10 text-[13px]" role="status">
          <p className="flex items-center gap-2 text-kxfg"><Loader2 size={14} className="animate-spin shrink-0" /> Building and publishing your site ({publishSeconds}s)</p>
          <p className="text-kxmist mt-1">Keep this page open. The first publish of a project with packages can take a few minutes.</p>
        </Card>
      )}
      {!isPublishing && publishNotice?.kind === 'success' && (
        <Card className="p-3 mb-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 text-[13px]" role="status">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-emerald-200 font-medium">Published. Your site is live.</p>
              <a href={publishNotice.url} target="_blank" rel="noreferrer" className="text-kxblue underline break-all">{publishNotice.url}</a>
            </div>
            <button type="button" onClick={() => setPublishNotice(null)} aria-label="Dismiss" className="min-h-11 min-w-11 -mt-2 -mr-2 text-kxmist hover:text-kxfg">✕</button>
          </div>
        </Card>
      )}
      {!isPublishing && publishNotice?.kind === 'error' && (
        <Card className="p-3 mb-4 rounded-xl border border-red-500/30 bg-red-500/10 text-[13px]" role="alert">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-red-200 font-medium">{publishNotice.title}</p>
              <p className="text-red-200/80 mt-1">{publishNotice.hint}</p>
            </div>
            <button type="button" onClick={() => setPublishNotice(null)} aria-label="Dismiss" className="min-h-11 min-w-11 -mt-2 -mr-2 text-red-200/70 hover:text-kxfg">✕</button>
          </div>
          {publishNotice.details && (
            <details className="mt-2">
              <summary className="cursor-pointer text-red-200/70 min-h-8">Technical details</summary>
              <pre className="mt-1 whitespace-pre-wrap break-words text-[12px] text-red-200/80 font-mono">{publishNotice.details}</pre>
            </details>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {publishNotice.details && (
              <button type="button" onClick={() => sendErrorToAi(publishNotice)} className="flex items-center gap-1.5 min-h-11 px-4 rounded-lg bg-kx-gradient font-medium text-kxon"><Sparkles size={14} /> Send to Kai</button>
            )}
            <button type="button" onClick={publish} className="min-h-11 px-3 rounded-lg border border-red-300/30 text-red-100 hover:text-kxfg">Try again</button>
          </div>
        </Card>
      )}
      {error && (
        <Card className="p-3 mb-4 rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 text-[13px]">
          {error}
        </Card>
      )}

      {pendingUpload && (
        <FolderPickerSheet
          title={`Upload ${pendingUpload.length === 1 ? pendingUpload[0].name : `${pendingUpload.length} files`} to…`}
          folders={folderPaths(files)}
          disabled={() => false}
          onClose={() => setPendingUpload(null)}
          onPick={(dir) => { const picked = pendingUpload; setPendingUpload(null); handleAssetUploads(picked, dir); }}
          onNewFolder={async () => { const dir = await newFolderFromPicker(); if (dir !== null) { const picked = pendingUpload; setPendingUpload(null); handleAssetUploads(picked, dir); } }}
        />
      )}
      {moveTarget && (
        <FolderPickerSheet
          title={`Move ${moveTarget.path} to…`}
          folders={folderPaths(files)}
          disabled={(dir) => !canMoveInto(moveTarget.path, moveTarget.isFolder, dir)}
          onClose={() => setMoveTarget(null)}
          onPick={(dir) => movePath(moveTarget.path, moveTarget.isFolder, dir)}
          onNewFolder={async () => { const dir = await newFolderFromPicker(); if (dir !== null) movePath(moveTarget.path, moveTarget.isFolder, dir); }}
        />
      )}
      <input ref={uploadInputRef} type="file" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.avif,.ico,.svg,.woff,.woff2,.ttf,.otf,.pdf" style={{ display: 'none' }} onChange={handleUploadInputChange} />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory="true"
        directory=""
        multiple
        style={{ display: 'none' }}
        onChange={handleLocalFolderSelected}
      />

      <div className={isFullscreen
        ? 'kx-ws-grid kx-ws-full fixed inset-0 z-50 bg-kxsurface p-3 md:p-4 flex flex-col md:grid md:grid-cols-[260px_1fr] md:grid-rows-1 gap-3 md:gap-4 overflow-hidden'
        : 'kx-ws-grid kx-ws-fill flex flex-col md:grid md:grid-cols-[260px_1fr] md:grid-rows-1 gap-3 md:gap-4'
      }>
        {/* File tree — full panel on mobile (toggled via the Files button), always-visible sidebar on desktop */}
        <Card className={`kx-ws-files ${mobileView === 'files' ? 'flex' : 'hidden'} md:flex flex-col rounded-[20px] p-3 shadow-lg shadow-black/10 overflow-y-auto ${isFullscreen ? 'flex-1 min-h-0 md:h-full' : 'h-full'}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const dropped = Array.from(e.dataTransfer.files || []); if (dropped.length) setPendingUpload(dropped); }}>
          <div className="flex items-center justify-between mb-2 px-1 shrink-0">
            <span className="text-[11px] font-mono uppercase tracking-wider text-kxmist">Files</span>
            <div className="flex items-center gap-2.5">
              <button onClick={newFile} title="New file" className="text-kxmist hover:text-kxfg p-0.5">
                <FilePlus size={14} />
              </button>
              <button onClick={newFolder} title="New folder" className="text-kxmist hover:text-kxfg p-0.5">
                <FolderPlus size={14} />
              </button>
              <button onClick={() => uploadInputRef.current?.click()} disabled={isImporting} title="Upload images and files into a folder (max 5 MB each)" className="text-kxmist hover:text-kxfg disabled:opacity-50 p-0.5">
                <Upload size={14} />
              </button>
              <button onClick={importFromGithub} disabled={isImporting} title="Import from GitHub repo" className="text-kxmist hover:text-kxfg disabled:opacity-50 p-0.5">
                <Github size={14} />
              </button>
              <button onClick={importLocalFolder} disabled={isImporting} title="Import local folder" className="text-kxmist hover:text-kxfg disabled:opacity-50 p-0.5">
                <FolderInput size={14} />
              </button>
              <button
                onClick={() => setMobileView('workspace')}
                title="Back to editor"
                className="md:hidden text-kxmist hover:text-kxfg p-0.5"
              >
                <PanelLeftClose size={14} />
              </button>
            </div>
          </div>
          {isImporting && (
            <div className="px-1 mb-2 shrink-0" role="status" aria-live="polite">
              <p className="flex items-center gap-2 text-[11.5px] text-kxpurple min-w-0">
                <Loader2 size={12} className="animate-spin shrink-0" />
                <span className="truncate">{importStatus?.label || 'Importing…'}</span>
                {importStatus?.total > 0 && <span className="shrink-0 text-kxmist">{importStatus.done}/{importStatus.total}</span>}
              </p>
              {importStatus?.total > 0 && (
                <div className="mt-1.5 h-1 rounded-full bg-kxfg/10 overflow-hidden">
                  <div className="h-full bg-kxpurple transition-all duration-200" style={{ width: `${Math.round((importStatus.done / importStatus.total) * 100)}%` }} />
                </div>
              )}
            </div>
          )}
          {files.length === 0 && !isLoadingFiles && !isImporting && (
            <p className="text-[12.5px] text-kxmist px-1">
              No files yet — create one, import from GitHub/a local folder, or ask Kai to scaffold something.
            </p>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <TreeNode
              node={tree}
              depth={0}
              selectedPath={selectedPath}
              onSelect={openFile}
              onDelete={removePath}
              onMove={(path, isFolder) => setMoveTarget({ path, isFolder })}
              collapsed={collapsedFolders}
              onToggleFolder={toggleFolder}
            />
          </div>
        </Card>

        {/* Editor / Preview / Terminal / Settings — full panel on mobile, main pane on desktop */}
        <Card className={`kx-ws-editor ${mobileView === 'workspace' ? 'flex' : 'hidden'} md:flex rounded-[20px] p-3 md:p-4 flex-col min-h-0 min-w-0 shadow-lg shadow-black/10 ${isFullscreen ? 'flex-1 md:h-full' : 'h-full'}`}>
          <div className="flex items-center justify-between mb-3 border-b border-kxfg/10 pb-2 gap-2 shrink-0">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setTab('editor')}
                className={`flex items-center gap-1.5 text-[12.5px] px-2.5 py-1.5 rounded-md transition-colors duration-150 shrink-0 whitespace-nowrap ${tab === 'editor' ? 'bg-kxfg/8 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
              >
                <Code2 size={13} /> Editor
              </button>
              <button
                onClick={openProjectPreview} disabled={previewLoading}
                className={`flex items-center gap-1.5 text-[12.5px] px-2.5 py-1.5 rounded-md transition-colors duration-150 shrink-0 whitespace-nowrap ${tab === 'preview' ? 'bg-kxfg/8 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
              >
                <Eye size={13} /> {previewLoading ? 'Starting…' : 'Preview'}
              </button>
              <button
                onClick={() => setTab('terminal')} aria-label="Terminal"
                className={`flex items-center gap-1.5 text-[12.5px] px-2.5 py-1.5 rounded-md transition-colors duration-150 shrink-0 whitespace-nowrap ${tab === 'terminal' ? 'bg-kxfg/8 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
              >
                <TerminalSquare size={13} /> <span className="hidden sm:inline">Terminal</span>
              </button>
              <button
                onClick={() => setTab('settings')} aria-label="Site settings"
                className={`flex items-center gap-1.5 text-[12.5px] px-2.5 py-1.5 rounded-md transition-colors duration-150 shrink-0 whitespace-nowrap ${tab === 'settings' ? 'bg-kxfg/8 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
              >
                <SlidersHorizontal size={13} /> <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
            <button
              onClick={() => setIsFullscreen((f) => !f)}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              className="text-kxmist hover:text-kxfg shrink-0"
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </div>

          {tab === 'preview' && (
            <iframe
              key={previewKey}
              src={previewSrc}
              title="Project preview"
              className="flex-1 w-full rounded-lg border border-kxfg/10 bg-kxfg"
            />
          )}

          {tab === 'terminal' && <TerminalTab projectId={projectId} publishedUrl={publishedUrl} />}

          {tab === 'settings' && <SiteSettingsTab projectId={projectId} publishedAt={publishedAt} autoDeploy={autoDeploy} onAutoDeployToggle={toggleAutoDeploy} deployState={deployState} autoDeployBusy={autoDeployBusy} />}

          {tab === 'editor' && (selectedPath ? (
            <>
              <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
                <div className="min-w-0">
                  <span className="block text-[12.5px] md:text-[13px] font-mono text-kxmist truncate">{selectedPath}</span>
                  {aiTyping && <span role="status" className="block text-[11px] text-kxpurple animate-pulse">Kai is writing…</span>}
                  {selectedIsAssetPreview && <span className="text-[11px] text-kxmist">{mimeForPath(selectedPath)} · {formatFileSize(selectedSize)}</span>}
                </div>
                {!selectedIsAssetPreview && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={toggleFollowAi}
                      aria-pressed={followAi}
                      title="When on, the editor opens each file Kai writes and shows the code as it is typed"
                      className={`min-h-9 px-2.5 rounded-lg border text-[12px] ${followAi ? 'border-kxpurple/40 text-kxpurple bg-kxpurple/10' : 'border-kxfg/10 text-kxmist'}`}
                    >
                      Follow AI: {followAi ? 'on' : 'off'}
                    </button>
                    <Button onClick={undoFile} disabled={isUndoing} variant="ghost" className="flex items-center gap-1.5">
                      <Undo2 size={14} /> <span className="hidden sm:inline">{isUndoing ? 'Undoing…' : 'Undo'}</span>
                    </Button>
                    <Button onClick={save} disabled={!dirty || isSaving} className="flex items-center gap-1.5">
                      <Save size={14} /> <span className="hidden sm:inline">{isSaving ? 'Saving…' : 'Save'}</span>
                    </Button>
                  </div>
                )}
              </div>
              {draftRestored && dirty && (
                <p className="text-[12.5px] text-amber-300 mb-2">Restored your unsaved edits from this device. Press Save to keep them.</p>
              )}
              {selectedIsImage ? (
                <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-kxfg/10 bg-black/10 p-4 flex flex-col items-center justify-center gap-3">
                  <img src={selectedImageSrc} alt={selectedPath.split('/').pop()} className="max-w-full max-h-full object-contain" />
                  <div className="text-[12px] text-kxmist">{selectedPath.split('/').pop()} · {mimeForPath(selectedPath)} · {formatFileSize(selectedSize)}</div>
                  {selectedIsBinary && <Button onClick={downloadSelectedBinary} variant="ghost">Download image</Button>}
                </div>
              ) : selectedIsBinary ? (
                <div className="flex-1 min-h-0 rounded-lg border border-kxfg/10 p-5 flex flex-col items-center justify-center gap-3 text-center">
                  <FileImage size={30} className="text-kxpurple" />
                  <p className="text-sm text-kxfg">Binary file, {formatFileSize(selectedSize)}</p>
                  <p className="text-xs text-kxmist">{selectedPath.split('/').pop()} · {mimeForPath(selectedPath)}</p>
                  <div className="flex gap-2">
                    <Button onClick={downloadSelectedBinary} className="flex items-center gap-1.5"><Download size={14} /> Download</Button>
                    <Button onClick={() => removePath(selectedPath)} variant="ghost" className="flex items-center gap-1.5"><Trash2 size={14} /> Delete</Button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-hidden rounded-lg border border-kxfg/10 kx-dark">
                  <CodeMirror value={content} height="100%" theme={vscodeDark} readOnly={aiTyping} onCreateEditor={(view) => { editorViewRef.current = view; }} extensions={languageForPath(selectedPath) ? [languageForPath(selectedPath)] : []} onChange={(value) => { if (aiTypingRef.current) return; setContent(value); setDirty(true); }} basicSetup={{ foldGutter: true, highlightActiveLine: true }} style={{ height: '100%', fontSize: '13px' }} />
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
              <p className="text-[14px] text-kxfg">Pick a file to edit, or ask Kai to build something.</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={() => setMobileView('files')} className="md:hidden flex items-center gap-1.5 min-h-11 px-4 rounded-xl border border-kxfg/15 text-[13px] text-kxmist hover:text-kxfg"><FolderTree size={14} /> Open files</button>
                <button type="button" onClick={askAi} className="flex items-center gap-1.5 min-h-11 px-4 rounded-xl bg-kx-gradient text-[13px] font-medium text-kxon"><Sparkles size={14} /> Ask Kai</button>
              </div>
            </div>
          ))}
        </Card>
      </div>

      {/* Phone: thumb-reach navigation between the four things you do here */}
      <nav aria-label="Workspace" className="kx-ws-nav md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-kxfg/10 bg-kxsurface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        {[
          { id: 'files', label: 'Files', icon: FolderTree, active: mobileView === 'files', run: () => { setTab('editor'); setMobileView('files'); } },
          { id: 'code', label: 'Code', icon: Code2, active: mobileView === 'workspace' && tab !== 'preview', run: () => { setTab('editor'); setMobileView('workspace'); } },
          { id: 'preview', label: 'Preview', icon: Eye, active: mobileView === 'workspace' && tab === 'preview', run: () => { setMobileView('workspace'); openProjectPreview(); } },
          { id: 'ai', label: 'Ask AI', icon: Sparkles, active: false, run: askAi },
        ].map(({ id, label, icon: Icon, active, run }) => (
          <button key={id} type="button" onClick={run} aria-current={active ? 'page' : undefined} className={`flex flex-col items-center justify-center gap-0.5 min-h-14 text-[11.5px] ${active ? 'text-kxfg' : 'text-kxmist'}`}>
            <Icon size={18} className={active ? 'text-kxblue' : id === 'ai' ? 'text-kxpurple' : ''} />
            {label}
          </button>
        ))}
      </nav>
    </DashboardShell>
  );
}