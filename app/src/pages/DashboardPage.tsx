import { clsx } from 'clsx';
import {
  ArrowRight, BarChart3, CheckCircle2, CheckSquare, ClipboardList, ChevronDown, GraduationCap, HeartPulse, ListChecks, TrendingUp, Truck, UserPlus, Users, type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ActionRow, PRIORITY, RaiseActionModal, isOverdue } from '../components/actions/ActionsPanel';
import { fullNavFor, navFor, usesSimpleMenu } from '../components/layout/nav';
import { quickActionsFor } from '../components/layout/quickActions';
import { Badge, Button, Card, Combobox, EmptyState, Select, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../lib/api';
import { isOpen as courseOpen } from '../lib/development';
import { addDays, daysUntil, dueLight, formatDate, perthToday } from '../lib/labels';
import { personOptions, projectOptions, type MasterData } from '../lib/masterData';
import { teamOf } from '../lib/org';
import type { Action, ActionPriority, BadgeColor } from '../lib/types';
import { useAsync } from '../lib/useAsync';

function greeting() {
  const h = Number(new Date().toLocaleString('en-AU', { timeZone: 'Australia/Perth', hour: 'numeric', hourCycle: 'h23' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

type DueFilter = '' | 'overdue' | 'week' | 'later';

/** One line in "To do today" or "Needs you". Lower rank = higher on the list. */
interface Item {
  key: string;
  rank: number;
  /** for ties: earliest first */
  date?: string | null;
  icon: LucideIcon;
  title: string;
  sub?: string;
  badge?: { label: string; color: BadgeColor };
  to: string;
  tone?: 'coast' | 'red';
  onOpen?: () => void;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Overdue 3 days", "Due today", "Due 12/12/2026". */
function dueBadge(date: string): Item['badge'] {
  const d = daysUntil(date) ?? 0;
  if (d < 0) return { label: `Overdue ${plural(-d, 'day')}`, color: 'red' };
  if (d === 0) return { label: 'Due today', color: 'amber' };
  return { label: `Due ${formatDate(date)}`, color: d <= 7 ? 'amber' : 'slate' };
}

const byRank = (a: Item, b: Item) => a.rank - b.rank || (a.date ?? '').localeCompare(b.date ?? '');

/** Home: three big buttons, then one list of what's on today. People who manage others get "Needs you" first. */
export default function DashboardPage() {
  const auth = useAuth();
  const { profile, role, isLeader, isAdmin, can, level } = auth;
  const nav = useNavigate();
  const { settings } = useTheme();
  const isManager = level('action') >= 3 || level('people') >= 3;
  const [raising, setRaising] = useState(false);

  const { data, reload } = useAsync(async () => {
    const [projects, tickets, orgs, jobRoles, approvals, actions, people, assets, checkins, courses, dev, notes, profiles, surveyDone] = await Promise.all([
      api.listProjects().catch(() => []),
      api.listTickets().catch(() => []),
      api.listOrganizations().catch(() => []),
      api.listJobRoles().catch(() => []),
      can('approvals') ? api.listMyPendingApprovals().catch(() => []) : Promise.resolve([]),
      api.listActions().catch(() => [] as Action[]),
      api.listDirectory().catch(() => []),
      level('vehicle') >= 3 ? api.listVehicles().catch(() => []) : Promise.resolve([]),
      can('wellbeing', 2) ? api.listMyCheckins().catch(() => []) : Promise.resolve([]),
      can('development') ? api.getDevCatalogue().then((c) => c.courses).catch(() => []) : Promise.resolve([]),
      can('development') ? api.listDevEnrolments().catch(() => []) : Promise.resolve([]),
      api.listNotifications().catch(() => []),
      isAdmin ? api.listProfiles().catch(() => []) : Promise.resolve([]),
      can('wellbeing', 2) ? api.wellbeingSurveyDone().catch(() => true) : Promise.resolve(true),
    ]);
    return { projects, tickets, orgs, jobRoles, approvals, actions, people, assets, checkins, courses, dev, notes, profiles, surveyDone };
  }, []);

  const me = profile?.id;
  const team = useMemo(() => (data ? teamOf(data.people, me) : []), [data, me]);
  const today = perthToday();
  const name = (id: string | null | undefined) => data?.people.find((p) => p.id === id)?.full_name ?? 'Team member';
  const courseTitle = (id: string) => data?.courses.find((c) => c.id === id)?.title ?? 'Course';

  // ---- To do today: mine -------------------------------------------------
  const myOpen = (data?.actions ?? []).filter((a) => a.assignee_id === me && a.status === 'open');
  const todo: Item[] = [];
  // Daily fatigue check: due once a shift; an amber or red result stays on the list as a reminder of what to do.
  const lastCheck = data?.checkins.filter((c) => c.checkin_date === today).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (data && can('wellbeing', 2) && !lastCheck) {
    todo.push({ key: 'checkin', rank: 0, icon: HeartPulse, tone: 'coast', title: 'Daily fatigue check', sub: 'Under a minute. Do it before you drive or operate plant.', to: '/wellbeing' });
  } else if (lastCheck && lastCheck.result !== 'green') {
    todo.push({ key: 'checkin-result', rank: 0, icon: HeartPulse, tone: lastCheck.result === 'red' ? 'red' : 'coast',
      title: lastCheck.result === 'red' ? 'Fatigue check red: talk to your supervisor now' : 'Fatigue check amber: tell your supervisor before safety-critical work',
      sub: lastCheck.result === 'red' ? "Don't start safety-critical work or drive." : 'Check again halfway through your shift.',
      badge: { label: lastCheck.result === 'red' ? 'Red' : 'Amber', color: lastCheck.result === 'red' ? 'red' : 'amber' }, to: '/wellbeing' });
  }
  if (data && can('wellbeing', 2) && !data.surveyDone) {
    todo.push({ key: 'survey', rank: 6, icon: ClipboardList, tone: 'coast', title: "This month's wellbeing survey", sub: 'About 5 minutes. Anonymous: your name is not sent with your answers.', to: '/wellbeing/survey' });
  }
  const soonActions = myOpen.filter((a) => (daysUntil(a.due_date) ?? 0) <= 7);
  soonActions.forEach((a) => todo.push({
    key: `a-${a.id}`, rank: isOverdue(a) ? 1 : 3, date: a.due_date, icon: ListChecks, title: a.title,
    sub: ['Action', a.reference, a.source_reference].filter(Boolean).join(' · '), badge: dueBadge(a.due_date), to: `/actions/${a.id}`,
  }));
  (data?.dev ?? []).filter((e) => e.profile_id === me && courseOpen(e) && e.due_date && (daysUntil(e.due_date) ?? 0) <= 14).forEach((e) => todo.push({
    key: `c-${e.id}`, rank: (daysUntil(e.due_date) ?? 0) < 0 ? 2 : 4, date: e.due_date, icon: TrendingUp, title: courseTitle(e.course_id),
    sub: e.status === 'in_progress' ? 'Course · in progress' : 'Course · not started', badge: dueBadge(e.due_date!), to: '/development',
  }));
  (data?.tickets ?? []).filter((t) => t.profile_id === me).forEach((t) => {
    const l = dueLight(t.expires_on);
    if (l.key !== 'expired' && l.key !== 'soon') return;
    todo.push({ key: `t-${t.id}`, rank: l.key === 'expired' ? 2 : 5, date: t.expires_on, icon: GraduationCap, title: `Renew ${t.ticket_type}`,
      sub: `${l.key === 'expired' ? 'Expired' : 'Expires'} ${formatDate(t.expires_on)}`, badge: { label: l.label, color: l.color }, to: '/training' });
  });
  todo.sort(byRank);
  const laterActions = myOpen.length - soonActions.length;

  // ---- Needs you: people who manage others ------------------------------
  const needs: Item[] = [];
  // Fatigue alerts about my people: red first, then amber. Name and colour only, never the answers.
  (data?.notes ?? []).filter((n) => (n.title === 'Not fit for work' || n.title === 'Fatigue check: amber') && !n.read_at).forEach((n) => {
    const red = n.title === 'Not fit for work';
    needs.push({
      key: `n-${n.id}`, rank: red ? 0 : 1, date: n.created_at, icon: HeartPulse, tone: red ? 'red' : undefined, title: red ? 'Not fit for work (fatigue check red)' : 'Fatigue check amber',
      sub: n.body ?? undefined, badge: { label: formatDate(n.created_at), color: red ? 'red' : 'amber' }, to: n.link ?? '/people', onOpen: () => void api.markNotificationRead(n.id),
    });
  });
  const inactive = (data?.profiles ?? []).filter((p) => !p.is_active).length;
  if (inactive) needs.push({ key: 'inactive', rank: 1, icon: UserPlus, title: `${plural(inactive, 'account')} waiting for activation`, sub: 'Check who they are and switch them on', to: '/people' });
  (data?.approvals ?? []).forEach((a) => {
    const late = !!a.due_at && a.due_at < new Date().toISOString();
    needs.push({
      key: `ap-${a.id}`, rank: late ? 1 : 3, date: a.due_at, icon: CheckSquare, title: `Approve: ${a.record.title}`,
      sub: [a.record.reference, `from ${name(a.record.submitted_by)}`, formatDate(a.record.submitted_at ?? a.record.created_at)].filter(Boolean).join(' · '),
      badge: a.due_at ? { label: late ? 'Overdue' : `Due ${formatDate(a.due_at)}`, color: late ? 'red' : 'slate' } : undefined, to: `/records/${a.record.id}`,
    });
  });
  const teamOpen = (data?.actions ?? []).filter((a) => a.assignee_id && team.includes(a.assignee_id) && a.status === 'open');
  teamOpen.filter(isOverdue).forEach((a) => needs.push({
    key: `ta-${a.id}`, rank: 2, date: a.due_date, icon: ListChecks, title: a.title, sub: `${name(a.assignee_id)} · ${a.reference ?? 'Action'}`,
    badge: dueBadge(a.due_date), to: `/actions/${a.id}`,
  }));
  (data?.assets ?? []).filter((v) => v.is_active && !v.archived_at).forEach((v) => (v.compliance ?? []).forEach((c) => {
    if (dueLight(c.due_date).key !== 'expired') return;
    needs.push({ key: `pl-${v.id}-${c.kind}`, rank: 2, date: c.due_date, icon: Truck, title: `${v.fleet_number} · ${c.label}`, sub: `Plant compliance was due ${formatDate(c.due_date)}`,
      badge: { label: 'Overdue', color: 'red' }, to: `/plant/${v.id}` });
  }));
  const devAdmin = level('development') >= 4;
  (data?.dev ?? []).filter((e) => e.status === 'submitted' && e.profile_id !== me && (team.includes(e.profile_id) || devAdmin)).forEach((e) => needs.push({
    key: `dv-${e.id}`, rank: 4, date: e.submitted_at, icon: TrendingUp, title: `Check proof of completion: ${courseTitle(e.course_id)}`,
    sub: `${name(e.profile_id)} · sent ${formatDate(e.submitted_at)}`, to: `/development/person/${e.profile_id}`,
  }));
  if (isManager) {
    (data?.tickets ?? []).filter((t) => team.includes(t.profile_id) && dueLight(t.expires_on).key === 'expired').forEach((t) => needs.push({
      key: `tt-${t.id}`, rank: 5, date: t.expires_on, icon: GraduationCap, title: `${name(t.profile_id)}: ${t.ticket_type}`, sub: `Expired ${formatDate(t.expires_on)}`,
      badge: { label: 'Expired', color: 'red' }, to: '/training',
    }));
  }
  needs.sort(byRank);
  const showNeeds = isManager || isLeader || needs.length > 0;

  // ---- Buttons and links ---------------------------------------------------
  const launch = quickActionsFor(role!, settings, auth).slice(0, 3);
  const simple = !!role && usesSimpleMenu(role);
  const inMenu = role ? navFor(role, auth, settings.worker_menu ?? []) : [];
  const elsewhere = simple && role ? fullNavFor(role, auth)
    // not in the menu, and not inside a menu page (e.g. Hazards sit in Report & Safety)
    .filter((n) => n.group !== 'settings' && !inMenu.some((m) => m.to === n.to || m.also?.includes(n.to))) : [];

  const summary = !data ? ' ' : [
    todo.length ? `${plural(todo.length, 'thing')} to do today` : 'Nothing to do today. Good work.',
    showNeeds && needs.length ? `${needs.length} need${needs.length === 1 ? 's' : ''} you` : '',
  ].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-4xl">
      {/* Greeting and the three big buttons */}
      <div className="mb-6 bg-steel-900 px-5 py-6 text-white sm:px-7">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-hivis-500">
          {new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1 className="mt-1 text-3xl text-white sm:text-4xl">{greeting()}, {profile?.full_name.split(' ')[0]}</h1>
        <p className="mt-1 min-h-[1.25rem] text-sm text-steel-300">{summary}</p>
        {launch.length > 0 && (
          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {launch.map((t) => (
              <Button key={t.key} variant={t.accent ? 'accent' : 'onDark'} size="lg" icon={<t.icon className="h-5 w-5" />} className="w-full"
                onClick={() => (t.key === 'raise_action' ? setRaising(true) : nav(t.to))}>{t.label}</Button>
            ))}
          </div>
        )}
      </div>

      {showNeeds && (
        <ItemList id="needs" title="Needs you" items={needs} loading={!data} limit={8}
          empty="Nothing is waiting for you: no approvals, overdue team actions or courses to check." />
      )}

      <ItemList id="todo" title="To do today" items={todo} loading={!data} limit={10}
        empty="You're all clear. New actions, courses and expiring tickets show up here."
        footer={data && (
          <div className="flex flex-wrap gap-x-5 border-t border-steel-100 px-4 py-2">
            {can('action') && (
              <Link to="/actions" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-900 hover:underline">
                {laterActions > 0 ? `${plural(laterActions, 'more action')} due later` : 'All my actions'} <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            {(can('training') || can('development')) && (
              <Link to={can('training') ? '/training' : '/development'} className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-900 hover:underline">
                My Training <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        )} />

      {isManager && data && <TeamActions data={data} team={team} open={teamOpen} />}

      {(isLeader || isManager) && can('safety_event') && (
        <Link to="/safety#performance" className="mb-6 flex min-h-[64px] items-center gap-3 border-2 border-steel-200 bg-white px-4 py-3 hover:border-steel-900">
          <BarChart3 className="h-6 w-6 shrink-0 text-steel-700" />
          <span className="flex-1">
            <span className="block font-bold text-steel-900">See safety performance</span>
            <span className="block text-sm text-steel-600">Charts and figures are now on Safety › Overview.</span>
          </span>
          <ArrowRight className="h-5 w-5 text-steel-700" />
        </Link>
      )}

      {elsewhere.length > 0 && (
        <section aria-labelledby="more" className="mb-6">
          <h2 id="more" className="mb-2 text-lg uppercase text-steel-800">Also in the app</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {elsewhere.map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="flex min-h-[48px] items-center gap-3 border-2 border-steel-200 bg-white px-3 font-semibold text-steel-900 hover:border-steel-900">
                  <n.icon className="h-5 w-5 shrink-0 text-steel-600" />
                  <span className="flex-1">{n.to === '/safety' ? 'Safety' : n.to === '/plant' ? 'Plant register' : n.label}</span>
                  <ArrowRight className="h-4 w-4 text-steel-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {raising && <RaiseActionModal projectId={null} onClose={() => setRaising(false)} onSaved={() => { setRaising(false); void reload(); }} />}
    </div>
  );
}

/** A ranked list of things to open. Shows the first few, with "Show all" for the rest. */
function ItemList({ id, title, items, loading, empty, limit, footer }: {
  id: string; title: string; items: Item[]; loading: boolean; empty: string; limit: number; footer?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, limit);
  return (
    <section aria-labelledby={id} className="card mb-6 overflow-hidden">
      <h2 id={id} className="flex min-h-[56px] items-center gap-2 border-b border-steel-100 px-4 text-xl uppercase text-steel-900">
        {title}
        {!loading && <span className="bg-steel-100 px-1.5 font-sans text-xs font-bold text-steel-700">{items.length}</span>}
      </h2>
      {loading ? <div className="py-6"><Spinner /></div> : !items.length ? (
        <p className="flex items-center gap-3 px-4 py-6 text-sm text-steel-600"><CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-700" />{empty}</p>
      ) : (
        <ul className="divide-y divide-steel-100">
          {shown.map((i) => (
            <li key={i.key}>
              <Link to={i.to} onClick={i.onOpen}
                className={clsx('flex min-h-[64px] items-center gap-3 px-4 py-3',
                  i.tone === 'coast' ? 'border-l-[6px] border-coast-teal bg-coast-mist hover:bg-white'
                    : i.tone === 'red' ? 'border-l-[6px] border-red-600 bg-red-50 hover:bg-red-100' : 'hover:bg-steel-50')}>
                <i.icon className={clsx('h-6 w-6 shrink-0', i.tone === 'coast' ? 'text-coast-tide' : i.tone === 'red' ? 'text-red-700' : 'text-steel-600')} />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-steel-900 [overflow-wrap:anywhere]">{i.title}</span>
                  {i.sub && <span className="block truncate text-sm text-steel-600">{i.sub}</span>}
                  {/* on phones the badge sits under the title so the title keeps its width */}
                  {i.badge && <Badge color={i.badge.color} className="mt-1 sm:hidden">{i.badge.label}</Badge>}
                </span>
                {i.badge && <Badge color={i.badge.color} className="hidden shrink-0 sm:inline-flex">{i.badge.label}</Badge>}
                <ArrowRight className="hidden h-5 w-5 shrink-0 text-steel-500 sm:block" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > limit && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all}
          className="flex min-h-[44px] w-full items-center justify-center gap-1 border-t border-steel-100 text-sm font-semibold text-steel-900 hover:bg-steel-50">
          {all ? 'Show fewer' : `Show all ${items.length}`}<ChevronDown className={clsx('h-4 w-4 transition-transform', all && 'rotate-180')} />
        </button>
      )}
      {footer}
    </section>
  );
}

type HomeData = Pick<MasterData, 'people' | 'orgs' | 'jobRoles' | 'projects'>;

/** Open actions for everyone who reports to me, with filters. */
function TeamActions({ data, team, open }: { data: HomeData; team: string[]; open: Action[] }) {
  const [person, setPerson] = useState<string | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [priority, setPriority] = useState<'' | ActionPriority>('');
  const [due, setDue] = useState<DueFilter>('');
  const week = addDays(perthToday(), 7);
  const people = personOptions({ people: data.people.filter((p) => team.includes(p.id)), orgs: data.orgs, jobRoles: data.jobRoles });
  const shown = open.filter((a) => {
    if (person && a.assignee_id !== person) return false;
    if (project && a.project_id !== project) return false;
    if (priority && a.priority !== priority) return false;
    if (due === 'overdue' && !isOverdue(a)) return false;
    if (due === 'week' && (isOverdue(a) || a.due_date > week)) return false;
    if (due === 'later' && a.due_date <= week) return false;
    return true;
  }).sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.due_date.localeCompare(b.due_date));
  return (
    <Card padded={false} className="mb-6"
      title={<span className="flex items-center gap-2">Team actions <span className="bg-steel-100 px-1.5 font-sans text-xs font-bold text-steel-700">{open.length}</span></span>}
      actions={<Link to="/actions" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-900 hover:underline">All actions <ArrowRight className="h-4 w-4" /></Link>}>
      <div className="grid gap-2 border-b border-steel-100 px-4 py-3 sm:grid-cols-2">
        <Combobox aria-label="Person" clearable placeholder="Everyone in my team" value={person} onChange={setPerson} options={people} />
        <Combobox aria-label="Project" clearable placeholder="All projects" value={project} onChange={setProject} options={projectOptions(data, { openOnly: false })} />
        <Select aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as ActionPriority | '')}>
          <option value="">Any priority</option>
          {(['high', 'medium', 'low'] as ActionPriority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].label}</option>)}
        </Select>
        <Select aria-label="Due" value={due} onChange={(e) => setDue(e.target.value as DueFilter)}>
          <option value="">Any due date</option>
          <option value="overdue">Overdue</option>
          <option value="week">Due in the next 7 days</option>
          <option value="later">Due later</option>
        </Select>
      </div>
      {shown.length ? (
        <ul className="divide-y divide-steel-100">{shown.slice(0, 25).map((a) => <ActionRow key={a.id} a={a} people={data.people} showSource />)}</ul>
      ) : (
        <EmptyState icon={<Users className="h-10 w-10" />} title="No open team actions" body="Open actions for people who report to you, directly or further down the line." />
      )}
    </Card>
  );
}
