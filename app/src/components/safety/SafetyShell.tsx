import { clsx } from 'clsx';
import { CloudOff, Menu, RefreshCw, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useOutbox } from '../../lib/offline/outbox';
import { BrandLockup } from '../layout/BrandMark';

/** True when the page sits inside another page (the SharePoint Safety page). */
export const inFrame = () => { try { return window.self !== window.top; } catch { return true; } };

const MENU = [
  { to: '/safety-tool', label: 'Safety home' },
  { to: '/safety-tool/new/take5', label: 'Take 5' },
  { to: '/safety-tool/new/hazard', label: 'Report a hazard' },
  { to: '/safety-tool/new/incident', label: 'Report an incident' },
];

/** Shared header and menu for the linked safety tools: phone first, made to sit inside SharePoint. */
export function SafetyShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const { signOut } = useAuth();
  const { items, online, syncing, flush } = useOutbox();
  const waiting = items.filter((i) => i.kind === 'record').length;
  useEffect(() => { setOpen(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);

  return (
    <div className="min-h-screen bg-concrete text-graphite">
      <header className="sticky top-0 z-30 bg-graphite text-white">
        <div className="mx-auto flex h-16 max-w-xl items-center gap-3 px-4">
          <Link to="/safety-tool" aria-label="Safety home" className="flex items-center gap-3">
            <BrandLockup dark size="sm" />
            <span aria-hidden="true" className="h-7 w-px bg-steel-500" />
            <span className="font-display text-xl leading-none tracking-[0.04em]">SAFETY</span>
          </Link>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}
            className="ml-auto flex h-12 w-12 items-center justify-center border-2 border-white/30 hover:border-white">
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
        {open && (
          <nav className="border-t border-line-dark bg-graphite" aria-label="Safety menu">
            <ul className="mx-auto max-w-xl px-4 py-2">
              {MENU.map((m) => (
                <li key={m.to}>
                  <Link to={m.to} className={clsx('flex min-h-[52px] items-center border-b border-line-dark text-base font-bold uppercase tracking-wide',
                    loc.pathname === m.to ? 'text-hivis-500' : 'text-white')}>{m.label}</Link>
                </li>
              ))}
              <li><Link to="/" className="flex min-h-[52px] items-center border-b border-line-dark text-base font-semibold text-steel-300">Open the full app</Link></li>
              <li><button type="button" onClick={() => void signOut()} className="flex min-h-[52px] w-full items-center text-left text-base font-semibold text-steel-300">Sign out</button></li>
            </ul>
          </nav>
        )}
      </header>
      {(!online || waiting > 0) && (
        <div className={clsx('border-b-2 px-4 py-2.5 text-sm font-semibold', online ? 'border-line bg-white' : 'border-graphite bg-warning')}>
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <CloudOff className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              {!online ? 'No coverage. What you save stays on this phone and sends by itself later.' : `${waiting} saved on this phone, waiting to send.`}
            </span>
            {online && waiting > 0 && (
              <button type="button" onClick={() => void flush()} className="flex min-h-[40px] items-center gap-1 px-2 font-bold uppercase underline-offset-2 hover:underline">
                <RefreshCw className={clsx('h-4 w-4', syncing && 'animate-spin')} /> Send now
              </button>
            )}
          </div>
        </div>
      )}
      <main className="mx-auto max-w-xl px-4 pb-10 pt-5">{children}</main>
    </div>
  );
}
