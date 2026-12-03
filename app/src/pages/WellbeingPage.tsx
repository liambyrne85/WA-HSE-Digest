import { clsx } from 'clsx';
import {
  Archive, ArrowRight, BookOpen, CalendarDays, CheckCircle2, ExternalLink, FileJson, FileText, HeartPulse, Lock, MapPin, MessageCircle, Pencil, Phone, Plus, Upload, Users, Video, XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorBanner, Field, Input, Modal, PageHeader, Spinner, Tabs, Textarea } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { TZ, formatDate, perthToday } from '../lib/labels';
import type { WellbeingCheckin, WellbeingCheckinInput, WellbeingResource } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import { ImportPackModal, packSessions } from './WellbeingPackPage';

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const monthLabel = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });

function OpenFile({ path, label }: { path: string; label: string }) {
  const toast = useToast();
  return (
    <Button size="sm" variant="secondary" icon={<FileText className="h-4 w-4" />} onClick={async () => {
      try { window.open(await api.fileUrl(path), '_blank', 'noopener'); } catch (e) { toast(errMsg(e), 'error'); }
    }}>{label}</Button>
  );
}

function Scale({ label, value, onChange, low, high }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string }) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)}
            className={clsx('min-h-[48px] border-2 text-lg font-bold', value === n ? 'border-ocean bg-ocean text-white' : 'border-steel-200 bg-white hover:border-ocean-mid')}>{n}</button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-steel-500"><span>{low}</span><span>{high}</span></div>
    </div>
  );
}

