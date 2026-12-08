import { clsx } from 'clsx';
import { BookOpenCheck, Check, GraduationCap, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CourseMeta, EnrolmentCard, OpenCourse, ProgressBar, RequirementTag, Stat } from '../components/development/DevParts';
import { GrowWithBcs, TrainingRequest } from '../components/development/GrowWithBcs';
import { TrainingSwitch } from '../components/layout/TrainingSwitch';
import { Badge, Button, EmptyState, ErrorBanner, Input, PageHeader, Select, Spinner, Tabs } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { DEV_STATUS, DURATION, type DurationFilter, foundationLinks, isOverdue, matchesDuration, progressFor, targetTier, tierLinks } from '../lib/development';
import { teamOf } from '../lib/org';
import type { DevCatalogue, DevCourse, DevEnrolment, DevEnrolmentEvent, DevStatus, DirectoryEntry } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import { DevelopmentCatalogueTab } from './DevelopmentCatalogue';
import { DevelopmentTeamTab } from './DevelopmentTeam';

export type DevTab = 'my' | 'browse' | 'team' | 'all' | 'catalogue';

export interface DevData {
  cat: DevCatalogue;
  enrolments: DevEnrolment[];
  people: DirectoryEntry[];
  targets: Record<string, string | null>;
  /** events for the signed-in person's own enrolments */
  events: DevEnrolmentEvent[];
}

export async function loadDevData(meId: string): Promise<DevData> {
  const [cat, enrolments, people, targets] = await Promise.all([api.getDevCatalogue(), api.listDevEnrolments(), api.listDirectory(), api.listDevTargets()]);
  const events = await api.listDevEvents(enrolments.filter((e) => e.profile_id === meId).map((e) => e.id));
  return { cat, enrolments, people, targets, events };
}

/** People › Development: leadership pathways. Courses run on the provider's site; the app only links to them.
 *  `tool` is the cut-down version that sits inside the SharePoint Leadership page (My Development and Browse only). */
export default function DevelopmentPage({ tool = false }: { tool?: boolean }) {
  const { tab = 'my' } = useParams();
  const nav = useNavigate();
  const base = tool ? '/development-tool' : '/development';
  const { profile, level } = useAuth();
  const meId = profile?.id ?? '';
  const { data, loading, error, reload } = useAsync(() => loadDevData(meId), [meId]);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load Development'} onRetry={reload} />;

  const lv = level('development');
  const team = teamOf(data.people.filter((p) => p.is_active !== false), meId);
  const showTeam = !tool && lv >= 3 && team.length > 0;
  const admin = !tool && lv >= 4;
  // Training requests (licences, VOCs, tickets) are put in by supervisors on the intranet.
  const supervisor = lv >= 3 || level('training') >= 3;
  const awaiting = (ids: string[]) => data.enrolments.filter((e) => e.status === 'submitted' && ids.includes(e.profile_id) && e.profile_id !== meId).length;
  const tabs: { key: DevTab; label: string; count?: number }[] = [
    { key: 'my', label: 'My Development' },
    { key: 'browse', label: 'Browse courses' },
    ...(showTeam ? [{ key: 'team' as const, label: 'My Team', count: awaiting(team) || undefined }] : []),
    ...(admin ? [{ key: 'all' as const, label: 'Everyone', count: awaiting(data.people.map((p) => p.id)) || undefined }, { key: 'catalogue' as const, label: 'Catalogue' }] : []),
  ];
  const current = (tabs.some((t) => t.key === tab) ? tab : 'my') as DevTab;

  return (
    <div>
      {tool ? (
        <h1 className="mb-4 font-display text-3xl uppercase leading-none text-steel-900">My development</h1>
      ) : <>
        <TrainingSwitch />
        <PageHeader eyebrow="People" title="Development"
          subtitle="Leadership pathways from Leading Hand to Superintendent. Courses are free to study online; the app links you to each one and keeps your record." />
      </>}
      <Tabs tabs={tabs} value={current} onChange={(k) => nav(k === 'my' ? base : `${base}/${k}`)} />
      {current === 'my' && <MyTab data={data} meId={meId} canEnrol={lv >= 2} supervisor={supervisor} reload={reload} onBrowse={() => nav(`${base}/browse`)} />}
      {current === 'browse' && <BrowseTab data={data} meId={meId} canEnrol={lv >= 2} reload={reload} />}
      {current === 'team' && <div className="space-y-6"><TrainingRequest supervisor /><DevelopmentTeamTab data={data} meId={meId} scope="team" ids={team} reload={reload} /></div>}
      {current === 'all' && <DevelopmentTeamTab data={data} meId={meId} scope="all" ids={data.people.filter((p) => p.is_active !== false).map((p) => p.id)} reload={reload} />}
      {current === 'catalogue' && <DevelopmentCatalogueTab cat={data.cat} enrolments={data.enrolments} reload={reload} />}
    </div>
  );
}

