import { clsx } from 'clsx';
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, CheckSquare, ChevronDown, GraduationCap, HeartPulse, ListChecks, ListPlus, ShieldAlert, Truck, Users, Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ActionRow, PRIORITY, RaiseActionModal, isOverdue } from '../components/actions/ActionsPanel';
import { SafetyDashboard } from '../components/dashboard/SafetyDashboard';
import { quickActionsFor, tileClass } from '../components/layout/quickActions';
import { Badge, Button, Card, Combobox, EmptyState, Select, StatCard } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../lib/api';
import { ASSET_CATEGORY, PROJECT_STATUS, addDays, dueLight, formatDate, perthToday } from '../lib/labels';
import { personOptions, projectOptions } from '../lib/masterData';
import { teamOf } from '../lib/org';
import type { Action, ActionPriority } from '../lib/types';
import { useAsync } from '../lib/useAsync';

function greeting() {
  const h = Number(new Date().toLocaleString('en-AU', { timeZone: 'Australia/Perth', hour: 'numeric', hourCycle: 'h23' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

type HubTab = 'mine' | 'team';
type MineFilter = 'open' | 'overdue' | 'completed';
type DueFilter = '' | 'overdue' | 'week' | 'later';

/** Home: the Action Hub. Launch buttons, KPIs, my actions and my team's actions. */
export default function DashboardPage() {
  const auth = useAuth();
  const { profile, role, isLeader, can, level } = auth;
  const nav = useNavigate();
  const { settings } = useTheme();
  const isManager = level('action') >= 3 || level('people') >= 3;
  const [tab, setTab] = useState<HubTab>('mine');
  const [mineFilter, setMineFilter] = useState<MineFilter>('open');
  const [person, setPerson] = useState<string | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [priority, setPriority] = useState<'' | ActionPriority>('');
  const [due, setDue] = useState<DueFilter>('');
  const [raising, setRaising] = useState(false);
  const [showSafety, setShowSafety] = useState(true);

  const { data, reload } = useAsync(async () => {
    const [projects, tickets, orgs, jobRoles, approvals, actions, people, assets, checkins] = await Promise.all([
      api.listProjects(),
      api.listTickets().catch(() => []),
      api.listOrganizations(),
      api.listJobRoles().catch(() => []),
      can('approvals') ? api.listMyPendingApprovals().catch(() => []) : Promise.resolve([]),
      api.listActions().catch(() => [] as Action[]),
      api.listDirectory().catch(() => []),
      can('vehicle') ? api.listVehicles().catch(() => []) : Promise.resolve([]),
      can('wellbeing', 2) ? api.listMyCheckins().catch(() => []) : Promise.resolve([]),
    ]);
    return { projects, tickets, orgs, jobRoles, approvals, actions, people, assets, checkins };
  }, []);

  const me = profile?.id;
  const team = useMemo(() => (data ? teamOf(data.people, me) : []), [data, me]);
  const today = perthToday();
  const week = addDays(today, 7);

  const mine = (data?.actions ?? []).filter((a) => a.assignee_id === me);
  const myOpen = mine.filter((a) => a.status === 'open');
  const myOverdue = myOpen.filter(isOverdue);
  const teamActions = (data?.actions ?? []).filter((a) => a.assignee_id && team.includes(a.assignee_id));
  const teamOpen = teamActions.filter((a) => a.status === 'open');

  const shownMine = (mineFilter === 'open' ? myOpen : mineFilter === 'overdue' ? myOverdue : mine.filter((a) => a.status !== 'open'))
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.due_date.localeCompare(b.due_date));
  const shownTeam = teamOpen.filter((a) => {
    if (person && a.assignee_id !== person) return false;
    if (project && a.project_id !== project) return false;
    if (priority && a.priority !== priority) return false;
    if (due === 'overdue' && !isOverdue(a)) return false;
    if (due === 'week' && (isOverdue(a) || a.due_date > week)) return false;
    if (due === 'later' && a.due_date <= week) return false;
    return true;
  }).sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.due_date.localeCompare(b.due_date));

  // Training: my tickets, or my team's when I manage people.
  const ticketPeople = isManager ? new Set([me, ...team]) : new Set([me]);
  const tickets = (data?.tickets ?? []).filter((t) => isLeader || ticketPeople.has(t.profile_id));
  const ticketsDue = tickets.filter((t) => ['soon', 'expired'].includes(dueLight(t.expires_on).key));
  // Plant compliance due in 30 days (registration, service, test and tag …)
  const complianceDue = (data?.assets ?? []).filter((v) => v.is_active && !v.archived_at)
    .flatMap((v) => (v.compliance ?? []).map((c) => ({ v, c, light: dueLight(c.due_date) })))
    .filter((x) => x.light.key === 'soon' || x.light.key === 'expired')
    .sort((a, b) => (a.c.due_date ?? '').localeCompare(b.c.due_date ?? ''));
  const checkedInToday = (data?.checkins ?? []).some((c) => c.checkin_date === today);
  const launch = quickActionsFor(role!, settings, auth);
  const activeProjects = data?.projects.filter((p) => p.is_active && p.status === 'active') ?? [];
  const people = data ? personOptions({ people: data.people.filter((p) => team.includes(p.id)), orgs: data.orgs, jobRoles: data.jobRoles }) : [];

  return (
    <div>
      {/* Hero with the three launch buttons */}
      <div className="mb-6 bg-steel-900 text-white">
        <div className="flex flex-col gap-5 px-5 py-6 sm:px-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-hivis-500">
              {new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <h1 className="mt-1 text-3xl text-white sm:text-4xl">{greeting()}, {profile?.full_name.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-steel-300">
              {myOpen.length ? `${myOpen.length} action${myOpen.length === 1 ? '' : 's'} on your list${myOverdue.length ? `, ${myOverdue.length} overdue` : ''}.` : 'Nothing on your list. Good work.'}
              {isManager && teamOpen.length > 0 && ` Your team has ${teamOpen.length} open.`}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:w-auto">
            {can('plant_prestart', 2) && (
              <Button variant="secondary" size="lg" className="border-white bg-transparent text-white hover:bg-steel-800" icon={<Wrench className="h-5 w-5" />}
                onClick={() => nav('/prestart?new=1')}>New Pre-Start</Button>
            )}
            {can('safety_event', 2) && (
              <Button variant="accent" size="lg" icon={<ShieldAlert className="h-5 w-5" />} onClick={() => nav('/safety?new=1')}>Log Safety Form</Button>
            )}
            {can('action', 2) && (
              <Button variant="secondary" size="lg" className="border-white bg-transparent text-white hover:bg-steel-800" icon={<ListPlus className="h-5 w-5" />}
                onClick={() => setRaising(true)}>Raise Action</Button>
            )}
          </div>
        </div>
      </div>

      {/* Wellbeing prompt: once a day, private to the person */}
      {can('wellbeing', 2) && data && !checkedInToday && (
        <Link to="/wellbeing" className="mb-6 flex min-h-[56px] items-center gap-3 border-2 border-steel-200 bg-white px-4 py-3 hover:border-steel-900">
          <HeartPulse className="h-6 w-6 shrink-0 text-steel-900" />
          <span className="flex-1">
            <span className="block font-bold text-steel-900">Fit for work today?</span>
            <span className="block text-sm text-steel-600">A 30-second check-in. Only you see your answers.</span>
          </span>
          <ArrowRight className="h-5 w-5 text-steel-500" />
        </Link>
      )}

      {/* KPI cards */}
      <section aria-label="Key figures" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="My open actions" value={data ? myOpen.length : '–'} tone={myOverdue.length ? 'red' : 'blue'} icon={<ListChecks className="h-5 w-5" />}
          hint={myOverdue.length ? `${myOverdue.length} overdue` : 'None overdue'} />
        {isManager ? (
          <StatCard label="Team open actions" value={data ? teamOpen.length : '–'} tone={teamOpen.some(isOverdue) ? 'red' : 'slate'} icon={<Users className="h-5 w-5" />}
            hint={`${teamOpen.filter(isOverdue).length} overdue · ${team.length} people`} />
        ) : (
          <StatCard label="Closed by me" value={data ? mine.filter((a) => a.status === 'closed').length : '–'} tone="green" icon={<CheckCircle2 className="h-5 w-5" />} hint="All time" />
        )}
        {can('approvals') ? (
          <StatCard label="Waiting for me" value={data ? data.approvals.length : '–'} tone={data?.approvals.length ? 'amber' : 'slate'} icon={<CheckSquare className="h-5 w-5" />} hint="Approvals" />
        ) : (
          <StatCard label="Active projects" value={activeProjects.length} tone="slate" icon={<CalendarClock className="h-5 w-5" />} />
        )}
        {can('vehicle') && level('vehicle') >= 3 ? (
          <StatCard label="Plant compliance due" value={data ? complianceDue.length : '–'} tone={complianceDue.some((x) => x.light.key === 'expired') ? 'red' : complianceDue.length ? 'amber' : 'green'}
            icon={<Truck className="h-5 w-5" />} hint="Next 30 days and overdue" />
        ) : (
          <StatCard label={isManager ? 'Team training due' : 'My training due'} value={data ? ticketsDue.length : '–'}
            tone={ticketsDue.some((t) => dueLight(t.expires_on).key === 'expired') ? 'red' : ticketsDue.length ? 'amber' : 'green'} icon={<GraduationCap className="h-5 w-5" />} hint="Next 30 days and expired" />
        )}
      </section>

      {/* Actions hub */}
      <Card padded={false} className="mb-6"
        title={
          <div className="flex flex-wrap gap-1" role="tablist">
            {([['mine', 'My Actions', myOpen.length], ...(isManager ? [['team', 'Team Actions', teamOpen.length]] : [])] as [HubTab, string, number][]).map(([k, l, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={clsx('min-h-[44px] px-3 font-display text-lg uppercase', tab === k ? 'text-steel-900 shadow-[inset_0_-3px_0_rgb(var(--hivis-500))]' : 'text-steel-500 hover:text-steel-900')}>
                {l} <span className="ml-1 bg-steel-100 px-1.5 font-sans text-xs font-bold text-steel-700">{n}</span>
              </button>
            ))}
          </div>
        }
        actions={<Link to="/actions" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-900 underline-offset-2 hover:underline">All actions <ArrowRight className="h-4 w-4" /></Link>}>
        {tab === 'mine' ? (
          <>
            <div className="flex gap-2 overflow-x-auto border-b border-steel-100 px-4 py-3">
              {([['open', 'Open', myOpen.length], ['overdue', 'Overdue', myOverdue.length], ['completed', 'Completed', mine.length - myOpen.length]] as [MineFilter, string, number][]).map(([k, l, n]) => (
                <button key={k} onClick={() => setMineFilter(k)} aria-pressed={mineFilter === k}
                  className={clsx('flex min-h-[40px] shrink-0 items-center gap-1.5 border-2 px-3 text-sm font-semibold',
                    mineFilter === k ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white text-steel-700 hover:border-steel-300')}>
                  {l}<span className={clsx('px-1.5 text-xs', mineFilter === k ? 'bg-white/20' : 'bg-steel-100')}>{n}</span>
                </button>
              ))}
            </div>
            {shownMine.length ? (
              <ul className="divide-y divide-steel-100">{shownMine.slice(0, 12).map((a) => <ActionRow key={a.id} a={a} people={data!.people} showSource />)}</ul>
            ) : (
              <EmptyState icon={<CheckCircle2 className="h-10 w-10" />} title={mineFilter === 'completed' ? 'Nothing closed yet' : 'Nothing here'}
                body={mineFilter === 'open' ? 'Actions assigned to you from any module show here.' : undefined} />
            )}
          </>
        ) : (
          <>
            <div className="grid gap-2 border-b border-steel-100 px-4 py-3 sm:grid-cols-2 xl:grid-cols-4">
              <Combobox aria-label="Person" clearable placeholder="Everyone in my team" value={person} onChange={setPerson} options={people} />
              <Combobox aria-label="Project" clearable placeholder="All projects" value={project} onChange={setProject} options={data ? projectOptions(data, { openOnly: false }) : []} />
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
            {shownTeam.length ? (
              <ul className="divide-y divide-steel-100">{shownTeam.slice(0, 25).map((a) => <ActionRow key={a.id} a={a} people={data!.people} showSource />)}</ul>
            ) : (
              <EmptyState icon={<Users className="h-10 w-10" />} title="No open team actions" body="Open actions assigned to people who report to you, directly or further down the line." />
            )}
          </>
        )}
      </Card>

      {/* Launch tiles the Administrator chose for this role */}
      {launch.length > 0 && (
        <section aria-labelledby="qa" className="mb-6">
          <h2 id="qa" className="mb-3 text-xl uppercase text-steel-800">Shortcuts</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {launch.map((a) => (
              <Link key={a.key} to={a.to} onClick={(e) => { if (a.key === 'raise_action') { e.preventDefault(); setRaising(true); } }}
                className={clsx('group flex min-h-[104px] flex-col justify-between p-4 transition-transform active:scale-[0.98]', a.accent ? 'bg-steel-900 text-white hover:bg-steel-700' : tileClass(a))}>
                <a.icon className="h-7 w-7" />
                <span>
                  <span className="block text-base font-bold leading-tight">{a.label}</span>
                  <span className="mt-0.5 hidden text-xs opacity-80 sm:block">{a.description}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mb-6 grid gap-5 lg:grid-cols-2">
        {can('approvals') && (
          <Card title="Waiting for your approval" padded={false}
            actions={<Link to="/approvals" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold hover:underline">All <ArrowRight className="h-4 w-4" /></Link>}>
            <ul className="divide-y divide-steel-100">
              {(data?.approvals ?? []).slice(0, 5).map((a) => (
                <li key={a.id}>
                  <Link to={`/records/${a.record.id}`} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 hover:bg-steel-50">
                    <span className="min-w-0">
                      <span className="block truncate font-bold"><span className="mr-2 font-mono text-xs text-steel-600">{a.record.reference}</span>{a.record.title}</span>
                      <span className="block truncate text-xs text-steel-500">{data?.people.find((p) => p.id === a.record.submitted_by)?.full_name ?? 'Team member'} · {formatDate(a.record.submitted_at ?? a.record.created_at)}</span>
                    </span>
                    {a.due_at && <Badge color={a.due_at < new Date().toISOString() ? 'red' : 'slate'}>Due {formatDate(a.due_at)}</Badge>}
                  </Link>
                </li>
              ))}
              {data && !data.approvals.length && <li className="px-4 py-8 text-center text-sm text-steel-500">Nothing is waiting for you.</li>}
            </ul>
          </Card>
        )}

        {level('vehicle') >= 3 ? (
          <Card title="Plant compliance" padded={false}
            actions={<Link to="/plant" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold hover:underline">Register <ArrowRight className="h-4 w-4" /></Link>}>
            <ul className="divide-y divide-steel-100">
              {complianceDue.slice(0, 6).map(({ v, c, light }) => (
                <li key={`${v.id}-${c.kind}`}>
                  <Link to={`/plant/${v.id}`} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 hover:bg-steel-50">
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{v.fleet_number} · {c.label}</span>
                      <span className="block truncate text-xs text-steel-500">{ASSET_CATEGORY[v.category]?.short} · due {formatDate(c.due_date)}</span>
                    </span>
                    <Badge color={light.color}>{light.label}</Badge>
                  </Link>
                </li>
              ))}
              {data && !complianceDue.length && <li className="px-4 py-8 text-center text-sm text-steel-500">Nothing due in the next 30 days.</li>}
            </ul>
          </Card>
        ) : (
          <Card title={isManager ? 'Team training due' : 'My training'} padded={false}
            actions={<Link to="/training" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold hover:underline">Open <ArrowRight className="h-4 w-4" /></Link>}>
            <ul className="divide-y divide-steel-100">
              {(isManager ? ticketsDue : tickets).slice(0, 6).map((t) => {
                const st = dueLight(t.expires_on);
                return (
                  <li key={t.id} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{t.ticket_type}</span>
                      <span className="block truncate text-xs text-steel-500">
                        {isManager && <>{data?.people.find((p) => p.id === t.profile_id)?.full_name ?? 'Team member'} · </>}{t.expires_on ? `Expires ${formatDate(t.expires_on)}` : 'Does not expire'}
                      </span>
                    </span>
                    <Badge color={st.key === 'none' ? 'green' : st.color}>{st.key === 'none' ? 'Valid' : st.label}</Badge>
                  </li>
                );
              })}
              {data && !(isManager ? ticketsDue : tickets).length && (
                <li className="px-4 py-8 text-center text-sm text-steel-500">{isManager ? 'Nothing expiring in the next 30 days.' : 'No tickets recorded yet.'}</li>
              )}
            </ul>
          </Card>
        )}
      </div>

      {(isLeader || isManager) && (
        <section className="mb-6">
          <button type="button" onClick={() => setShowSafety((s) => !s)} aria-expanded={showSafety}
            className="mb-3 flex min-h-[44px] items-center gap-2 text-xl uppercase text-steel-800">
            <ShieldAlert className="h-5 w-5" /> Safety performance
            <ChevronDown className={clsx('h-5 w-5 transition-transform', !showSafety && '-rotate-90')} />
          </button>
          {showSafety && <SafetyDashboard />}
        </section>
      )}

      <Card title={isLeader ? 'Active projects' : 'Your projects'} padded={false}
        actions={<Link to="/projects" className="flex min-h-[44px] items-center gap-1 text-sm font-semibold hover:underline">All <ArrowRight className="h-4 w-4" /></Link>}>
        <ul className="divide-y divide-steel-100">
          {activeProjects.slice(0, 5).map((p) => (
            <li key={p.id} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block truncate font-bold">{p.name}</span>
                <span className="block truncate text-xs text-steel-500">{[p.code, p.client_name, p.site_location].filter(Boolean).join(' · ')}</span>
              </span>
              <Badge color={PROJECT_STATUS[p.status].color}>{PROJECT_STATUS[p.status].label}</Badge>
            </li>
          ))}
          {data && !activeProjects.length && <li className="px-4 py-8 text-center text-sm text-steel-500">No active projects{isLeader ? '' : ' assigned to you yet'}.</li>}
        </ul>
      </Card>

      {isLeader && data && (
        <InactiveBanner />
      )}

      {raising && <RaiseActionModal projectId={null} onClose={() => setRaising(false)} onSaved={() => { setRaising(false); void reload(); }} />}
    </div>
  );
}

function InactiveBanner() {
  const { isAdmin } = useAuth();
  const { data } = useAsync(() => (isAdmin ? api.listProfiles() : Promise.resolve([])), [isAdmin]);
  const n = (data ?? []).filter((p) => !p.is_active).length;
  if (!n) return null;
  return (
    <Link to="/people" className="mt-5 flex min-h-[56px] items-center gap-3 border-2 border-amber-400 bg-amber-50 px-4 py-3 text-steel-900">
      <AlertTriangle className="h-5 w-5 shrink-0" />
      <span className="flex-1 text-sm font-semibold">{n} account{n === 1 ? '' : 's'} waiting for activation. Review them in People.</span>
      <ArrowRight className="h-5 w-5" />
    </Link>
  );
}
