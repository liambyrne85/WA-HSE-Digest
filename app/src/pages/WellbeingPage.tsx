import { clsx } from 'clsx';
import {
  AlertTriangle, Archive, ArrowRight, BarChart3, BookOpen, CalendarDays, CheckCircle2, ClipboardList, ExternalLink, FileJson, FileText, HeartPulse, Lock,
  MapPin, MessageCircle, Pencil, Phone, Plus, Upload, Users, Video,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { WellbeingLockup } from '../components/layout/BrandMark';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorBanner, Field, Input, Modal, PageHeader, Spinner, Tabs, Textarea } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { TZ, formatDate, perthToday } from '../lib/labels';
import type { FatigueResult, WellbeingCheckin, WellbeingCheckinInput, WellbeingResource } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import { D1, D2, D3, D4, D5, D6, RESULT, causeLabel, fatigueResult, monthName, monthStart, pct, toggleChoice } from '../lib/wellbeing';
import { GUIDE, HELP_STEPS, SERVICES, URGENT } from '../lib/wellbeingGuide';
import { ImportPackModal, packSessions } from './WellbeingPackPage';

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const monthLabel = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });

/** Result panel colours: the traffic light from the survey, with a coloured edge so it reads without colour too. */
export const RESULT_PANEL: Record<FatigueResult, string> = {
  green: 'border-green-600 bg-green-50',
  amber: 'border-amber-400 bg-amber-50',
  red: 'border-red-600 bg-red-50',
};

function OpenFile({ path, label }: { path: string; label: string }) {
  const toast = useToast();
  return (
    <Button size="sm" variant="secondary" icon={<FileText className="h-4 w-4" />} onClick={async () => {
      try { window.open(await api.fileUrl(path), '_blank', 'noopener'); } catch (e) { toast(errMsg(e), 'error'); }
    }}>{label}</Button>
  );
}

/** One answer button. Selected = Deep Tide with white text. */
export function Choice({ on, onClick, children, className, role = 'radio' }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string; role?: 'radio' | 'checkbox' }) {
  return (
    <button type="button" role={role} aria-checked={on} onClick={onClick}
      className={clsx('min-h-[48px] border-2 px-3 py-2 text-left text-sm font-semibold',
        on ? 'border-coast-tide bg-coast-tide text-white' : 'border-steel-200 bg-white text-steel-900 hover:border-coast-teal', className)}>
      {children}
    </button>
  );
}

export function Question({ n, q, hint, children }: { n: string; q: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-base font-bold text-steel-900"><span className="mr-1.5 text-coast-teal">{n}</span>{q}</legend>
      {hint && <p className="-mt-1 mb-2 text-sm text-steel-600">{hint}</p>}
      {children}
    </fieldset>
  );
}

function ResultPanel({ result, compact }: { result: FatigueResult; compact?: boolean }) {
  return (
    <div className={clsx('border-l-[6px] p-4', RESULT_PANEL[result])} role="status">
      <p className="flex items-center gap-2 font-display text-xl uppercase text-steel-900">
        {result === 'green' ? <CheckCircle2 className="h-6 w-6 text-green-700" /> : <AlertTriangle className={clsx('h-6 w-6', result === 'red' ? 'text-red-600' : 'text-amber-600')} />}
        {RESULT[result].label}
      </p>
      {!compact && <p className="mt-1 text-sm text-steel-900">{RESULT[result].todo}</p>}
    </div>
  );
}