const GROUPS: { key: string; title: string; match: (e: DevEnrolment) => boolean }[] = [
  { key: 'overdue', title: 'Overdue', match: (e) => isOverdue(e) },
  { key: 'in_progress', title: 'In progress', match: (e) => e.status === 'in_progress' && !isOverdue(e) },
  { key: 'not_started', title: 'Not started', match: (e) => e.status === 'not_started' && !isOverdue(e) },
  { key: 'submitted', title: 'Awaiting verification', match: (e) => e.status === 'submitted' },
  { key: 'completed', title: 'Completed', match: (e) => e.status === 'completed' },
];

function MyTab({ data, meId, canEnrol, supervisor, reload, onBrowse }: { data: DevData; meId: string; canEnrol: boolean; supervisor: boolean; reload: () => void; onBrowse: () => void }) {
  const mine = data.enrolments.filter((e) => e.profile_id === meId);
  const live = mine.filter((e) => e.status !== 'withdrawn');
  const tierId = targetTier(data.targets, mine, meId);
  const tier = data.cat.tiers.find((t) => t.id === tierId) ?? null;
  const p = progressFor(data.cat, mine, tierId);
  const withdrawn = mine.filter((e) => e.status === 'withdrawn');
  const card = (e: DevEnrolment) => (
    <EnrolmentCard key={e.id} e={e} cat={data.cat} people={data.people} events={data.events} viewer="self" canManage={false} isAdmin={false} meId={meId} onChanged={reload} />
  );

  return (
    <div className="space-y-6">
      <section className="border-2 border-steel-900 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-steel-600">My pathway</p>
            <h2 className="mt-1 text-2xl text-steel-900">{tier ? tier.name : 'No pathway yet'}</h2>
            <p className="mt-1 max-w-2xl text-sm text-steel-700">
              {tier ? tier.description : 'Your manager sets your pathway, or you can browse the courses and enrol yourself.'}
            </p>
          </div>
          {canEnrol && <Button variant="secondary" icon={<Search className="h-4 w-4" />} onClick={onBrowse}>Browse courses</Button>}
        </div>
        {tier && (
          <div className="mt-4">
            <p className="mb-1 text-sm font-semibold text-steel-800">{p.done} of {p.total} core courses completed</p>
            <ProgressBar pct={p.pct} />
          </div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="In progress" value={p.inProgress} />
          <Stat label="Overdue" value={p.overdue} tone={p.overdue ? 'red' : undefined} />
          <Stat label="Awaiting verification" value={p.awaiting} tone={p.awaiting ? 'amber' : undefined} />
          <Stat label="Completed" value={live.filter((e) => e.status === 'completed').length} />
        </div>
        {tier && <PathwayChecklist data={data} tierId={tier.id} mine={live} />}
      </section>

      {!live.length && (
        <EmptyState icon={<GraduationCap className="h-10 w-10" />} title="No courses yet"
          body="Browse the pathways and enrol yourself, or wait for your manager to assign courses."
          action={canEnrol ? <Button icon={<Search className="h-4 w-4" />} onClick={onBrowse}>Browse courses</Button> : undefined} />
      )}

      {GROUPS.map((g) => {
        const rows = live.filter(g.match).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || b.updated_at.localeCompare(a.updated_at));
        if (!rows.length) return null;
        return (
          <section key={g.key}>
            <h2 className={clsx('mb-2 flex items-center gap-2 text-lg', g.key === 'overdue' ? 'text-red-700' : 'text-steel-900')}>{g.title}<span className="text-sm font-bold text-steel-500">{rows.length}</span></h2>
            <ul className="space-y-2">{rows.map(card)}</ul>
          </section>
        );
      })}
      {withdrawn.length > 0 && (
        <details>
          <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-bold text-steel-700">Withdrawn ({withdrawn.length})</summary>
          <ul className="space-y-2">{withdrawn.map(card)}</ul>
        </details>
      )}
      <TrainingRequest supervisor={supervisor} />
      <GrowWithBcs />
    </div>
  );
}

/** Core courses on the person's pathway with a tick for each one completed, plus foundation courses still to do. */
function PathwayChecklist({ data, tierId, mine }: { data: DevData; tierId: string; mine: DevEnrolment[] }) {
  const tier = data.cat.tiers.find((t) => t.id === tierId)!;
  const core = tierLinks(data.cat, tierId).filter((x) => x.requirement === 'core');
  const status = (cid: string) => mine.find((e) => e.course_id === cid)?.status;
  const foundation = foundationLinks(data.cat, tier).filter((f) => status(f.course_id) !== 'completed');
  const row = (cid: string, title: string, extra?: string) => {
    const s = status(cid);
    return (
      <li key={cid} className="flex items-start gap-2 py-1 text-sm">
        <span className={clsx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border-2', s === 'completed' ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-300')}>
          {s === 'completed' && <Check className="h-3.5 w-3.5" />}
        </span>
        <span className={clsx('flex-1', s === 'completed' ? 'text-steel-600' : 'text-steel-900')}>{title}{extra && <span className="text-steel-500"> · {extra}</span>}</span>
        {s && s !== 'completed' && <span className="whitespace-nowrap text-xs font-bold uppercase tracking-wider text-steel-500">{DEV_STATUS[s].label}</span>}
        {!s && <span className="whitespace-nowrap text-xs font-bold uppercase tracking-wider text-steel-400">Not enrolled</span>}
      </li>
    );
  };
  return (
    <details className="mt-4 border-t border-steel-200 pt-2" open={core.length <= 12}>
      <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-bold text-steel-800">Core courses on the {tier.name} pathway</summary>
      <ul className="grid gap-x-6 sm:grid-cols-2">{core.map((x) => row(x.course_id, x.course.title))}</ul>
      {foundation.length > 0 && <>
        <p className="mt-3 text-xs font-bold uppercase tracking-wider text-steel-600">Foundation (recommended if not yet complete)</p>
        <ul className="grid gap-x-6 sm:grid-cols-2">{foundation.map((f) => row(f.course_id, f.course.title, f.fromTier.name))}</ul>
      </>}
    </details>
  );
}

