import { clsx } from 'clsx';
import { AlertTriangle, ArrowRight, ChevronDown, ClipboardCheck, ClipboardList, Search, ShieldAlert, ShieldCheck, Target } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SafetyDashboard } from '../components/dashboard/SafetyDashboard';
import { usesSimpleMenu } from '../components/layout/nav';
import { Combobox, EmptyState, ErrorBanner, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import { addDays, formatDate, perthToday } from '../lib/labels';
import { projectOptions } from '../lib/masterData';
import type { FormTemplate, RecordRow, WorkflowModule } from '../lib/types';
import { useAsync } from '../lib/useAsync';
import { RecordChips, StatusBadge } from './ModulePage';

const SAFETY_MODULES: WorkflowModule[] = ['safety_event', 'field_leadership', 'audit', 'risk_assessment'];

/** What a record is, for the register's Type column and filter. */
function typeOf(r: Pick<RecordRow, 'module' | 'summary'>) {
  const k = r.summary?.form_kind as string | undefined;
  if (k === 'hazard') return 'Hazard';
  if (k === 'ccv') return 'CCV';
  if (r.module === 'safety_event') return 'Incident';
  if (r.module === 'field_leadership') return 'Field leadership';
  if (r.module === 'audit') return 'Inspection';
  return 'Risk assessment';
}
const TYPES = ['Incident', 'Hazard', 'CCV', 'Field leadership', 'Inspection', 'Risk assessment'];

interface Launch { key: string; title: string; body: string; icon: typeof ShieldAlert; templates: FormTemplate[] }

/** Safety: start any safety form from one place, and see every safety record in one register. */
export default function SafetyHubPage() {
  const { can, profile, role, isLeader, level } = useAuth();
  // Safety performance (moved here from Home) is for leaders and people who manage others.
  const showPerformance = isLeader || level('action') >= 3 || level('people') >= 3;
  const [perfOpen, setPerfOpen] = useState(true);
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [picking, setPicking] = useState<Launch | null>(null);
  const [launcher, setLauncher] = useState(false);
  const [type, setType] = useState(params.get('type') ?? '');
  const [state, setState] = useState<'open' | 'all'>('open');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [period, setPeriod] = useState<'30' | '90' | '365' | ''>('90');
  const [q, setQ] = useState('');

  const { data, loading, error, reload } = useAsync(async () => {
    const [templates, records, pipelines, projects, people] = await Promise.all([
      api.listTemplates(), api.listRecords(), api.listPipelines(), api.listProjects(), api.listDirectory().catch(() => []),
    ]);
    return { templates: templates.filter((t) => t.status === 'published' && t.current_version_id), records: records.filter((r) => SAFETY_MODULES.includes(r.module)), pipelines, projects, people };
  }, []);

  const launches = useMemo<Launch[]>(() => {
    if (!data) return [];
    const kind = (t: FormTemplate) => t.draft_schema?.settings?.kind;
    const of = (m: WorkflowModule, pred: (t: FormTemplate) => boolean = () => true) => (can(m, 2) ? data.templates.filter((t) => t.category === m && pred(t)) : []);
    return [
      { key: 'incident', title: 'Report an incident', body: 'Injury, near miss, damage or environmental', icon: ShieldAlert, templates: of('safety_event', (t) => kind(t) !== 'hazard') },
      { key: 'hazard', title: 'Report a hazard', body: 'Something that could hurt someone', icon: AlertTriangle, templates: of('safety_event', (t) => kind(t) === 'hazard') },
      { key: 'ccv', title: 'Critical control verification', body: 'Check the critical controls for a critical risk', icon: ShieldCheck, templates: of('field_leadership', (t) => kind(t) === 'ccv') },
      { key: 'leadership', title: 'Field leadership', body: 'Safety walk, toolbox talk or conversation', icon: Target, templates: of('field_leadership', (t) => kind(t) !== 'ccv') },
      { key: 'inspection', title: 'Inspection', body: 'Site or workplace inspection', icon: ClipboardCheck, templates: of('audit') },
      { key: 'risk', title: 'Take 5 / risk assessment', body: 'Step back before starting a task', icon: ClipboardList, templates: of('risk_assessment') },
    ].filter((l) => l.templates.length);
  }, [data, can]);

  // Take 5, hazard and incident forms open in the linked Safety screens.
  const start = (t: FormTemplate) => {
    const k = t.draft_schema?.settings?.kind;
    nav(k === 'take5' || k === 'hazard' || k === 'incident' ? `/safety-tool/new/${k}` : `/records/new?template=${t.id}`);
  };
  const go = (l: Launch) => {
    if (l.templates.length === 1) start(l.templates[0]!);
    else setPicking(l);
  };

  useEffect(() => {
    if (params.get('new') === '1' && data) {
      params.delete('new');
      setParams(params, { replace: true });
      setLauncher(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Home links to #performance: scroll there once the page has loaded.
  const { hash } = useLocation();
  useEffect(() => {
    if (data && hash === '#performance') document.getElementById('performance')?.scrollIntoView({ block: 'start' });
  }, [data, hash]);

  const terminal = (m: string, st: string) => !!data?.pipelines.find((p) => p.module === m)?.statuses.find((s) => s.key === st)?.is_terminal;
  const from = period ? addDays(perthToday(), -Number(period)) : '';
  const rows = useMemo(() => (data?.records ?? []).filter((r) => {
    if (type && typeOf(r) !== type) return false;
    if (state === 'open' && (r.status === 'draft' || terminal(r.module, r.status))) return false;
    if (projectId && r.project_id !== projectId) return false;
    if (from && (r.record_date ?? r.created_at.slice(0, 10)) < from) return false;
    const s = q.trim().toLowerCase();
    return !s || [r.reference, r.title, JSON.stringify(r.summary)].some((x) => x?.toLowerCase().includes(s));
  }).sort((a, b) => (b.record_date ?? b.created_at).localeCompare(a.record_date ?? a.created_at)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, type, state, projectId, from, q]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load safety records'} onRetry={reload} />;
  const person = (id: string) => data.people.find((p) => p.id === id)?.full_name ?? (id === profile?.id ? profile?.full_name : 'Team member');
  const projectName = (id: string | null) => data.projects.find((p) => p.id === id)?.name;
  const statuses = (m: string) => data.pipelines.find((p) => p.module === m)?.statuses;

  const LaunchGrid = ({ onPick }: { onPick: (l: Launch) => void }) => (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {launches.map((l, i) => (
        <button key={l.key} type="button" onClick={() => onPick(l)}
          className={clsx('flex min-h-[88px] items-center gap-4 border-2 p-4 text-left transition-colors',
            i === 0 ? 'border-steel-900 bg-steel-900 text-white hover:bg-steel-700' : 'border-steel-200 bg-white hover:border-steel-900')}>
          <l.icon className="h-8 w-8 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{l.title}</span>
            <span className={clsx('block text-sm', i === 0 ? 'text-steel-300' : 'text-steel-600')}>{l.body}</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 opacity-60" />
        </button>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader eyebrow="Safety" title={role && usesSimpleMenu(role) ? 'Report & Safety' : 'Safety overview'}
        subtitle="Report something or record a check, then follow it through in one register. Follow-up actions land on Home." />

      {launches.length > 0 && (
        <section aria-labelledby="launch" className="mb-7">
          <h2 id="launch" className="mb-3 text-xl uppercase text-steel-800">Report or record something</h2>
          <LaunchGrid onPick={go} />
        </section>
      )}

      {showPerformance && (
        <section id="performance" aria-labelledby="perf" className="mb-7 scroll-mt-20">
          <button type="button" onClick={() => setPerfOpen((o) => !o)} aria-expanded={perfOpen}
            className="mb-3 flex min-h-[44px] items-center gap-2 text-xl uppercase text-steel-800">
            <span id="perf">Safety performance</span>
            <ChevronDown className={clsx('h-5 w-5 transition-transform', !perfOpen && '-rotate-90')} />
          </button>
          {perfOpen && <SafetyDashboard />}
        </section>
      )}

      <section aria-labelledby="register">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 id="register" className="text-xl uppercase text-steel-800">Register</h2>
          <div className="flex gap-1">
            {(['open', 'all'] as const).map((k) => (
              <button key={k} onClick={() => setState(k)} aria-pressed={state === k}
                className={clsx('min-h-[44px] border-2 px-3 text-sm font-semibold', state === k ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white')}>
                {k === 'open' ? 'Open' : 'All'}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-steel-500" />
            <Input aria-label="Search safety records" className="pl-10" placeholder="Reference or details" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Combobox aria-label="Project" clearable placeholder="All projects" value={projectId} onChange={setProjectId} options={projectOptions(data, { openOnly: false })} />
          <Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 12 months</option>
            <option value="">Any time</option>
          </Select>
        </div>

        {!rows.length ? (
          <EmptyState icon={<ClipboardList className="h-10 w-10" />} title="Nothing matches" body="Try another type, project or period." />
        ) : (
          <div className="card overflow-hidden">
            {/* Table on wide screens, list on phones */}
            <table className="hidden w-full text-left text-sm lg:table">
              <thead className="border-b-2 border-steel-200 bg-steel-50 text-xs uppercase tracking-wider text-steel-600">
                <tr><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Title</th><th className="px-4 py-3">Project</th><th className="px-4 py-3">By</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-steel-100">
                {rows.slice(0, 200).map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-steel-50" onClick={() => nav(`/records/${r.id}`)}>
                    <td className="px-4 py-3"><Link to={`/records/${r.id}`} className="font-mono text-xs font-bold text-steel-900 underline-offset-2 hover:underline">{r.reference}</Link></td>
                    <td className="px-4 py-3 font-semibold">{typeOf(r)}</td>
                    <td className="max-w-[18rem] px-4 py-3"><span className="block truncate">{r.title}</span><span className="mt-1 flex flex-wrap gap-1"><RecordChips r={r} /></span></td>
                    <td className="px-4 py-3 text-steel-600">{projectName(r.project_id) ?? '—'}</td>
                    <td className="px-4 py-3 text-steel-600">{person(r.submitted_by)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-steel-600">{formatDate(r.record_date ?? r.created_at)}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} statuses={statuses(r.module)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-steel-100 lg:hidden">
              {rows.slice(0, 200).map((r) => (
                <li key={r.id}>
                  <Link to={`/records/${r.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-steel-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold">{r.reference}</span>
                        <span className="text-xs font-bold uppercase tracking-wider text-steel-500">{typeOf(r)}</span>
                        <StatusBadge status={r.status} statuses={statuses(r.module)} />
                      </div>
                      <p className="mt-1 truncate font-bold">{r.title}</p>
                      <p className="truncate text-xs text-steel-500">{[projectName(r.project_id), person(r.submitted_by), formatDate(r.record_date ?? r.created_at)].filter(Boolean).join(' · ')}</p>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-steel-500" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-2 text-xs text-steel-500">{rows.length} record{rows.length === 1 ? '' : 's'}{rows.length > 200 ? ' (showing the newest 200)' : ''}. Investigations are under Safety › Investigations.</p>
      </section>

      <Modal open={launcher} onClose={() => setLauncher(false)} title="Report or record something" wide>
        {launches.length ? <LaunchGrid onPick={(l) => { setLauncher(false); go(l); }} /> : <p className="text-sm text-steel-600">No safety forms are published for you yet.</p>}
      </Modal>

      <Modal open={!!picking} onClose={() => setPicking(null)} title={picking?.title ?? ''}>
        <p className="mb-3 text-sm text-steel-600">{picking?.key === 'ccv' ? 'Choose the critical risk you are verifying:' : 'Choose a form:'}</p>
        <div className="space-y-2">
          {picking?.templates.map((t) => (
            <button key={t.id} onClick={() => start(t)}
              className="flex min-h-[56px] w-full items-center justify-between gap-3 border-2 border-steel-200 bg-white px-4 py-2 text-left hover:border-steel-900">
              <span>
                <span className="block font-bold">{t.name}</span>
                {t.draft_schema?.settings?.criticalRisk && <span className="block font-mono text-xs text-steel-500">{t.draft_schema.settings.criticalRisk}</span>}
                {!t.draft_schema?.settings?.criticalRisk && t.description && <span className="block text-xs text-steel-500">{t.description}</span>}
              </span>
              <ArrowRight className="h-5 w-5 text-steel-500" />
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
