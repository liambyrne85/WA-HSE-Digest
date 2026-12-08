import { clsx } from 'clsx';
import { Menu, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { SP_LINKS, spTarget } from '../../lib/sharepoint';
import { BrandLockup } from '../layout/BrandMark';

const MENU = [
  { to: '/development-tool', label: 'My development' },
  { to: '/development-tool/browse', label: 'Browse courses' },
];

/** Header and menu for My Development as it sits inside the SharePoint Leadership page. */
export function DevelopmentShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { signOut } = useAuth();
  useEffect(() => { setOpen(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);
  const item = 'flex min-h-[52px] w-full items-center border-b border-line-dark text-left text-base font-semibold text-steel-300';

  return (
    <div className="min-h-screen bg-concrete text-graphite">
      <header className="sticky top-0 z-30 bg-graphite text-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-2 px-4 sm:gap-3">
          <Link to="/development-tool" aria-label="My development" className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BrandLockup dark size="sm" />
            <span aria-hidden="true" className="h-7 w-px bg-steel-500" />
            <span className="truncate font-display text-base leading-none tracking-[0.04em] sm:text-xl">DEVELOPMENT</span>
          </Link>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}
            className="ml-auto flex h-12 w-12 shrink-0 items-center justify-center border-2 border-white/30 hover:border-white">
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
        {open && (
          <nav className="border-t border-line-dark bg-graphite" aria-label="Development menu">
            <ul className="mx-auto max-w-3xl px-4 py-2">
              {MENU.map((m) => (
                <li key={m.to}>
                  <Link to={m.to} className={clsx('flex min-h-[52px] items-center border-b border-line-dark text-base font-bold uppercase tracking-wide',
                    loc.pathname === m.to ? 'text-hivis-500' : 'text-white')}>{m.label}</Link>
                </li>
              ))}
              <li><a href={SP_LINKS.leadership} target={spTarget()} rel="noopener noreferrer" className={item}>Leadership home</a></li>
              <li><Link to="/development" className={item}>Open the full app</Link></li>
              <li><button type="button" onClick={() => void signOut()} className={clsx(item, 'border-b-0')}>Sign out</button></li>
            </ul>
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-10 pt-5">{children}</main>
    </div>
  );
}
