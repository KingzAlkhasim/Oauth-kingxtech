import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Copy, Check, Lock, FileCode2 } from 'lucide-react';
import DashboardShell from '../components/DashboardShell';
import { Card, Skeleton } from '../components/ui';
import useSeo from '../lib/useSeo';
import useRequireAuth from '../lib/useRequireAuth';
import { supabase } from '../lib/supabase';
import { publishedSiteUrl } from '../lib/apiBase';
import { copyText } from '../lib/copyText';
import { productLabel } from '../lib/projects';

/** Read-only view of a project its owner chose to share. The database only returns what the owner allowed. */
export default function ExploreProject() {
  useSeo({ title: 'Explore project, KingxTech', noindex: true });
  useRequireAuth();
  const { id } = useParams();
  const [head, setHead] = useState(undefined); // undefined loading, null missing
  const [files, setFiles] = useState([]);
  const [path, setPath] = useState('');
  const [code, setCode] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data: h } = await supabase.rpc('explore_project_header', { p_project_id: id });
      const row = Array.isArray(h) ? h[0] : null;
      if (!live) return;
      setHead(row || null);
      if (row?.code_public) {
        const { data: f } = await supabase.rpc('explore_project_files', { p_project_id: id });
        if (!live) return;
        const list = f || [];
        setFiles(list);
        const first = list.find((x) => /(^|\/)(index\.html|readme\.md|package\.json)$/i.test(x.path)) || list[0];
        if (first) setPath(first.path);
      }
    })();
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    setCode(null);
    supabase.rpc('explore_project_file', { p_project_id: id, p_path: path }).then(({ data }) => { if (live) setCode(data ?? ''); });
    return () => { live = false; };
  }, [id, path]);

  const lines = useMemo(() => (code ?? '').split('\n'), [code]);
  const copy = async () => { if (await copyText(code ?? '')) { setCopied(true); setTimeout(() => setCopied(false), 1500); } };

  return (
    <DashboardShell>
      <Link to="/welcome" className="inline-flex items-center gap-1.5 text-[13px] text-kxmist hover:text-kxfg min-h-11"><ArrowLeft size={14} /> Dashboard</Link>

      {head === undefined && <Skeleton className="h-24 mt-3" />}
      {head === null && (
        <Card className="p-6 mt-3"><p className="text-[14px] text-kxmist">This project isn't shared, or it was made private again.</p></Card>
      )}

      {head && (
        <>
          <div className="flex items-start justify-between gap-4 mt-2">
            <div className="min-w-0">
              <p className="font-mono text-[11px] text-kxmist">{productLabel(head.product)}</p>
              <h1 className="font-display text-2xl font-semibold truncate">{head.name}</h1>
              {head.description && <p className="text-[13.5px] text-kxmist mt-1 leading-relaxed">{head.description}</p>}
            </div>
            {head.slug && (
              <a href={publishedSiteUrl(head.slug)} target="_blank" rel="noreferrer" className="shrink-0 min-h-11 px-4 inline-flex items-center gap-1.5 rounded-xl bg-kxfg text-kxbg text-[13px] font-medium">
                Visit site <ArrowUpRight size={14} />
              </a>
            )}
          </div>

          {!head.code_public ? (
            <Card className="p-6 mt-6 flex items-start gap-3">
              <Lock size={18} className="text-kxmist mt-0.5 shrink-0" />
              <p className="text-[13.5px] text-kxmist leading-relaxed">The owner shares this project's live site but not its code.</p>
            </Card>
          ) : (
            <div className="mt-6 grid md:grid-cols-[240px_minmax(0,1fr)] gap-4">
              <Card className="p-2 max-h-[220px] md:max-h-[70vh] overflow-y-auto">
                {files.length === 0 && <p className="text-[13px] text-kxmist p-3">No readable files.</p>}
                {files.map((f) => (
                  <button key={f.path} type="button" onClick={() => setPath(f.path)}
                    className={`w-full text-left flex items-center gap-2 px-2.5 min-h-9 rounded-lg text-[12.5px] ${f.path === path ? 'bg-kxfg/10 text-kxfg' : 'text-kxmist hover:text-kxfg hover:bg-kxfg/[0.04]'}`}>
                    <FileCode2 size={13} className="shrink-0" /><span className="truncate" title={f.path}>{f.path}</span>
                  </button>
                ))}
              </Card>
              <Card className="p-0 overflow-hidden min-w-0">
                <div className="flex items-center justify-between gap-3 px-4 min-h-11 border-b border-kxfg/10">
                  <span className="font-mono text-[12px] text-kxmist truncate">{path || 'Select a file'}</span>
                  <button type="button" onClick={copy} disabled={code === null || !path} className="shrink-0 inline-flex items-center gap-1.5 text-[12px] text-kxmist hover:text-kxfg disabled:opacity-40 min-h-11">
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="overflow-auto max-h-[60vh]">
                  {code === null && path ? <Skeleton className="h-40 m-4" /> : (
                    <pre className="font-mono text-[12px] leading-[1.6] p-4 min-w-max">
                      {lines.map((l, i) => (
                        <div key={i} className="flex gap-4"><span className="w-8 shrink-0 text-right text-kxfg/25 select-none">{i + 1}</span><span className="whitespace-pre">{l || ' '}</span></div>
                      ))}
                    </pre>
                  )}
                </div>
                <p className="px-4 py-2 text-[11px] text-kxmist border-t border-kxfg/10">Read-only. The owner's environment variables and secrets are never shown, and values that look like keys are hidden.</p>
              </Card>
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}