function CheckIn({ today, onDone }: { today: WellbeingCheckin | undefined; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<WellbeingCheckinInput>>({});
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<WellbeingCheckinInput>) => setF((x) => ({ ...x, ...p }));

  if (today && !again) {
    return (
      <Card title="Today's check-in">
        <div className="flex items-start gap-3">
          {today.fit_for_work ? <CheckCircle2 className="h-8 w-8 shrink-0 text-ocean" /> : <XCircle className="h-8 w-8 shrink-0 text-red-600" />}
          <div className="flex-1">
            <p className="text-lg font-bold">{today.fit_for_work ? 'Fit for work' : 'Not fit for work'}</p>
            {!today.fit_for_work && (
              <p className="mt-1 text-sm text-steel-700">Your manager and the safety team have been told you are not fit for work today, so they can contact you before you start. They see your name only, not your answers.</p>
            )}
            <p className="mt-1 text-xs text-steel-500">Checked in {when(today.created_at)}</p>
          </div>
        </div>
        <Button className="mt-4" variant="secondary" onClick={() => { setAgain(true); setF({}); }}>Check in again</Button>
      </Card>
    );
  }

  const submit = async () => {
    if (f.fit_for_work === undefined) { toast('Say whether you are fit for work today', 'error'); return; }
    setBusy(true);
    try {
      await api.submitCheckin({
        fit_for_work: f.fit_for_work, fatigue: f.fatigue ?? null, workload: f.workload ?? null, mood: f.mood ?? null,
        sleep_hours: f.sleep_hours ?? null, note: f.note?.trim() || null, project_id: null,
      });
      toast(f.fit_for_work ? 'Checked in. Have a safe shift.' : 'Checked in. Your manager will contact you.');
      setAgain(false);
      onDone();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Card title="Fit for work check-in">
      <p className="mb-4 flex items-start gap-2 text-sm text-steel-600"><Lock className="mt-0.5 h-4 w-4 shrink-0" />Only you see your answers. If you say you are not fit for work, your manager and the safety team get your name only, so they can call you.</p>
      <span className="label">Are you fit for work today?</span>
      <div className="mb-5 grid grid-cols-2 gap-2">
        {([[true, 'Yes, fit for work'], [false, 'No, not today']] as const).map(([v, l]) => (
          <button key={String(v)} type="button" aria-pressed={f.fit_for_work === v} onClick={() => set({ fit_for_work: v })}
            className={clsx('min-h-[64px] border-2 text-base font-bold uppercase',
              f.fit_for_work === v ? (v ? 'border-ocean bg-ocean text-white' : 'border-red-600 bg-red-600 text-white') : 'border-steel-200 bg-white hover:border-ocean-mid')}>{l}</button>
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Scale label="How tired are you?" value={f.fatigue ?? null} onChange={(v) => set({ fatigue: v })} low="1 Fresh" high="5 Exhausted" />
        <Scale label="How are you feeling?" value={f.mood ?? null} onChange={(v) => set({ mood: v })} low="1 Low" high="5 Great" />
        <Scale label="Workload" value={f.workload ?? null} onChange={(v) => set({ workload: v })} low="1 Light" high="5 Too much" />
        <Field label="Hours of sleep last night">
          <Input type="number" inputMode="decimal" min={0} max={24} step={0.5} value={f.sleep_hours ?? ''} onChange={(e) => set({ sleep_hours: e.target.value === '' ? null : Number(e.target.value) })} />
        </Field>
      </div>
      <div className="mt-5">
        <Field label="Anything you want to note for yourself"><Textarea className="min-h-[64px]" maxLength={1000} value={f.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
      </div>
      {(f.fatigue ?? 0) >= 4 || (f.sleep_hours !== null && f.sleep_hours !== undefined && f.sleep_hours < 5) ? (
        <p className="mb-3 border-l-4 border-amber-400 bg-amber-50 p-3 text-sm text-steel-900">Fatigue is a hazard. If you are too tired to work safely, say No above and talk to your supervisor before you start.</p>
      ) : null}
      <div className="flex gap-2">
        <Button size="lg" loading={busy} onClick={submit}>Submit check-in</Button>
        {today && <Button size="lg" variant="ghost" onClick={() => setAgain(false)}>Cancel</Button>}
      </div>
    </Card>
  );
}

/** Wellbeing: daily fit-for-work check-in (private), support lines, monthly packs and sessions, and prompts for leaders. */
export default function WellbeingPage() {
  const { can, level } = useAuth();
  const leader = level('wellbeing') >= 3;
  const { data, loading, error, reload } = useAsync(async () => {
    const [checkins, resources, summary] = await Promise.all([
      can('wellbeing', 2) ? api.listMyCheckins() : Promise.resolve([] as WellbeingCheckin[]),
      api.listWellbeingResources(),
      leader ? api.teamWellbeingSummary().catch(() => null) : Promise.resolve(null),
    ]);
    return { checkins, resources: resources.filter((r) => !r.archived_at), summary };
  }, []);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load wellbeing'} onRetry={reload} />;
  const today = perthToday();
  const mineToday = data.checkins.find((c) => c.checkin_date === today);
  const crisis = data.resources.filter((r) => r.kind === 'support' && r.is_crisis);
  const support = data.resources.filter((r) => r.kind === 'support' && !r.is_crisis);
  const packs = data.resources.filter((r) => r.kind === 'pack').sort((a, b) => (b.month ?? '').localeCompare(a.month ?? ''));
  const current = packs.find((p) => p.month && p.month <= `${today.slice(0, 7)}-01`) ?? packs[packs.length - 1];
  const nowIso = new Date().toISOString();
  const sessions = data.resources.filter((r) => r.kind === 'session' && (!r.starts_at || r.starts_at >= nowIso)).sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));

  return (
    <div>
      <div className="mb-5 flex flex-col gap-4 bg-ocean px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-ocean-tint">Wellbeing</p>
          <h1 className="text-[1.875rem] text-white sm:text-4xl">How are you going?</h1>
          <p className="mt-1 max-w-2xl text-sm text-ocean-tint">Check in before your shift, and find support for you and your mates. All the services listed are external and confidential.</p>
        </div>
        {level('wellbeing') >= 4 && <Link to="/wellbeing/manage"><Button variant="onDark" icon={<Pencil className="h-4 w-4" />}>Manage packs and sessions</Button></Link>}
      </div>

      {/* Crisis lines: always first */}
      {crisis.length > 0 && (
        <div className="mb-5 grid gap-2 sm:grid-cols-2">
          {crisis.map((r) => (
            <a key={r.id} href={r.phone ? tel(r.phone) : r.url ?? '#'} className="flex min-h-[64px] items-center gap-3 border-2 border-red-600 bg-white px-4 py-3 hover:bg-red-50">
              <Phone className="h-6 w-6 shrink-0 text-red-600" />
              <span className="flex-1">
                <span className="block font-bold text-steel-900">{r.title}{r.phone ? ` · ${r.phone}` : ''}</span>
                {r.summary && <span className="block text-sm text-steel-600">{r.summary}</span>}
              </span>
            </a>
          ))}
        </div>
      )}

      {/* This month's pack */}
      {current?.content?.main_topic && current.month && (
        <Link to={`/wellbeing/pack/${current.month.slice(0, 7)}`}
          className="mb-5 flex flex-col gap-4 border-l-[6px] border-ocean bg-ocean-tint p-5 hover:bg-white sm:flex-row sm:items-center">
          <BookOpen className="hidden h-10 w-10 shrink-0 text-ocean sm:block" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-ocean">This month's pack · {monthLabel(current.month)}</span>
            <span className="mt-1 block font-display text-2xl uppercase leading-tight text-steel-900">{current.content.main_topic}</span>
            <span className="mt-1 block text-sm text-steel-700">
              {current.content.videos?.length ?? 0} {current.content.videos?.length === 1 ? 'video' : 'videos'} · {packSessions(data.resources, current.month).filter((x) => x.content?.mode === 'online').length} online sessions · {packSessions(data.resources, current.month).filter((x) => x.content?.mode === 'in_person').length} on your R&amp;R
            </span>
          </span>
          <span className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-ocean px-5 text-sm font-bold uppercase tracking-[0.06em] text-white">Open the pack<ArrowRight className="h-4 w-4" /></span>
        </Link>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5">
          {can('wellbeing', 2) && <CheckIn today={mineToday} onDone={reload} />}

          <Card title="Support" padded={false}>
            <ul className="divide-y divide-steel-100">
              {support.map((r) => (
                <li key={r.id} className="border-l-[6px] border-ocean bg-ocean-tint px-4 py-4">
                  <p className="text-lg font-bold">{r.title}</p>
                  {r.summary && <p className="mt-1 text-sm text-steel-700">{r.summary}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.phone && <a href={tel(r.phone)}><Button size="sm" icon={<Phone className="h-4 w-4" />}>Call {r.phone}</Button></a>}
                    {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>Website</Button></a>}
                    {r.file_path && <OpenFile path={r.file_path} label="Information sheet" />}
                  </div>
                </li>
              ))}
              {!support.length && <li className="px-4 py-6 text-sm text-steel-500">No support services listed yet.</li>}
            </ul>
          </Card>

          <Card title="Monthly information packs" padded={false}>
            <ul className="divide-y divide-steel-100">
              {packs.map((r, i) => (
                <li key={r.id} className="px-4 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {r.month && <Badge color={i === 0 ? 'blue' : 'slate'}>{monthLabel(r.month)}</Badge>}
                    <p className="font-bold">{r.content?.main_topic || r.title}</p>
                  </div>
                  {r.summary && <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-steel-700">{r.summary}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.content?.main_topic && r.month && <Link to={`/wellbeing/pack/${r.month.slice(0, 7)}`}><Button size="sm" variant="secondary" icon={<BookOpen className="h-4 w-4" />}>Open the pack</Button></Link>}
                    {r.file_path && <OpenFile path={r.file_path} label="Open the pack" />}
                    {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>Read online</Button></a>}
                  </div>
                </li>
              ))}
              {!packs.length && <li className="px-4 py-6 text-sm text-steel-500">The first monthly pack will appear here.</li>}
            </ul>
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          <Card title="Upcoming sessions" padded={false}>
            <p className="px-4 pt-3 text-sm text-steel-600">Dial in from site, or go along on your R&amp;R.</p>
            <ul className="divide-y divide-steel-100">
              {sessions.map((r) => (
                <li key={r.id} className="px-4 py-4">
                  <p className="font-bold">{r.title}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-steel-700"><CalendarDays className="h-4 w-4" />{r.starts_at ? when(r.starts_at) : 'Date to be confirmed'}</p>
                  {r.location && <p className="mt-0.5 flex items-center gap-1.5 text-sm text-steel-700"><MapPin className="h-4 w-4" />{r.location}</p>}
                  {r.summary && <p className="mt-1 text-sm text-steel-600">{r.summary}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.dial_in && <a href={r.dial_in} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<Video className="h-4 w-4" />}>Dial in</Button></a>}
                    {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="ghost" icon={<ExternalLink className="h-4 w-4" />}>Details</Button></a>}
                  </div>
                </li>
              ))}
              {!sessions.length && <li className="px-4 py-6 text-sm text-steel-500">No sessions booked yet.</li>}
            </ul>
          </Card>

          {leader && (
            <Card title="For leaders">
              {data.summary && data.summary.checked_in_today !== null ? (
                <dl className="mb-4 grid grid-cols-3 gap-2 text-center">
                  <div className="bg-steel-50 p-2"><dt className="text-[11px] font-bold uppercase text-steel-500">Team</dt><dd className="font-display text-2xl">{data.summary.team_size}</dd></div>
                  <div className="bg-steel-50 p-2"><dt className="text-[11px] font-bold uppercase text-steel-500">Checked in today</dt><dd className="font-display text-2xl">{data.summary.checked_in_today}</dd></div>
                  <div className="bg-steel-50 p-2"><dt className="text-[11px] font-bold uppercase text-steel-500">Not fit, 7 days</dt><dd className="font-display text-2xl">{data.summary.not_fit_7_days}</dd></div>
                </dl>
              ) : (
                <p className="mb-4 flex items-start gap-2 text-sm text-steel-600"><Users className="mt-0.5 h-4 w-4 shrink-0" />
                  Team figures show once your team has 5 or more people{data.summary ? ` (you have ${data.summary.team_size})` : ''}, so nobody can be singled out.
                </p>
              )}
              <p className="mb-2 text-sm font-bold">Start the conversation</p>
              <ul className="space-y-2 text-sm text-steel-700">
                {[
                  'Ask how they are going, then ask again. Listen without trying to fix it straight away.',
                  'Notice changes: quieter than usual, short-tempered, tired, or not themselves.',
                  'Long rosters and time away from home add up. Ask how things are at home.',
                  'Point them to MATES in Construction or Lifeline. You do not need to have the answers.',
                  'If someone is in danger, call 000.',
                ].map((t) => <li key={t} className="flex gap-2"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-steel-500" />{t}</li>)}
              </ul>
              <p className="mt-3 flex items-start gap-2 text-xs text-steel-500"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />You never see anyone's check-in answers. If someone says they are not fit for work you are told their name only.</p>
            </Card>
          )}

          {can('wellbeing', 2) && (
            <Card title="My last two weeks" padded={false}>
              <ul className="divide-y divide-steel-100">
                {data.checkins.filter((c) => c.checkin_date >= new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)).map((c) => (
                  <li key={c.id} className="flex min-h-[48px] items-center justify-between gap-2 px-4 py-2 text-sm">
                    <span>{formatDate(c.checkin_date)}</span>
                    <span className="flex flex-wrap items-center justify-end gap-1.5 text-xs text-steel-600">
                      {c.fatigue && <span>Tired {c.fatigue}/5</span>}
                      {c.sleep_hours !== null && <span>· {c.sleep_hours} h sleep</span>}
                      <Badge color={c.fit_for_work ? 'green' : 'red'}>{c.fit_for_work ? 'Fit' : 'Not fit'}</Badge>
                    </span>
                  </li>
                ))}
                {!data.checkins.length && <li className="px-4 py-6 text-sm text-steel-500">No check-ins yet.</li>}
              </ul>
            </Card>
          )}
        </div>
      </div>
      {!data.resources.length && !can('wellbeing', 2) && <EmptyState icon={<HeartPulse className="h-10 w-10" />} title="Nothing here yet" />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Administrator: support services, monthly packs and sessions
// ---------------------------------------------------------------------------
type ManageTab = 'pack' | 'session' | 'support';

export function WellbeingManagePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<ManageTab>('pack');
  const [editing, setEditing] = useState<Partial<WellbeingResource> | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, loading, error, reload } = useAsync(() => api.listWellbeingResources(), []);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load resources'} onRetry={reload} />;
  const list = data.filter((r) => r.kind === tab).sort((a, b) => Number(!!a.archived_at) - Number(!!b.archived_at)
    || (tab === 'pack' ? (b.month ?? '').localeCompare(a.month ?? '') : tab === 'session' ? (a.starts_at ?? '').localeCompare(b.starts_at ?? '') : a.sort_order - b.sort_order));
  const blank: Record<ManageTab, Partial<WellbeingResource>> = {
    pack: { kind: 'pack', month: `${perthToday().slice(0, 7)}-01` },
    session: { kind: 'session' },
    support: { kind: 'support', sort_order: 50 },
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/wellbeing" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-steel-600 hover:text-steel-900">Wellbeing</Link>
      <PageHeader eyebrow="Settings" title="Wellbeing Resources"
        subtitle="Upload the monthly information pack, list sessions people can dial into or attend on R&R, and keep support services current."
        actions={<>
          {tab === 'pack' && <Button icon={<FileJson className="h-5 w-5" />} onClick={() => setImporting(true)}>Import monthly pack</Button>}
          <Button variant={tab === 'pack' ? 'secondary' : 'primary'} icon={<Plus className="h-5 w-5" />} onClick={() => setEditing(blank[tab])}>{tab === 'pack' ? 'Add a PDF pack' : tab === 'session' ? 'Add session' : 'Add support service'}</Button>
        </>} />
      <Tabs<ManageTab> value={tab} onChange={setTab} tabs={[
        { key: 'pack', label: 'Monthly packs', count: data.filter((r) => r.kind === 'pack' && !r.archived_at).length },
        { key: 'session', label: 'Sessions', count: data.filter((r) => r.kind === 'session' && !r.archived_at).length },
        { key: 'support', label: 'Support services', count: data.filter((r) => r.kind === 'support' && !r.archived_at).length },
      ]} />
      <ul className="card mt-4 divide-y divide-steel-100">
        {list.map((r) => (
          <li key={r.id} className={clsx('flex flex-wrap items-center gap-3 px-4 py-3', r.archived_at && 'opacity-50')}>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{r.title}{r.archived_at ? ' (archived)' : ''}</p>
              <p className="truncate text-xs text-steel-500">
                {[r.month && monthLabel(r.month), r.starts_at && when(r.starts_at), r.location, r.phone, r.is_crisis && 'Crisis line', r.file_path && 'File attached'].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(r)}>Edit</Button>
            {!r.archived_at && (
              <Button size="sm" variant="ghost" icon={<Archive className="h-4 w-4" />} onClick={async () => {
                if (!(await confirm({ title: 'Archive', message: `Archive “${r.title}”? People stop seeing it; it stays in the history.`, confirmLabel: 'Archive' }))) return;
                try { await api.saveWellbeingResource({ id: r.id, archived_at: new Date().toISOString() }); toast('Archived'); void reload(); } catch (e) { toast(errMsg(e), 'error'); }
              }}>Archive</Button>
            )}
          </li>
        ))}
        {!list.length && <li className="px-4 py-8 text-center text-sm text-steel-500">Nothing yet.</li>}
      </ul>
      {importing && <ImportPackModal existing={data} onClose={() => { setImporting(false); void reload(); }} />}
      {editing && <ResourceModal r={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </div>
  );
}

function ResourceModal({ r, onClose, onSaved }: { r: Partial<WellbeingResource>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<WellbeingResource>>(r);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<WellbeingResource>) => setF((x) => ({ ...x, ...p }));
  // datetime-local works in local time; store WA time as an ISO string with the +08:00 offset.
  const localStart = f.starts_at ? new Date(new Date(f.starts_at).getTime() + 8 * 3600e3).toISOString().slice(0, 16) : '';
  const save = async () => {
    if (!f.title?.trim()) { toast('Give it a title', 'error'); return; }
    setBusy(true);
    try {
      let row = await api.saveWellbeingResource({ ...f, title: f.title.trim(), url: f.url?.trim() || null, dial_in: f.dial_in?.trim() || null });
      if (file) row = await api.saveWellbeingResource({ id: row.id, file_path: await api.uploadWellbeingFile(row.id, file) });
      toast('Saved');
      onSaved();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open drawer onClose={onClose} title={f.id ? 'Edit' : f.kind === 'pack' ? 'Add monthly pack' : f.kind === 'session' ? 'Add session' : 'Add support service'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button size="lg" loading={busy} onClick={save}>Save and publish</Button></>}>
      <div className="space-y-4">
        <Field label="Title" required><Input value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })}
          placeholder={f.kind === 'pack' ? 'Wellbeing pack: sleep and fatigue on long rosters' : f.kind === 'session' ? 'Dial-in: managing stress on swing' : 'MATES in Construction'} /></Field>
        {f.kind === 'pack' && (
          <Field label="Month"><Input type="month" value={(f.month ?? '').slice(0, 7)} onChange={(e) => set({ month: e.target.value ? `${e.target.value}-01` : null })} /></Field>
        )}
        {f.kind === 'session' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts (WA time)"><Input type="datetime-local" value={localStart} onChange={(e) => set({ starts_at: e.target.value ? `${e.target.value}:00+08:00` : null })} /></Field>
            <Field label="Where"><Input value={f.location ?? ''} onChange={(e) => set({ location: e.target.value || null })} placeholder="Online, or a venue" /></Field>
            <Field label="Dial-in link" hint="Teams or Zoom link, https:// only"><Input value={f.dial_in ?? ''} onChange={(e) => set({ dial_in: e.target.value })} /></Field>
          </div>
        )}
        {f.kind === 'support' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone"><Input type="tel" value={f.phone ?? ''} onChange={(e) => set({ phone: e.target.value || null })} placeholder="1300 642 111" /></Field>
            <Field label="Order on the page"><Input type="number" value={f.sort_order ?? 50} onChange={(e) => set({ sort_order: Number(e.target.value) })} /></Field>
            <div className="sm:col-span-2"><Checkbox label="Crisis line" description="Shown in red at the top of the Wellbeing page" checked={!!f.is_crisis} onChange={(v) => set({ is_crisis: v })} /></div>
          </div>
        )}
        <Field label={f.kind === 'pack' ? 'What is in it this month' : 'Summary'}><Textarea className="min-h-[96px]" value={f.summary ?? ''} onChange={(e) => set({ summary: e.target.value || null })} /></Field>
        <Field label="Web link" hint="https:// only"><Input value={f.url ?? ''} onChange={(e) => set({ url: e.target.value })} /></Field>
        <div>
          <span className="label">{f.kind === 'pack' ? 'Pack file (PDF)' : 'Attachment'}</span>
          <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Button variant="secondary" icon={<Upload className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>{file ? file.name : f.file_path ? 'Replace file' : 'Choose file'}</Button>
        </div>
        {f.kind === 'pack' && <p className="text-xs text-steel-500">Tip: draft the pack with Claude from MATES in Construction and other external material, then upload the PDF here.</p>}
      </div>
    </Modal>
  );
}
