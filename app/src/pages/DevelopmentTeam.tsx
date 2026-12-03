import { ChevronLeft, ChevronRight, Download, GraduationCap, Route, Search, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AssignModal, EnrolmentCard, ProgressBar, Stat, nameOf } from '../components/development/DevParts';
import { Avatar, Button, EmptyState, ErrorBanner, Field, Input, PageHeader, Select, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { downloadFile, toCsv } from '../lib/csv';
import { DEV_SOURCE, DEV_STATUS, isOverdue, progressFor, targetTier } from '../lib/development';
import { formatDate, perthToday } from '../lib/labels';
import { teamOf } from '../lib/org';
import type { DevEnrolment } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import { loadDevData, type DevData } from './DevelopmentPage';

type Show = '' | 'overdue' | 'awaiting' | 'in_progress' | 'none';

/** Team (a manager's reporting line) or Everyone (Admin/HR, with filters and CSV export). */
export function DevelopmentTeamTab({ data, meId, scope, ids, reload }: { data: DevData; meId: string; scope: 'team' | 'all'; ids: string[]; reload: () => void }) {
  const { level } = useAuth();
  const admin = level('development') >= 4;
  const [assign, setAssign] = useState<null | 'courses' | 'pathway'>(null);
  const [q, setQ] = useState('');
  const [tier, setTier] = useState('');
  const [show, setShow] = useState<Show>('');
  const [site, setSite] = useState('');
  const [position, setPosition] = useState('');
  const [manager, setManager] = useState('');
  // Sites and positions for the Everyone filters (Admin/HR can read these).
  const extra = useAsync(async () => (scope === 'all'
    ? Promise.all([api.listProjects(), api.listProjectMembers(), api.listJobRoles()])
    : Promise.resolve(null)), [scope]);
  const [projects, members, jobRoles] = extra.data ?? [[], [], []];
  const today = perthToday();
  const siteOf = (pid: string) => members.find((m) => m.profile_id === pid && m.is_primary && (!m.end_date || m.end_date >= today))?.project_id ?? null;

  const byPerson = useMemo(() => {
    const m = new Map<string, DevEnrolment[]>();
    for (const e of data.enrolments) m.set(e.profile_id, [...(m.get(e.profile_id) ?? []), e]);
    return m;
  }, [data.enrolments]);

  const rows = ids.filter((id) => id !== meId || scope === 'all').map((id) => {
    const person = data.people.find((p) => p.id === id)!;
    const mine = byPerson.get(id) ?? [];
    const tierId = targetTier(data.targets, mine, id);
    return { id, person, mine, tierId, tier: data.cat.tiers.find((t) => t.id === tierId) ?? null, p: progressFor(data.cat, mine, tierId) };
  }).filter((r) => r.person)
    .filter((r) => !q.trim() || r.person.full_name.toLowerCase().includes(q.trim().toLowerCase()))
    .filter((r) => !tier || (tier === 'none' ? !r.tierId : r.tierId === tier))
    .filter((r) => !site || siteOf(r.id) === site)
    .filter((r) => !position || r.person.job_role_id === position)
    .filter((r) => !manager || teamOf(data.people, manager).includes(r.id))
    .filter((r) => !show || (show === 'overdue' ? r.p.overdue > 0 : show === 'awaiting' ? r.p.awaiting > 0 : show === 'in_progress' ? r.p.inProgress > 0 : r.mine.every((e) => e.status === 'withdrawn')))
    .sort((a, b) => b.p.awaiting - a.p.awaiting || b.p.overdue - a.p.overdue || a.person.full_name.localeCompare(b.person.full_name));

  const shownIds = new Set(rows.map((r) => r.id));
  const queue = data.enrolments.filter((e) => e.status === 'submitted' && e.profile_id !== meId && shownIds.has(e.profile_id))
    .sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));
  const totals = rows.reduce((t, r) => ({ overdue: t.overdue + r.p.overdue, inProgress: t.inProgress + r.p.inProgress, completed: t.completed + r.mine.filter((e) => e.status === 'completed').length }),
    { overdue: 0, inProgress: 0, completed: 0 });
  const managers = data.people.filter((p) => data.people.some((x) => x.manager_id === p.id)).sort((a, b) => a.full_name.localeCompare(b.full_name));

  const exportCsv = () => {
    const header = ['Person', 'Position', 'Site', 'Manager', 'Pathway', 'Course', 'Provider', 'Core or elective', 'Status', 'Overdue', 'How', 'Assigned by',
      'Due', 'Started', 'Submitted', 'Completed', 'Verified by', 'Proof of completion link', 'Course link'];
    const out: (string | number | null)[][] = [header];
    for (const r of rows) {
      const proj = projects.find((p) => p.id === siteOf(r.id));
      for (const e of r.mine) {
        const c = data.cat.courses.find((x) => x.id === e.course_id);
        const link = r.tierId ? data.cat.pathway.find((p) => p.tier_id === r.tierId && p.course_id === e.course_id && !p.archived_at) : null;
        out.push([r.person.full_name, jobRoles.find((j) => j.id === r.person.job_role_id)?.name ?? '', proj ? [proj.code, proj.name].filter(Boolean).join(' ') : '',
          r.person.manager_id ? nameOf(data.people, r.person.manager_id) : '', r.tier?.name ?? '', c?.title ?? '', c?.provider ?? '',
          link ? (link.requirement === 'core' ? 'Core' : 'Elective') : '', DEV_STATUS[e.status].label, isOverdue(e) ? 'Yes' : '',
          DEV_SOURCE[e.source], e.assigned_by ? nameOf(data.people, e.assigned_by) : '', formatDate(e.due_date), formatDate(e.started_at), formatDate(e.submitted_at),
          formatDate(e.completed_at), e.verified_by ? nameOf(data.people, e.verified_by) : '', e.certificate_url ?? '', c?.external_url ?? '']
          .map((v) => (v === '—' ? '' : v)));
      }
    }
    downloadFile(`development-${today}.csv`, toCsv(out));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setAssign('courses')}>Assign courses</Button>
        <Button variant="secondary" icon={<Route className="h-4 w-4" />} onClick={() => setAssign('pathway')}>Assign a pathway</Button>
        {scope === 'all' && <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv}>Export CSV</Button>}
      </div>

      {queue.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-lg text-steel-900">Waiting for you to verify<span className="text-sm font-bold text-steel-500">{queue.length}</span></h2>
          <div className="space-y-3">
            {queue.map((e) => (
              <div key={e.id}>
                <Link to={`/development/person/${e.profile_id}`} className="inline-flex min-h-[32px] items-center gap-2 text-sm font-bold text-steel-900 hover:underline">
                  <Avatar name={nameOf(data.people, e.profile_id)} size="sm" />{nameOf(data.people, e.profile_id)}
                </Link>
                <ul><EnrolmentCard e={e} cat={data.cat} people={data.people} events={[]} viewer="manager" canManage isAdmin={admin} meId={meId} onChanged={reload} /></ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative">
            <span className="sr-only">Search people</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
            <Input className="pl-9" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <Select aria-label="Pathway" value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">All pathways</option>
            {[...data.cat.tiers].sort((a, b) => a.sort_order - b.sort_order).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="none">No pathway set</option>
          </Select>
          <Select aria-label="Status" value={show} onChange={(e) => setShow(e.target.value as Show)}>
            <option value="">Everyone</option><option value="overdue">Has overdue courses</option><option value="awaiting">Waiting for verification</option>
            <option value="in_progress">Has courses in progress</option><option value="none">No courses yet</option>
          </Select>
          {scope === 'all' && <>
            <Select aria-label="Site" value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">All sites</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{[p.code, p.name].filter(Boolean).join(' ')}</option>)}
            </Select>
            <Select aria-label="Position" value={position} onChange={(e) => setPosition(e.target.value)}>
              <option value="">All positions</option>
              {jobRoles.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
            </Select>
            <Select aria-label="Manager" value={manager} onChange={(e) => setManager(e.target.value)}>
              <option value="">Any manager</option>
              {managers.map((m) => <option key={m.id} value={m.id}>{m.full_name}'s team</option>)}
            </Select>
          </>}
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2">
          <Stat label="In progress" value={totals.inProgress} />
          <Stat label="Overdue" value={totals.overdue} tone={totals.overdue ? 'red' : undefined} />
          <Stat label="Completed" value={totals.completed} />
        </div>

        {!rows.length ? <EmptyState icon={<GraduationCap className="h-10 w-10" />} title="Nobody matches those filters" /> : (
          <div className="border border-steel-200 bg-white">
            <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_repeat(3,72px)_24px] gap-3 border-b-2 border-steel-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-steel-600 md:grid">
              <span>Person</span><span>Pathway</span><span>Core done</span><span className="text-right">In progress</span><span className="text-right">Overdue</span><span className="text-right">To verify</span><span />
            </div>
            <ul>
              {rows.map((r) => (
                <li key={r.id} className="border-b border-steel-100 last:border-0">
                  <Link to={`/development/person/${r.id}`} className="grid min-h-[56px] grid-cols-[minmax(0,1fr)_24px] items-center gap-3 px-4 py-2 hover:bg-steel-50 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_repeat(3,72px)_24px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <Avatar name={r.person.full_name} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-steel-900">{r.person.full_name}</span>
                        <span className="block text-xs text-steel-600 md:hidden">
                          {r.tier?.name ?? 'No pathway'}{r.tier ? ` · ${r.p.pct}% core` : ''}{r.p.overdue ? ` · ${r.p.overdue} overdue` : ''}{r.p.awaiting ? ` · ${r.p.awaiting} to verify` : ''}
                        </span>
                      </span>
                    </span>
                    <span className="hidden text-sm text-steel-800 md:block">{r.tier?.name ?? <span className="text-steel-400">Not set</span>}</span>
                    <span className="hidden md:block">{r.tier ? <ProgressBar pct={r.p.pct} label={`${r.person.full_name}: core courses completed`} /> : <span className="text-sm text-steel-400">—</span>}</span>
                    <span className="hidden text-right text-sm tabular-nums md:block">{r.p.inProgress || ''}</span>
                    <span className={`hidden text-right text-sm tabular-nums md:block ${r.p.overdue ? 'font-bold text-red-700' : ''}`}>{r.p.overdue || ''}</span>
                    <span className={`hidden text-right text-sm tabular-nums md:block ${r.p.awaiting ? 'font-bold text-steel-900' : ''}`}>{r.p.awaiting || ''}</span>
                    <ChevronRight className="h-4 w-4 text-steel-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {assign && <AssignModal cat={data.cat} people={data.people} initialMode={assign} onClose={() => setAssign(null)} onDone={() => { setAssign(null); reload(); }}
        candidates={(scope === 'all' ? data.people.filter((p) => p.is_active !== false).map((p) => p.id) : ids).filter((id) => id !== meId || admin)} />}
    </div>
  );
}

/** One person's development: pathway, progress and every course with its history. /development/person/:id */
export default function DevelopmentPersonPage() {
  const { id = '' } = useParams();
  const { profile, level, role } = useAuth();
  const toast = useToast();
  const meId = profile?.id ?? '';
  const { data, loading, error, reload } = useAsync(async () => {
    const d = await loadDevData(meId);
    const theirs = d.enrolments.filter((e) => e.profile_id === id).map((e) => e.id);
    return { ...d, events: theirs.length ? await api.listDevEvents(theirs) : [] };
  }, [meId, id]);
  const [assign, setAssign] = useState(false);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load'} onRetry={reload} />;
  const person = data.people.find((p) => p.id === id);
  const lv = level('development');
  const canManage = (lv >= 4) || (lv >= 3 && teamOf(data.people, meId).includes(id));
  if (!person || (!canManage && id !== meId)) return <EmptyState icon={<GraduationCap className="h-10 w-10" />} title="You can't see this person's development" />;
  const mine = data.enrolments.filter((e) => e.profile_id === id);
  const tierId = targetTier(data.targets, mine, id);
  const p = progressFor(data.cat, mine, tierId);
  const live = mine.filter((e) => e.status !== 'withdrawn')
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || ['submitted', 'in_progress', 'not_started', 'completed'].indexOf(a.status) - ['submitted', 'in_progress', 'not_started', 'completed'].indexOf(b.status));
  const withdrawn = mine.filter((e) => e.status === 'withdrawn');
  const canSetTier = canManage && (id !== meId || role === 'admin');

  const setTier = async (t: string) => {
    try { await api.devSetTier(id, t || null); toast('Pathway updated'); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const card = (e: DevEnrolment) => (
    <EnrolmentCard key={e.id} e={e} cat={data.cat} people={data.people} events={data.events} viewer={id === meId ? 'self' : 'manager'}
      canManage={canManage} isAdmin={lv >= 4} meId={meId} onChanged={reload} />
  );

  return (
    <div className="mx-auto max-w-4xl">
      <Link to={lv >= 4 && !teamOf(data.people, meId).includes(id) ? '/development/all' : '/development/team'}
        className="mb-2 inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-600 hover:text-steel-900"><ChevronLeft className="h-4 w-4" />Development</Link>
      <PageHeader eyebrow="Development" title={person.full_name}
        subtitle={person.manager_id ? `Reports to ${nameOf(data.people, person.manager_id)}` : undefined}
        actions={canManage && id !== meId ? <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setAssign(true)}>Assign courses</Button> : undefined} />

      <section className="mb-6 border-2 border-steel-900 bg-white p-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-end">
          <Field label="Pathway they're working towards">
            <Select value={tierId ?? ''} disabled={!canSetTier} onChange={(e) => setTier(e.target.value)}>
              <option value="">Not set</option>
              {[...data.cat.tiers].sort((a, b) => a.sort_order - b.sort_order).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          {tierId && <div><p className="mb-1 text-sm font-semibold text-steel-800">{p.done} of {p.total} core courses completed</p><ProgressBar pct={p.pct} /></div>}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Stat label="In progress" value={p.inProgress} />
          <Stat label="Overdue" value={p.overdue} tone={p.overdue ? 'red' : undefined} />
          <Stat label="To verify" value={p.awaiting} tone={p.awaiting ? 'amber' : undefined} />
        </div>
      </section>

      {!live.length ? <EmptyState icon={<GraduationCap className="h-10 w-10" />} title="No courses yet" /> : <ul className="space-y-2">{live.map(card)}</ul>}
      {withdrawn.length > 0 && (
        <details className="mt-4">
          <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-bold text-steel-700">Withdrawn ({withdrawn.length})</summary>
          <ul className="space-y-2">{withdrawn.map(card)}</ul>
        </details>
      )}
      {assign && <AssignModal cat={data.cat} people={data.people} candidates={[id]} initialPeople={[id]} onClose={() => setAssign(false)} onDone={() => { setAssign(false); reload(); }} />}
    </div>
  );
}
