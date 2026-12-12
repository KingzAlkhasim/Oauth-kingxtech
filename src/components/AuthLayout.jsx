import { Link } from 'react-router-dom';
import Logo from './Logo';
import ThemeSwitch from './ThemeSwitch';

export default function AuthLayout({ children, side }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-kxbg text-kxfg">
      <div className="kx-aura flex flex-col justify-between px-6 py-8 sm:px-10 lg:px-14 lg:py-12">
        <div className="flex items-center justify-between gap-3">
          <Link to="/"><Logo /></Link>
          <ThemeSwitch />
        </div>

        <div className="w-full max-w-sm mx-auto py-10">
          {children}
        </div>

        <p className="text-[13px] text-kxmistdim">© {new Date().getFullYear()} KingxTech</p>
      </div>

      <div className="kx-band hidden lg:flex border-l border-kxfg/10 items-center justify-center p-14">
        <div className="max-w-md">
          {side}
        </div>
      </div>
    </div>
  );
}

export function SidePanelDefault() {
  return (
    <div>
      <h2 className="font-display text-4xl font-semibold leading-tight tracking-tight mb-4">
        One account for everything we build.
      </h2>
      <p className="text-kxmist text-[16px] leading-relaxed mb-8">
        Sign in once to use K-XpertAI, KX Cloud and SynthCode IDE. No separate accounts, no repeated sign-ins.
      </p>
      <div className="flex flex-col gap-3">
        {['K-XpertAI', 'KX Cloud', 'SynthCode IDE'].map((p) => (
          <div key={p} className="flex items-center gap-3 rounded-2xl border border-kxfg/10 bg-kxsurface/70 px-4 py-3.5">
            <span className="w-2 h-2 rounded-full bg-kx-gradient" />
            <span className="text-[15px] font-medium">{p}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
