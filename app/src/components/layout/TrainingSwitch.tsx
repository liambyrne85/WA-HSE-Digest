import { clsx } from 'clsx';
import { GraduationCap, TrendingUp } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

/** My Training: tickets and licences, and development courses, side by side.
 *  Shows only when the person can open both. */
export function TrainingSwitch() {
  const { can, moduleLabel } = useAuth();
  if (!can('training') || !can('development')) return null;
  const cls = ({ isActive }: { isActive: boolean }) => clsx(
    'flex min-h-[48px] flex-1 items-center justify-center gap-2 border-2 px-3 text-sm font-bold sm:flex-none sm:justify-start',
    isActive ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white text-steel-700 hover:border-steel-900',
  );
  return (
    <nav aria-label="My Training" className="mb-4 flex gap-2">
      <NavLink to="/training" className={cls}><GraduationCap className="h-5 w-5 shrink-0" />Tickets &amp; licences</NavLink>
      <NavLink to="/development" className={cls}><TrendingUp className="h-5 w-5 shrink-0" />{moduleLabel('development') === 'Development' ? 'Courses' : moduleLabel('development')}</NavLink>
    </nav>
  );
}
