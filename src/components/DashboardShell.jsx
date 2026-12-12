import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import CommandPalette from './CommandPalette';
import { supabase } from '../lib/supabase';
import useCurrentUser, { initials } from '../lib/useCurrentUser';
import { LayoutDashboard, FolderKanban, Settings, LifeBuoy, LogOut, Menu, X, Search, TerminalSquare, Wallet, Globe, ShieldCheck, Gauge, Sparkles } from 'lucide-react';
import { useKXpertShell } from './KXpertHost';
import useIsAdmin from '../lib/admin';
import ThemeSwitch from './ThemeSwitch';

const NAV = [
  { to: '/welcome', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/kxpert', label: 'K-XpertAI', icon: Sparkles },
  { to: '/domains', label: 'Domains', icon: Globe },
  { to: '/console', label: 'Console', icon: TerminalSquare },
  { to: '/usage', label: 'Usage', icon: Gauge },
  { to: '/billing', label: 'Billing', icon: Wallet },
  { to: '/account/profile', label: 'Account', icon: Settings },
  { to: '/help', label: 'Help', icon: LifeBuoy },
];

export default function DashboardShell({ children, fullWidth = false, bare = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useCurrentUser();
  const isAdmin = useIsAdmin();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const here = NAV.find((n) => location.pathname === n.to || (n.to === '/account/profile' && location.pathname.startsWith('/account/')))
    || (location.pathname.startsWith('/projects') ? NAV[1] : null)
    || (location.pathname.startsWith('/admin') ? { label: 'Admin' } : null);
  useKXpertShell();

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex flex-col h-full min-h-0">
      <Link to="/welcome" className="px-5 pt-5 pb-4">
        <Logo size={28} />
      </Link>

      <button
        onClick={() => { setMobileOpen(false); window.dispatchEvent(new Event('kx:open-command-palette')); }}
        className="mx-3 mb-3 flex items-center gap-2.5 rounded-xl border border-kxfg/10 bg-kxfg/[0.02] px-3 py-2.5 text-[13px] text-kxmist hover:border-kxfg/20 hover:text-kxfg transition-colors"
      >
        <Search size={14} /> Quick jump
        <kbd className="ml-auto text-[10px] font-mono border border-kxfg/10 rounded px-1.5 py-0.5">⌘K</kbd>
      </button>

      <nav className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 px-3">
        {[...NAV, ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }] : [])].map(({ to, label, icon: Icon }) => {
          const active = location.pathname === to || (to === '/account/profile' && location.pathname.startsWith('/account/'));
          return (
            <Link
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] transition-colors ${
                active ? 'bg-kxfg/10 text-kxfg' : 'text-kxmist hover:text-kxfg hover:bg-kxfg/[0.03]'
              }`}
            >
              <Icon size={16} className={active ? 'text-kxblue' : ''} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 pb-4 pt-3 border-t border-kxfg/10 mt-3 shrink-0">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="w-8 h-8 rounded-full bg-kx-gradient flex items-center justify-center text-[11px] font-semibold shrink-0">
            {initials(user)}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium truncate">{user?.user_metadata?.full_name || 'Your account'}</p>
            <p className="text-[11.5px] text-kxmistdim truncate">{user?.email}</p>
          </div>
        </div>
        <ThemeSwitch className="mt-2 mb-1 self-start" />
        <button
          onClick={signOut}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] text-kxmist hover:text-kxfg hover:bg-kxfg/[0.03] transition-colors mt-1"
        >
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-kxbg text-kxfg lg:flex">
      <CommandPalette />

      {/* Mobile top bar: no permanent rule, the divider only appears once the page scrolls under it */}
      <div className={`lg:hidden flex items-center gap-3 px-4 h-14 sticky top-0 z-20 backdrop-blur-xl transition-[background-color,box-shadow] duration-200 ${scrolled ? 'bg-kxbg/85 shadow-[0_1px_0_rgba(255,255,255,0.08)]' : 'bg-transparent shadow-[0_1px_0_transparent]'}`}>
        <Link to="/welcome" aria-label="KingxTech home" className="shrink-0"><Logo size={26} withWordmark={false} /></Link>
        <span className="font-display text-[15px] font-medium truncate flex-1">{here?.label || ''}</span>
        <button
          onClick={() => window.dispatchEvent(new Event('kx:open-command-palette'))}
          aria-label="Quick jump"
          className="w-10 h-10 flex items-center justify-center rounded-full text-kxmist hover:text-kxfg hover:bg-kxfg/[0.06]"
        >
          <Search size={17} />
        </button>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="w-10 h-10 rounded-xl border border-kxfg/10 flex items-center justify-center text-kxfg hover:bg-kxfg/[0.06] shrink-0"
        >
          <Menu size={18} />
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-30 flex">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-kxsurface border-r border-kxfg/10 h-[100dvh]">
            <button onClick={() => setMobileOpen(false)} className="absolute top-4 right-4 text-kxmist hover:text-kxfg">
              <X size={18} />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Desktop sidebar — floating rounded panel */}
      <aside className="hidden lg:block w-64 shrink-0 p-4">
        <div className="h-[calc(100vh-2rem)] rounded-[20px] border border-kxfg/10 bg-kxfg/[0.015] sticky top-4">
          {SidebarContent}
        </div>
      </aside>

      <main className={`kx-page-main flex-1 min-w-0 ${bare ? 'max-w-none' : `px-4 sm:px-6 py-6 sm:py-10 lg:px-12 lg:py-12 ${fullWidth ? 'max-w-none' : 'max-w-4xl'}`}`}>{children}</main>
    </div>
  );
}