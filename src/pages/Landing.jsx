import { Link } from 'react-router-dom';
import Logo from '../components/Logo';
import { Button } from '../components/ui';
import { ShieldCheck, KeyRound, Sparkles, Cloud, Cpu, GitBranch, Bot, Code2, MoreHorizontal, ArrowRight } from 'lucide-react';
import useSeo from '../lib/useSeo';
import ThemeSwitch from '../components/ThemeSwitch';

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
    <div className="min-h-screen bg-kxbg text-kxfg">
      <div className="kx-aura">
        <header className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-6">
          <Logo />
          <div className="flex items-center gap-3">
            <ThemeSwitch />
            <Link to="/docs" className="min-h-11 inline-flex items-center px-2 text-[14px] text-kxmist hover:text-kxfg">Docs</Link>
            <Link to="/login"><Button variant="ghost">Sign in</Button></Link>
            <Link to="/signup"><Button variant="glow">Create account</Button></Link>
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-14 sm:pt-24 pb-20 text-center">
          <h1 className="font-display text-5xl sm:text-7xl font-bold tracking-tight leading-[1.05]">
            <span className="inline-block">Describe it.</span> <span className="inline-block">Build it.</span> <span className="inline-block">Ship it.</span>
          </h1>
          <p className="text-kxmist text-lg sm:text-xl mt-6 max-w-xl mx-auto leading-relaxed">
            One KingxTech account gets you into <span className="whitespace-nowrap">K-XpertAI</span>, an AI that builds your web app inside a real project. Publish it to a live address, connect your own domain and keep the code on GitHub.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <Link to="/signup"><Button variant="glow">Start building free <ArrowRight size={16} className="ml-2 inline" /></Button></Link>
            <Link to="/login"><Button variant="ghost">Sign in</Button></Link>
          </div>
          <p className="text-[14px] text-kxmist mt-5"><b className="font-semibold text-kxfg">Free during the public beta.</b> Made in Kaduna, Nigeria.</p>
        </main>
      </div>

      <section aria-label="KingxTech products" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="kx-marquee" aria-label="Our products">
          <ul className="kx-marquee-track">
            {[...PRODUCTS, ...PRODUCTS].map(({ icon: Icon, name, sub, tag }, i) => (
              <li key={name + i} aria-hidden={i >= PRODUCTS.length ? 'true' : undefined} className="rounded-2xl border border-kxfg/10 bg-kxsurface flex items-center gap-3 pl-3 pr-4 py-3 w-[290px] shrink-0">
                <span className="w-10 h-10 rounded-xl bg-kxpurple/12 text-kxpurple grid place-items-center shrink-0"><Icon size={20} /></span>
                <span className="min-w-0 flex-1"><b className="block text-[15px] font-semibold truncate">{name}</b><small className="block text-[13px] text-kxmist truncate">{sub}</small></span>
                <em className="not-italic text-[12px] text-kxmist border border-kxfg/12 rounded-full px-2.5 py-0.5">{tag}</em>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 mt-10 text-left">
          {[
            { icon: ShieldCheck, title: 'One sign-in', desc: 'Sign in once and move between K-XpertAI, SynthCode and KX Cloud without signing in again.' },
            { icon: KeyRound, title: 'Modern security', desc: 'OAuth2, OpenID Connect and two-factor authentication protect every account.' },
            { icon: ShieldCheck, title: 'Your way in', desc: 'Sign in with Google, GitHub or email. Add two-factor authentication whenever you want.' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="rounded-2xl border border-kxfg/10 bg-kxsurface p-6">
              <Icon size={22} className="text-kxblue mb-3" />
              <h3 className="font-display text-[17px] font-semibold mb-1.5">{title}</h3>
              <p className="text-[14.5px] text-kxmist leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="text-center pb-10 text-[13px] text-kxmistdim">
        auth.kingxtech.name.ng, part of the KingxTech ecosystem
      </footer>
    </div>
  );
}
