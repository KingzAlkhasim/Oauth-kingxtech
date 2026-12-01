import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';

/**
 * Dashboard shortcut to K-XpertAI. Type a question and it opens the K-XpertAI tab in the
 * Console and sends it there. The orbs drift on their own and the rings ripple faster while
 * you are typing.
 */
export default function XpertOrbCard({ className = '' }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const talking = focused || text.trim().length > 0;

  const go = (e) => {
    e.preventDefault();
    const q = text.trim();
    try { if (q) sessionStorage.setItem('kxpert_pending_prompt', q.slice(0, 4000)); } catch { /* storage blocked: the chat still opens */ }
    navigate('/console?tab=kxpert');
  };

  return (
    <form onSubmit={go} data-talking={talking ? 'true' : 'false'} className={`xo-card relative overflow-hidden rounded-3xl border border-white/10 p-4 ${className}`}>
      <span className="xo-orb xo-orb-a" aria-hidden="true" />
      <span className="xo-orb xo-orb-b" aria-hidden="true" />
      <span className="xo-orb xo-orb-c" aria-hidden="true" />
      <label htmlFor="xo-input" className="relative text-[13px] text-white/80 block mb-2.5">Ask K-XpertAI</label>
      <div className="relative flex items-center gap-2 rounded-2xl border border-white/10 bg-black/35 backdrop-blur-sm pl-4 pr-1.5 py-1.5">
        <input
          id="xo-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={4000}
          autoComplete="off"
          placeholder="What do you want to build?"
          className="flex-1 min-w-0 bg-transparent text-[14.5px] outline-none placeholder:text-kxmist py-2"
        />
        <span className="relative w-11 h-11 shrink-0 grid place-items-center">
          <span className="xo-ring" aria-hidden="true" />
          <span className="xo-ring xo-ring-2" aria-hidden="true" />
          <button type="submit" aria-label="Open K-XpertAI and send" className="relative w-10 h-10 rounded-xl bg-kx-gradient grid place-items-center hover:scale-105 transition-transform">
            <ArrowUp size={18} />
          </button>
        </span>
      </div>
    </form>
  );
}
