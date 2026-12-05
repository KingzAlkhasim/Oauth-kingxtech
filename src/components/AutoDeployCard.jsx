import { Card } from './ui';

const timeText = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

/** Owner switch: saved changes go live by themselves (live site re-published, project server restarted). */
export default function AutoDeployCard({ enabled, onToggle, state, busy }) {
  const phase = state?.phase || 'idle';
  const status = !enabled ? null
    : phase === 'waiting' ? (state.message || 'Change noticed. Deploying in a few seconds…')
    : phase === 'deploying' ? 'Deploying your changes…'
    : phase === 'done' ? `${state.message}${state.at ? ` (${timeText(state.at)})` : ''}`
    : phase === 'error' ? `Could not deploy: ${state.message}`
    : 'Waiting for your next change.';
  return (
    <Card className="p-4 rounded-xl">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold">Auto deploy</h3>
          <p className="text-[11.5px] text-kxmist mt-0.5 leading-relaxed">
            When you save a change, edit with K-XpertAI, or upload a file, KingxTech re-publishes your live site and restarts your project server with the new code. It waits a few seconds after your last change.
          </p>
          {status && (
            <p role="status" className={`text-[12px] mt-2 ${phase === 'error' ? 'text-red-300' : 'text-kxmist'}`}>{status}</p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={!!enabled}
          aria-label="Auto deploy"
          disabled={busy}
          onClick={onToggle}
          className={`relative shrink-0 w-12 h-7 rounded-full border transition-colors disabled:opacity-50 ${enabled ? 'bg-kxblue border-kxblue' : 'bg-white/10 border-white/10'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>
    </Card>
  );
}
