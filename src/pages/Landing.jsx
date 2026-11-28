import { Link } from 'react-router-dom';
import Logo from '../components/Logo';
import { Button, Badge } from '../components/ui';
import { ShieldCheck, KeyRound, Sparkles, Cloud, Cpu, GitBranch, Bot, Code2, MoreHorizontal, ArrowRight } from 'lucide-react';
import useSeo from '../lib/useSeo';

const PRODUCTS = [
  { icon: Sparkles, name: 'K-XpertAI', sub: 'AI that builds your project', tag: 'Live' },
  { icon: Cloud, name: 'KX Cloud', sub: 'Hosting and custom domains', tag: 'Live' },
  { icon: Cpu, name: 'NeuroCore', sub: 'Private offline AI for Android', tag: 'Android' },
  { icon: GitBranch, name: 'GitHub sync', sub: 'Your code, your repo', tag: 'Live' },
  { icon: Bot, name: 'AltroBots', sub: 'Your AI workforce for Android', tag: 'Android' },
  { icon: Code2, name: 'SynthCode IDE', sub: 'AI-native code editor', tag: 'Early access' },
  { icon: MoreHorizontal, name: 'And more', sub: 'Follow what we ship next', tag: 'Soon' },
];

export default function Landing() {
  useSeo({ title: 'KingxTech — Sign in to the ecosystem', noindex: false });
  return (
    <div className="min-h-screen bg-kxbg text-white relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-[760px] lp-hero pointer-events-none" />
      <svg className="lp-fx h-[760px]" viewBox="0 0 1440 900" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="lpA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b5cf6" /><stop offset=".5" stopColor="#4f6bff" /><stop offset="1" stopColor="#22d3ee" /></linearGradient>
          <path id="lpR" d="M1500,-70 C1260,0 1010,150 1000,360 C990,540 1190,610 1500,520" fill="none" stroke="url(#lpA)" strokeWidth="1.4" />
        </defs>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <use key={i} href="#lpR" transform={`translate(${-9 * i} ${13 * i})`} opacity={0.95 - i * 0.13} />
        ))}
        <rect className="lp-dm" x="110" y="150" width="62" height="62" rx="16" />
        <rect className="lp-dm d2" x="1150" y="440" width="88" height="88" rx="22" />
        <rect className="lp-dm d3" x="1230" y="790" width="52" height="52" rx="14" />
        <rect className="lp-dm d4" x="548" y="96" width="22" height="22" rx="6" />
        <rect className="lp-dm big" x="1235" y="190" width="150" height="150" rx="34" />
        <circle className="lp-dt" cx="392" cy="214" r="2.6" />
        <circle className="lp-dt" cx="1030" cy="120" r="2.2" style={{ animationDelay: '-2.6s' }} />
      </svg>

      <header className="relative z-10 max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-6">
        <Logo />
        <div className="flex items-center gap-3">
          <Link to="/docs" className="min-h-11 inline-flex items-center px-2 text-[13.5px] text-kxmist hover:text-white">Docs</Link>
          <Link to="/login"><Button variant="ghost">Sign in</Button></Link>
          <Link to="/signup"><Button variant="glow">Create account</Button></Link>
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-20">
        <div className="max-w-2xl">
          <h1 className="lp-h1 font-display text-5xl sm:text-7xl font-bold tracking-tight leading-[1.05]">
            <span>Describe it.</span><span>Build it.</span><span>Ship it.</span>
          </h1>
          <p className="text-[#b8b6ee] text-lg mt-6 max-w-xl leading-relaxed">
            One KingxTech account gets you into K-XpertAI, where an AI assistant builds your web app inside a real project. Publish it to a live address, connect your own domain and keep the code on GitHub.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-8">
            <Link to="/signup"><Button variant="glow">Start building free <ArrowRight size={16} className="ml-2 inline" /></Button></Link>
            <Link to="/login"><Button variant="ghost">Sign in</Button></Link>
          </div>
          <p className="text-[13px] text-kxmist mt-5"><b className="font-medium text-white/80">Free during the public beta.</b> <span className="text-[#7f74ff]">Made in Kaduna, Nigeria.</span></p>
        </div>

        <section aria-label="KingxTech products" className="mt-16 sm:mt-24">
          <div className="lp-view">
            <ul className="lp-track">
              {[...PRODUCTS, ...PRODUCTS].map(({ icon: Icon, name, sub, tag }, i) => (
                <li key={name + i} aria-hidden={i >= PRODUCTS.length ? 'true' : undefined} className="glass rounded-2xl flex items-center gap-3 pl-3 pr-4 py-3 w-[290px] shrink-0">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-kxpurple to-kxblue grid place-items-center shrink-0"><Icon size={20} /></span>
                  <span className="min-w-0 flex-1"><b className="block text-[14px] font-medium truncate">{name}</b><small className="block text-[12px] text-kxmist truncate">{sub}</small></span>
                  <em className="not-italic text-[11px] text-kxmist border border-white/10 rounded-full px-2 py-0.5">{tag}</em>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="grid sm:grid-cols-3 gap-4 mt-12 text-left">
          {[
            { icon: ShieldCheck, title: 'SSO across products', desc: 'Authenticate once, move between K-XpertAI, SynthCode, and KX Cloud without logging in again.' },
            { icon: KeyRound, title: 'Modern security', desc: 'OAuth2, OpenID Connect, and two-factor authentication protect every account by default.' },
            { icon: ShieldCheck, title: 'Secure sign-in', desc: 'Sign in with Google or email, with two-factor authentication available for added protection.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="glass rounded-2xl p-6">
              <Icon size={20} className="text-kxblue mb-3" />
              <h3 className="font-display text-[15px] font-medium mb-1.5">{title}</h3>
              <p className="text-[13px] text-kxmist leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="relative z-10 text-center pb-10 text-[12px] font-mono text-white/25">
        auth.kingxtech.name.ng — part of the KingxTech ecosystem
      </footer>
    </div>
  );
}