function BrowseTab({ data, meId, canEnrol, reload }: { data: DevData; meId: string; canEnrol: boolean; reload: () => void }) {
  const toast = useToast();
  const [tier, setTier] = useState<string>('');
  const [focus, setFocus] = useState('');
  const [req, setReq] = useState<'' | 'core' | 'elective'>('');
  const [dur, setDur] = useState<DurationFilter>('any');
  const [diploma, setDiploma] = useState<'' | 'yes' | 'no'>('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const mine = data.enrolments.filter((e) => e.profile_id === meId && e.status !== 'withdrawn');
  const statusOf = (cid: string): DevStatus | undefined => mine.find((e) => e.course_id === cid)?.status;
  const tiers = [...data.cat.tiers].sort((a, b) => a.sort_order - b.sort_order).filter((t) => !tier || t.id === tier);
  const myTier = data.cat.tiers.find((t) => t.id === targetTier(data.targets, data.enrolments.filter((e) => e.profile_id === meId), meId));
  const matches = (c: DevCourse, requirement: 'core' | 'elective') =>
    (!focus || c.focus_area_id === focus) && (!req || req === requirement) && matchesDuration(c, dur)
    && (!diploma || (diploma === 'yes') === c.is_diploma) && (!q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()));
  const usedFocus = useMemo(() => data.cat.focusAreas.filter((f) => data.cat.courses.some((c) => c.is_active && c.focus_area_id === f.id)), [data.cat]);

  const enrol = async (c: DevCourse) => {
    setBusy(c.id);
    try { await api.devEnrolSelf(c.id); toast(`Enrolled in ${c.title}`); reload(); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(null); }
  };
  let shown = 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <label className="relative">
          <span className="sr-only">Search courses</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
          <Input className="pl-9" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select aria-label="Pathway" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">All pathways</option>
          {[...data.cat.tiers].sort((a, b) => a.sort_order - b.sort_order).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select aria-label="Focus area" value={focus} onChange={(e) => setFocus(e.target.value)}>
          <option value="">All focus areas</option>
          {usedFocus.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </Select>
        <Select aria-label="Core or elective" value={req} onChange={(e) => setReq(e.target.value as typeof req)}>
          <option value="">Core and elective</option><option value="core">Core only</option><option value="elective">Electives only</option>
        </Select>
        <Select aria-label="Length" value={dur} onChange={(e) => setDur(e.target.value as DurationFilter)}>
          {(Object.keys(DURATION) as DurationFilter[]).map((k) => <option key={k} value={k}>{DURATION[k]}</option>)}
        </Select>
        <Select aria-label="Diplomas" value={diploma} onChange={(e) => setDiploma(e.target.value as typeof diploma)}>
          <option value="">Diplomas and short courses</option><option value="yes">Diplomas only</option><option value="no">No diplomas</option>
        </Select>
      </div>

      {tiers.map((t) => {
        const links = tierLinks(data.cat, t.id).filter((x) => matches(x.course, x.requirement));
        const foundation = foundationLinks(data.cat, t).filter((f) => statusOf(f.course_id) !== 'completed' && matches(f.course, 'core') && !req);
        shown += links.length;
        if (!links.length && !foundation.length) return null;
        return (
          <section key={t.id}>
            <div className="mb-3 border-b-2 border-steel-900 pb-2">
              <h2 className="flex flex-wrap items-center gap-2 text-xl text-steel-900">{t.name}{myTier?.id === t.id && <Badge color="slate">Your pathway</Badge>}</h2>
              {t.description && <p className="mt-0.5 text-sm text-steel-600">{t.description}</p>}
            </div>
            <ul className="grid gap-2 md:grid-cols-2">
              {links.map((x) => <CourseCard key={x.id} course={x.course} core={x.requirement === 'core'} status={statusOf(x.course_id)} data={data}
                canEnrol={canEnrol} busy={busy === x.course_id} onEnrol={() => enrol(x.course)} />)}
            </ul>
            {foundation.length > 0 && (
              <details className="mt-3">
                <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-bold text-steel-700">Foundation (recommended if not yet complete) · {foundation.length}</summary>
                <ul className="grid gap-2 md:grid-cols-2">
                  {foundation.map((f) => <CourseCard key={`f-${f.id}`} course={f.course} core foundationOf={f.fromTier.name} status={statusOf(f.course_id)} data={data}
                    canEnrol={canEnrol} busy={busy === f.course_id} onEnrol={() => enrol(f.course)} />)}
                </ul>
              </details>
            )}
          </section>
        );
      })}
      {shown === 0 && <EmptyState icon={<BookOpenCheck className="h-10 w-10" />} title="No courses match those filters" />}
      <p className="border-t border-steel-200 pt-3 text-xs text-steel-500">
        Courses are run by Alison and are free. When you pass (80% on each assessment), send the free proof of completion from your Alison account; you don't need to buy a certificate.
        These courses build leadership skills. They don't replace WA safety tickets, licences or site inductions.
      </p>
    </div>
  );
}

function CourseCard({ course, core, status, data, canEnrol, busy, onEnrol, foundationOf }: {
  course: DevCourse; core: boolean; status?: DevStatus; data: DevData; canEnrol: boolean; busy: boolean; onEnrol: () => void; foundationOf?: string;
}) {
  return (
    <li className="flex flex-col border border-steel-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <RequirementTag core={core} />
        {course.is_diploma && <span className="border border-steel-300 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-steel-600">Diploma</span>}
        {foundationOf && <span className="text-[11px] font-bold uppercase tracking-wider text-steel-500">From {foundationOf}</span>}
      </div>
      <p className="mt-1.5 text-[16px] font-bold leading-snug text-steel-900">{course.title}</p>
      <CourseMeta course={course} cat={data.cat} />
      <div className="mt-3 flex flex-1 flex-wrap items-end gap-2">
        {status
          ? <Badge color={DEV_STATUS[status].color}>{status === 'completed' ? 'Completed' : `Enrolled · ${DEV_STATUS[status].label}`}</Badge>
          : canEnrol && <Button size="sm" loading={busy} icon={<Plus className="h-4 w-4" />} onClick={onEnrol}>Enrol myself</Button>}
        <OpenCourse course={course} variant="ghost" />
      </div>
    </li>
  );
}
