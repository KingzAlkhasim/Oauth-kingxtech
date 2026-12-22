import { Check, FolderPlus } from 'lucide-react';

// K-XpertAI never creates a project by itself: it asks here, and the person decides.
export default function ProjectProposalCard({ proposal, state, error, busy, onAllow, onDeny }) {
  const waiting = state === 'pending' || state === 'creating';
  return (
    <div className="mt-3 rounded-xl border border-kxpurple/40 bg-kxpurple/[0.06] p-3">
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-kxfg">
        <FolderPlus size={14} className="shrink-0 text-kxpurple" />
        K-XpertAI wants to create a project
      </p>
      <p className="mt-1.5 text-[14px] font-semibold text-kxfg break-words">{proposal.name}</p>
      {proposal.description && <p className="mt-0.5 text-[12px] text-kxmist">{proposal.description}</p>}
      {error && <p className="mt-2 text-[12px] text-red-400" role="alert">{error}</p>}
      {waiting && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={onAllow} disabled={busy || state === 'creating'} className="flex-1 min-h-11 rounded-lg bg-kx-gradient text-kxon text-[13px] font-medium disabled:opacity-50">
            {state === 'creating' ? 'Creating…' : 'Allow'}
          </button>
          <button type="button" onClick={onDeny} disabled={state === 'creating'} className="flex-1 min-h-11 rounded-lg border border-kxfg/15 text-[13px] text-kxfg hover:bg-kxfg/10 disabled:opacity-50">
            Deny
          </button>
        </div>
      )}
      {state === 'allowed' && <p className="mt-2 text-[12px] text-green-400 flex items-center gap-1"><Check size={12} /> Project created</p>}
      {state === 'denied' && <p className="mt-2 text-[12px] text-kxmist">Denied. No project was created.</p>}
    </div>
  );
}
