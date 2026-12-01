import { useEffect, useState } from 'react';
import { Card } from './ui';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';

/** Owner-only switch that lists a published project on other people's dashboards. */
export default function ExploreSettingsCard({ projectId, published }) {
  const [isPublic, setIsPublic] = useState(null);
  const [codePublic, setCodePublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    supabase.from('projects').select('is_public, code_public').eq('id', projectId).maybeSingle()
      .then(({ data }) => { if (live) { setIsPublic(!!data?.is_public); setCodePublic(!!data?.code_public); } });
    return () => { live = false; };
  }, [projectId]);

  const save = async (patch, apply) => {
    setBusy(true); setError('');
    const { error: err } = await supabase.from('projects').update(patch).eq('id', projectId);
    if (err) setError(friendlyError(err)); else apply();
    setBusy(false);
  };
  // Turning the listing off also turns code sharing off, so nothing stays readable by accident.
  const toggle = () => save(isPublic ? { is_public: false, code_public: false } : { is_public: true }, () => { setIsPublic(!isPublic); if (isPublic) setCodePublic(false); });
  const toggleCode = () => save({ code_public: !codePublic }, () => setCodePublic(!codePublic));

  return (
    <Card className="p-4 rounded-xl">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold">Show in Explore</h3>
          <p className="text-[11.5px] text-kxmist mt-0.5 leading-relaxed">
            {published
              ? 'List this project on the dashboard of other KingxTech users. They see the name, description and a link to your live site. Nothing else, and you can turn it off any time.'
              : 'Publish your project first. Then you can choose to show it to other KingxTech users.'}
          </p>
          {isPublic && (
            <label className="flex items-start gap-3 mt-3 cursor-pointer">
              <input type="checkbox" checked={codePublic} onChange={toggleCode} disabled={busy} className="mt-1 w-4 h-4 accent-[#7f74ff]" />
              <span className="text-[12px] text-kxmist leading-relaxed"><span className="text-white">Also let people read my code.</span> They can view and copy your source files to learn from them. They cannot change anything. Environment variables and secrets are never shown, and files like .env are skipped.</span>
            </label>
          )}
          {error && <p className="text-[12px] text-red-400 mt-2 break-words">{error}</p>}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!isPublic}
          aria-label="Show this project in Explore"
          onClick={toggle}
          disabled={!published || isPublic === null || busy}
          className={`shrink-0 mt-1 w-12 h-7 rounded-full p-0.5 transition-colors disabled:opacity-40 ${isPublic ? 'bg-kxblue' : 'bg-white/15'}`}
        >
          <span className={`block w-6 h-6 rounded-full bg-white transition-transform ${isPublic ? 'translate-x-5' : ''}`} />
        </button>
      </div>
    </Card>
  );
}