/** Daily fatigue check, D1 to D6. The answers stay with the person; the result is worked out as they answer. */
function FatigueCheck({ today, onDone }: { today: WellbeingCheckin | undefined; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<WellbeingCheckinInput>>({ causes: [] });
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<WellbeingCheckinInput>) => setF((x) => ({ ...x, ...p }));
  const result = fatigueResult(f);

  if (today && !again) {
    return (
      <Card title="Today's fatigue check">
        <ResultPanel result={today.result} />
        {today.result !== 'green' && (
          <p className="mt-3 flex items-start gap-2 text-sm text-steel-700"><Lock className="mt-0.5 h-4 w-4 shrink-0" />
            {today.result === 'red'
              ? 'Your line manager and the safety team have been told your result is red, so they can contact you. They see your name and the colour only, not your answers.'
              : 'Your line manager has been told your result is amber. They see your name and the colour only, not your answers.'}
          </p>
        )}
        {today.causes.length > 0 && <p className="mt-2 text-sm text-steel-700">Contributing today: {today.causes.map(causeLabel).join(', ')}</p>}
        <p className="mt-2 text-xs text-steel-500">Done {when(today.created_at)}</p>
        <Button className="mt-4" variant="secondary" onClick={() => { setAgain(true); setF({ causes: [] }); }}>Check again</Button>
      </Card>
    );
  }

  const submit = async () => {
    if (!result) { toast('Answer questions 1 to 5', 'error'); return; }
    setBusy(true);
    try {
      await api.submitCheckin({
        sleep_24h: f.sleep_24h!, sleep_48h: f.sleep_48h!, alertness: f.alertness!, awake_longer: f.awake_longer!, other_factor: f.other_factor!,
        causes: result === 'green' ? [] : f.causes ?? [],
      });
      toast(result === 'green' ? 'Fatigue check done. Have a safe shift.' : result === 'amber' ? 'Fatigue check done. Tell your supervisor before safety-critical work.' : 'Fatigue check done. Talk to your supervisor now.');
      setAgain(false);
      onDone();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  const yesNo = (v: boolean | null | undefined, on: (x: boolean) => void) => (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      <Choice on={v === true} onClick={() => on(true)} className="text-center">Yes</Choice>
      <Choice on={v === false} onClick={() => on(false)} className="text-center">No</Choice>
    </div>
  );

  return (
    <Card title="Daily fatigue check">
      <p className="mb-5 flex items-start gap-2 text-sm text-steel-600"><Lock className="mt-0.5 h-4 w-4 shrink-0" />
        Under a minute, before you start work. Only you see your answers. If your result is amber or red, your line manager gets your name and the colour only.</p>
      <div className="space-y-6">
        <Question n="1" q={D1.q}>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
            {D1.options.map(([k, l]) => <Choice key={k} on={f.sleep_24h === k} onClick={() => set({ sleep_24h: k })}>{l}</Choice>)}
          </div>
        </Question>
        <Question n="2" q={D2.q}>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {D2.options.map(([k, l]) => <Choice key={k} on={f.sleep_48h === k} onClick={() => set({ sleep_48h: k })}>{l}</Choice>)}
          </div>
        </Question>
        <Question n="3" q={D3.q}>
          <div className="grid gap-1.5" role="radiogroup">
            {D3.scale.map((l, i) => (
              <Choice key={l} on={f.alertness === i + 1} onClick={() => set({ alertness: i + 1 })} className="flex items-center gap-3">
                <span className={clsx('inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-sm', f.alertness === i + 1 ? 'bg-white text-coast-tide' : 'bg-coast-mist text-coast-tide')}>{i + 1}</span>{l}
              </Choice>
            ))}
          </div>
        </Question>
        <Question n="4" q={D4.q}>{yesNo(f.awake_longer, (v) => set({ awake_longer: v }))}</Question>
        <Question n="5" q={D5.q} hint={D5.hint}>{yesNo(f.other_factor, (v) => set({ other_factor: v }))}</Question>
        {result && <ResultPanel result={result} />}
        {result && result !== 'green' && (
          <Question n="6" q={D6.q} hint={`${D6.hint}. This helps BCS see what is causing fatigue across teams. Nobody sees your own answers.`}>
            <div className="grid gap-2 sm:grid-cols-2">
              {D6.options.map(([k, l]) => (
                <Choice key={k} role="checkbox" on={(f.causes ?? []).includes(k)} onClick={() => set({ causes: toggleChoice(f.causes ?? [], k, [], 3) })}>{l}</Choice>
              ))}
            </div>
          </Question>
        )}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button size="lg" loading={busy} disabled={!result} onClick={submit}>Submit fatigue check</Button>
        {today && <Button size="lg" variant="ghost" onClick={() => setAgain(false)}>Cancel</Button>}
      </div>
    </Card>
  );
}

/** "Support and tools for staff": three steps, the topics, and the free external services. */
export function GetHelp() {
  return (
    <Card title="Get help" padded={false}>
      <div className="p-4">
        <p className="mb-4 border-l-4 border-red-600 bg-red-50 p-3 text-sm font-semibold text-steel-900">{URGENT}</p>
        <ol className="grid gap-3 sm:grid-cols-3">
          {HELP_STEPS.map((s, i) => (
            <li key={s.title} className="bg-coast-mist p-3">
              <p className="font-display text-lg uppercase text-coast-tide">{i + 1}. {s.title}</p>
              <p className="mt-1 text-sm text-steel-800">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="divide-y divide-steel-100 border-t border-steel-200">
        {GUIDE.map((t) => (
          <details key={t.key} className="group">
            <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold text-steel-900 hover:bg-steel-50">
              {t.title}<ArrowRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
            </summary>
            <div className="space-y-3 px-4 pb-4">
              {t.note && <p className="border-l-4 border-coast-teal bg-coast-mist p-3 text-sm font-semibold text-steel-900">{t.note}</p>}
              {([['1. Do it yourself', t.self], ['2. Raise it at work when', t.raise], ['3. Escalate when', t.escalate]] as const).map(([h, items]) => (
                <div key={h}>
                  <p className="text-sm font-bold uppercase tracking-[0.06em] text-coast-tide">{h}</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-steel-800">{items.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ))}
            </div>
          </details>
        ))}
        <details className="group">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-bold text-steel-900 hover:bg-steel-50">
            Free external services<ArrowRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
          </summary>
          <ul className="divide-y divide-steel-100">
            {SERVICES.map((s) => (
              <li key={s.name} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold uppercase tracking-[0.06em] text-steel-500">{s.need}</span>
                  <span className="block font-bold text-steel-900">{s.name}</span>
                  <span className="block text-sm text-steel-700">{s.contact}</span>
                </span>
                {s.phone && <a href={tel(s.phone)}><Button size="sm" variant="secondary" icon={<Phone className="h-4 w-4" />}>Call</Button></a>}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </Card>
  );
}

/** Wellbeing: the daily fatigue check, the monthly survey, support, packs and sessions, and prompts for leaders. */
export default function WellbeingPage() {
  const { can, level } = useAuth();
  const leader = level('wellbeing') >= 3;
  const admin = level('wellbeing') >= 4;
  const { data, loading, error, reload } = useAsync(async () => {
    const [checkins, resources, summary, surveyDone] = await Promise.all([
      can('wellbeing', 2) ? api.listMyCheckins() : Promise.resolve([] as WellbeingCheckin[]),
      api.listWellbeingResources(),
      leader ? api.teamWellbeingSummary().catch(() => null) : Promise.resolve(null),
      can('wellbeing', 2) ? api.wellbeingSurveyDone().catch(() => true) : Promise.resolve(true),
    ]);
    return { checkins, resources: resources.filter((r) => !r.archived_at), summary, surveyDone };
  }, []);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load wellbeing'} onRetry={reload} />;
  const today = perthToday();
  const mineToday = data.checkins.filter((c) => c.checkin_date === today).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const crisis = data.resources.filter((r) => r.kind === 'support' && r.is_crisis);
  const support = data.resources.filter((r) => r.kind === 'support' && !r.is_crisis);
  const packs = data.resources.filter((r) => r.kind === 'pack').sort((a, b) => (b.month ?? '').localeCompare(a.month ?? ''));
  const current = packs.find((p) => p.month && p.month <= monthStart(today)) ?? packs[packs.length - 1];
  const nowIso = new Date().toISOString();
  const sessions = data.resources.filter((r) => r.kind === 'session' && (!r.starts_at || r.starts_at >= nowIso)).sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const nextMonth = new Date(`${monthStart(today)}T00:00:00`);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const s = data.summary;
  const flagged = s?.checks_30_days ? (s.amber_30_days ?? 0) + (s.red_30_days ?? 0) : 0;
  const flaggedPct = s?.checks_30_days ? pct(flagged, s.checks_30_days) : 0;
  const twoWeeks = new Date(Date.now() - 14 * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });

  return (
    <div>
      <div className="mb-5 flex flex-col gap-5 bg-coast-tide px-5 py-6 text-white sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="min-w-0">
          <WellbeingLockup on="dark" className="h-16 w-auto" />
          <h1 className="mt-4 text-[1.875rem] text-white sm:text-4xl">How are you going?</h1>
          <p className="mt-1 max-w-2xl text-sm text-coast-mist">Do your fatigue check before your shift, have your say in the monthly survey, and find support for you and your mates.</p>
        </div>
        {admin && (
          <div className="flex flex-wrap gap-2">
            <Link to="/wellbeing/survey/results"><Button variant="onDark" icon={<BarChart3 className="h-4 w-4" />}>Survey results</Button></Link>
            <Link to="/wellbeing/manage"><Button variant="onDark" icon={<Pencil className="h-4 w-4" />}>Manage packs and sessions</Button></Link>
          </div>
        )}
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
          className="mb-5 flex flex-col gap-4 border-l-[6px] border-coast-teal bg-coast-mist p-5 hover:bg-white sm:flex-row sm:items-center">
          <BookOpen className="hidden h-10 w-10 shrink-0 text-coast-tide sm:block" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold uppercase tracking-[0.12em] text-coast-tide">This month's pack · {monthLabel(current.month)}</span>
            <span className="mt-1 block font-display text-2xl uppercase leading-tight text-steel-900">{current.content.main_topic}</span>
            <span className="mt-1 block text-sm text-steel-700">
              {current.content.videos?.length ?? 0} {current.content.videos?.length === 1 ? 'video' : 'videos'} · {packSessions(data.resources, current.month).filter((x) => x.content?.mode === 'online').length} online sessions · {packSessions(data.resources, current.month).filter((x) => x.content?.mode === 'in_person').length} on your R&amp;R
            </span>
          </span>
          <span className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-coast-tide px-5 text-sm font-bold uppercase tracking-[0.06em] text-white">Open the pack<ArrowRight className="h-4 w-4" /></span>
        </Link>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5">
          {can('wellbeing', 2) && <FatigueCheck today={mineToday} onDone={reload} />}

          {can('wellbeing', 2) && (
            <Card title="Monthly wellbeing survey">
              {data.surveyDone ? (
                <p className="flex items-start gap-2 text-sm text-steel-700"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-coast-teal" />
                  You've done the survey for {monthName(today)}. Thank you. The next one opens on {formatDate(nextMonth.toLocaleDateString('en-CA'))}.</p>
              ) : (
                <>
                  <p className="text-sm text-steel-700">About 5 minutes, once a month. It is anonymous: your name isn't sent with your answers, and results are only shown for groups of 5 or more people.</p>
                  <Link to="/wellbeing/survey" className="mt-4 inline-block"><Button size="lg" icon={<ClipboardList className="h-5 w-5" />}>Start the survey</Button></Link>
                </>
              )}
            </Card>
          )}

          <Card title="Support" padded={false}>
            <ul className="divide-y divide-steel-100">
              {support.map((r) => (
                <li key={r.id} className="border-l-[6px] border-coast-teal bg-coast-mist px-4 py-4">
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

          <GetHelp />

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
          {leader && (
            <Card title="For leaders">
              {s && s.checked_in_today !== null ? (
                <>
                  <dl className="mb-3 grid grid-cols-3 gap-2 text-center">
                    <div className="bg-coast-mist p-2"><dt className="text-[11px] font-bold uppercase text-coast-tide">Team</dt><dd className="font-display text-2xl">{s.team_size}</dd></div>
                    <div className="bg-coast-mist p-2"><dt className="text-[11px] font-bold uppercase text-coast-tide">Checked today</dt><dd className="font-display text-2xl">{s.checked_in_today}</dd></div>
                    <div className="bg-coast-mist p-2"><dt className="text-[11px] font-bold uppercase text-coast-tide">Red, 7 days</dt><dd className="font-display text-2xl">{s.not_fit_7_days}</dd></div>
                  </dl>
                  {!!s.checks_30_days && (
                    <p className="mb-2 text-sm text-steel-700">Last 30 days: {s.checks_30_days} checks, {s.amber_30_days ?? 0} amber and {s.red_30_days ?? 0} red ({flaggedPct}%).</p>
                  )}
                  {flaggedPct >= 20 && (
                    <p className="mb-2 border-l-4 border-amber-400 bg-amber-50 p-3 text-sm text-steel-900">More than 1 in 5 checks were amber or red. Look at rosters, travel and early starts with the team.</p>
                  )}
                  {!!s.top_causes?.length && <p className="mb-4 text-sm text-steel-700"><span className="font-bold">Top causes:</span> {s.top_causes.map(causeLabel).join(', ')}</p>}
                </>
              ) : (
                <p className="mb-4 flex items-start gap-2 text-sm text-steel-600"><Users className="mt-0.5 h-4 w-4 shrink-0" />
                  Team figures show once your team has 5 or more people{s ? ` (you have ${s.team_size})` : ''}, so nobody can be singled out.
                </p>
              )}
              <p className="mb-2 text-sm font-bold">Start the conversation</p>
              <ul className="space-y-2 text-sm text-steel-700">
                {[
                  'Ask how they are going, then ask again. Listen without trying to fix it straight away.',
                  'Notice changes: quieter than usual, short-tempered, tired, or not themselves.',
                  'Long rosters and time away from home add up. Ask how things are at home.',
                  'An amber or red fatigue check is a conversation, not a mark against them. Agree on controls and thank them for being honest.',
                  'Point them to the Get help guide, the EAP or Lifeline. You do not need to have the answers.',
                  'If someone is in danger, call 000.',
                ].map((t) => <li key={t} className="flex gap-2"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-coast-teal" />{t}</li>)}
              </ul>
              <p className="mt-3 flex items-start gap-2 text-xs text-steel-500"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />You never see anyone's fatigue check answers. If someone's result is amber or red you are told their name and the colour only.</p>
            </Card>
          )}

          {can('wellbeing', 2) && (
            <Card title="My last two weeks" padded={false}>
              <ul className="divide-y divide-steel-100">
                {data.checkins.filter((c) => c.checkin_date >= twoWeeks).map((c) => (
                  <li key={c.id} className="flex min-h-[48px] items-center justify-between gap-2 px-4 py-2 text-sm">
                    <span>{formatDate(c.checkin_date)}</span>
                    <span className="flex flex-wrap items-center justify-end gap-1.5 text-xs text-steel-600">
                      {c.alertness && <span>Alertness {c.alertness} of 7</span>}
                      <Badge color={RESULT[c.result].color}>{RESULT[c.result].label}</Badge>
                    </span>
                  </li>
                ))}
                {!data.checkins.length && <li className="px-4 py-6 text-sm text-steel-500">No fatigue checks yet.</li>}
              </ul>
            </Card>
          )}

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
