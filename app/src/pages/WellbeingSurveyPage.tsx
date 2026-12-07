import { clsx } from 'clsx';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { WellbeingLockup } from '../components/layout/BrandMark';
import { Badge, Button, Card, ErrorBanner, Field, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { perthToday } from '../lib/labels';
import type { Counts, WellbeingSurveyInput, WellbeingSurveyResults } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import {
  AGREE, HEALTH, M1, M10, M11, M2, M3, M4, M5, M6, M7, M8, M9, OFTEN, SURVEY_PARTS, monthName, monthStart, pct, surveyFlags, toggleChoice,
} from '../lib/wellbeing';
import { SERVICES, URGENT } from '../lib/wellbeingGuide';
import { Choice, Question } from './WellbeingPage';

const PREFER_NOT = '__prefer_not';
const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

interface Answers {
  area: string; // '' = not answered, PREFER_NOT = prefer not to say
  work_patterns: string[];
  m3: (number | null)[];
  harms: string[];
  stress: number | null;
  drained: number | null;
  health: number | null;
  support_areas: string[];
  knows_support: WellbeingSurveyInput['knows_support'] | null;
  one_change: string;
  anything_else: string;
}
const blank: Answers = {
  area: '', work_patterns: [], m3: Array(10).fill(null), harms: [], stress: null, drained: null, health: null,
  support_areas: [], knows_support: null, one_change: '', anything_else: '',
};

/** A 1 to 5 scale as five buttons in a row; the words sit in the buttons so it works on a phone. */
function Scale({ labels, value, onChange, name }: { labels: string[]; value: number | null; onChange: (v: number) => void; name: string }) {
  return (
    <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={name}>
      {labels.map((l, i) => (
        <button key={l} type="button" role="radio" aria-checked={value === i + 1} onClick={() => onChange(i + 1)}
          className={clsx('min-h-[56px] border-2 px-0.5 py-1 text-center text-[11px] font-semibold leading-tight sm:text-xs',
            value === i + 1 ? 'border-coast-tide bg-coast-tide text-white' : 'border-steel-200 bg-white text-steel-900 hover:border-coast-teal')}>
          {l}
        </button>
      ))}
    </div>
  );
}

function SupportLines() {
  return (
    <>
      <p className="border-l-4 border-red-600 bg-red-50 p-3 text-sm font-semibold text-steel-900">{URGENT}</p>
      <ul className="mt-3 divide-y divide-steel-100 border border-steel-200">
        {SERVICES.filter((s) => ['Lifeline', '13YARN', 'Here For You Support Line', '1800RESPECT'].includes(s.name)).map((s) => (
          <li key={s.name} className="flex flex-wrap items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 text-sm"><span className="font-bold">{s.name}</span> · {s.contact}</span>
            {s.phone && <a href={tel(s.phone)}><Button size="sm" variant="secondary" icon={<Phone className="h-4 w-4" />}>Call</Button></a>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-steel-700">The EAP and more services are on the <Link to="/wellbeing" className="font-semibold underline">Wellbeing page</Link>.</p>
    </>
  );
}

/** Monthly wellbeing survey (M1 to M11), in four parts. Anonymous: the name is never sent with the answers. */
export default function WellbeingSurveyPage() {
  const toast = useToast();
  const [step, setStep] = useState(0); // 0 intro, 1-4 parts, 5 thanks
  const [a, setA] = useState<Answers>(blank);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Answers>) => setA((x) => ({ ...x, ...p }));
  const { data, loading, error, reload } = useAsync(async () => {
    const [done, areas] = await Promise.all([api.wellbeingSurveyDone(), api.listLookupValues('wellbeing_areas').catch(() => [])]);
    return { done, areas: areas.filter((v) => v.is_active).sort((x, y) => x.sort_order - y.sort_order || x.label.localeCompare(y.label)) };
  }, []);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load the survey'} onRetry={reload} />;
  const month = monthName(perthToday());

  const missing = (s: number): string | null => {
    if (s === 1) {
      if (!a.area) return 'Answer question 1';
      if (!a.work_patterns.length) return 'Answer question 2';
    }
    if (s === 2) {
      const i = a.m3.findIndex((x) => x === null);
      if (i >= 0) return `Answer statement ${String.fromCharCode(97 + i)} in question 3`;
      if (!a.harms.length) return 'Answer question 4';
    }
    if (s === 3) {
      if (!a.stress) return 'Answer question 5';
      if (!a.drained) return 'Answer question 6';
      if (!a.health) return 'Answer question 7';
      if (!a.support_areas.length) return 'Answer question 8';
      if (!a.knows_support) return 'Answer question 9';
    }
    return null;
  };
  const next = () => {
    const m = missing(step);
    if (m) { toast(m, 'error'); return; }
    setStep(step + 1);
    window.scrollTo({ top: 0 });
  };
  const submit = async () => {
    setBusy(true);
    try {
      await api.submitWellbeingSurvey({
        area: a.area === PREFER_NOT ? null : a.area, work_patterns: a.work_patterns, m3: a.m3 as number[], harms: a.harms,
        stress: a.stress!, drained: a.drained!, health: a.health!, support_areas: a.support_areas, knows_support: a.knows_support!,
        one_change: a.one_change.trim() || null, anything_else: a.anything_else.trim() || null,
      });
      setStep(5);
      window.scrollTo({ top: 0 });
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  const header = (
    <div className="mb-5 bg-coast-tide px-5 py-6 text-white sm:px-6">
      <WellbeingLockup on="dark" className="h-14 w-auto" />
      <h1 className="mt-4 text-[1.75rem] text-white sm:text-4xl">Wellbeing Survey</h1>
      <p className="mt-1 text-sm text-coast-mist">{month}</p>
    </div>
  );

  if (step === 5) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <Card>
          <p className="flex items-center gap-2 font-display text-2xl uppercase text-coast-tide"><CheckCircle2 className="h-7 w-7" />Thank you</p>
          <p className="mt-2 text-sm text-steel-700">Your answers are in. Results are shared as totals only, and only for groups of 5 or more people.</p>
          <p className="mt-4 mb-2 text-sm font-bold">If anything in the survey brought something up, support is here.</p>
          <SupportLines />
          <Link to="/wellbeing" className="mt-5 inline-block"><Button size="lg">Go to Wellbeing</Button></Link>
        </Card>
      </div>
    );
  }

  if (data.done) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <Card>
          <p className="flex items-center gap-2 text-lg font-bold"><CheckCircle2 className="h-6 w-6 text-coast-teal" />You've done the survey for {month}</p>
          <p className="mt-1 text-sm text-steel-700">Thank you. The next one opens on the 1st of next month.</p>
          <Link to="/wellbeing" className="mt-4 inline-block"><Button>Go to Wellbeing</Button></Link>
        </Card>
      </div>
    );
  }

  if (step === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <Card>
          <p className="text-base text-steel-900">This survey helps BCS find and fix what affects fatigue, stress and wellbeing at work.</p>
          <ul className="mt-3 space-y-2 text-sm text-steel-800">
            <li className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-coast-teal" />It is anonymous. Your name isn't sent with your answers, and the time you answered isn't kept.</li>
            <li className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-coast-teal" />Results are shown as totals only, and only for groups of 5 or more people. Smaller work areas are combined.</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-coast-teal" />It is voluntary and takes about 5 minutes. There are 11 questions in 4 parts.</li>
          </ul>
          <p className="mt-4 text-sm text-steel-700">If you need help now, don't wait for the survey results. Talk to your supervisor, HR or your Safety and Health Representative, or use the services on the <Link to="/wellbeing" className="font-semibold underline">Wellbeing page</Link>.</p>
          <Button size="lg" className="mt-5" icon={<ArrowRight className="h-5 w-5" />} onClick={() => setStep(1)}>Start the survey</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      <div className="mb-4">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-coast-tide">Part {String.fromCharCode(64 + step)} of 4 · {SURVEY_PARTS[step - 1]}</p>
        <div className="mt-2 h-2 bg-coast-mist" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={step} aria-label="Survey progress">
          <div className="h-2 bg-coast-teal" style={{ width: `${(step / 4) * 100}%` }} />
        </div>
      </div>
      <Card>
        <div className="space-y-7">
          {step === 1 && (
            <>
              <Question n="1" q={M1.q}>
                <div className="grid gap-2" role="radiogroup">
                  {data.areas.map((v) => <Choice key={v.id} on={a.area === v.label} onClick={() => set({ area: v.label })}>{v.label}</Choice>)}
                  <Choice on={a.area === PREFER_NOT} onClick={() => set({ area: PREFER_NOT })}>Prefer not to say</Choice>
                </div>
              </Question>
              <Question n="2" q={M2.q} hint={M2.hint}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {M2.options.map(([k, l]) => <Choice key={k} role="checkbox" on={a.work_patterns.includes(k)} onClick={() => set({ work_patterns: toggleChoice(a.work_patterns, k) })}>{l}</Choice>)}
                </div>
              </Question>
            </>
          )}
          {step === 2 && (
            <>
              <Question n="3" q={M3.q}>
                <ol className="space-y-4">
                  {M3.statements.map((t, i) => (
                    <li key={t}>
                      <p className="mb-1.5 text-sm font-semibold text-steel-900"><span className="mr-1 text-coast-teal">{String.fromCharCode(97 + i)}.</span>{t}</p>
                      <Scale name={t} labels={AGREE} value={a.m3[i] ?? null} onChange={(v) => set({ m3: a.m3.map((x, j) => (j === i ? v : x)) })} />
                    </li>
                  ))}
                </ol>
              </Question>
              <Question n="4" q={M4.q} hint={M4.hint}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {M4.options.map(([k, l]) => <Choice key={k} role="checkbox" on={a.harms.includes(k)} onClick={() => set({ harms: toggleChoice(a.harms, k, M4.exclusive) })}>{l}</Choice>)}
                </div>
                <p className="mt-2 text-sm text-steel-600">To report something that happened, use Report &amp; Safety or talk to HR. This survey can't follow anything up because it is anonymous.</p>
              </Question>
            </>
          )}
          {step === 3 && (
            <>
              <Question n="5" q={M5.q}><Scale name={M5.q} labels={OFTEN} value={a.stress} onChange={(v) => set({ stress: v })} /></Question>
              <Question n="6" q={M6.q}><Scale name={M6.q} labels={OFTEN} value={a.drained} onChange={(v) => set({ drained: v })} /></Question>
              <Question n="7" q={M7.q}><Scale name={M7.q} labels={HEALTH} value={a.health} onChange={(v) => set({ health: v })} /></Question>
              <Question n="8" q={M8.q} hint={M8.hint}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {M8.options.map(([k, l]) => <Choice key={k} role="checkbox" on={a.support_areas.includes(k)} onClick={() => set({ support_areas: toggleChoice(a.support_areas, k, M8.exclusive, 3) })}>{l}</Choice>)}
                </div>
              </Question>
              <Question n="9" q={M9.q} hint={M9.hint}>
                <div className="grid grid-cols-3 gap-2" role="radiogroup">
                  {M9.options.map(([k, l]) => <Choice key={k} className="text-center" on={a.knows_support === k} onClick={() => set({ knows_support: k as Answers['knows_support'] })}>{l}</Choice>)}
                </div>
              </Question>
            </>
          )}
          {step === 4 && (
            <>
              <p className="text-sm text-steel-600">Both questions are optional. Leave out names and anything that could identify you or someone else.</p>
              <Field label={`10. ${M10.q}`}><Textarea className="min-h-[96px]" maxLength={1000} value={a.one_change} onChange={(e) => set({ one_change: e.target.value })} /></Field>
              <Field label={`11. ${M11.q}`}><Textarea className="min-h-[96px]" maxLength={1000} value={a.anything_else} onChange={(e) => set({ anything_else: e.target.value })} /></Field>
            </>
          )}
        </div>
        <div className="mt-7 flex flex-wrap justify-between gap-2 border-t border-steel-200 pt-4">
          <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => { setStep(step - 1); window.scrollTo({ top: 0 }); }}>Back</Button>
          {step < 4
            ? <Button size="lg" onClick={next}>Next<ArrowRight className="h-5 w-5" /></Button>
            : <Button size="lg" loading={busy} onClick={submit}>Send my answers</Button>}
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Results for Admin: totals only, nothing for a group under 5
// ---------------------------------------------------------------------------
function CountTable({ title, options, counts, of }: { title: string; options: [string, string][]; counts: Counts | undefined; of: number }) {
  return (
    <Card title={title} padded={false}>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-steel-200 text-left text-xs uppercase text-steel-500"><th className="px-4 py-2 font-bold">Answer</th><th className="w-16 px-2 py-2 text-right font-bold">People</th><th className="w-16 px-4 py-2 text-right font-bold">Share</th></tr></thead>
        <tbody className="divide-y divide-steel-100">
          {options.map(([k, l]) => (
            <tr key={k}>
              <td className="px-4 py-2">{l}</td>
              <td className="px-2 py-2 text-right tabular-nums">{counts?.[k] ?? 0}</td>
              <td className="px-4 py-2 text-right font-bold tabular-nums">{pct(counts?.[k] ?? 0, of)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

const scaleOptions = (labels: string[]) => labels.map((l, i) => [String(i + 1), l] as [string, string]);
const share = (c: Counts | undefined, keys: string[], of: number) => pct(keys.reduce((n, k) => n + (c?.[k] ?? 0), 0), of);

export function WellbeingSurveyResultsPage() {
  const [month, setMonth] = useState(monthStart(perthToday()));
  const [area, setArea] = useState<string>('');
  const { data: r, loading, error, reload } = useAsync<WellbeingSurveyResults>(() => api.wellbeingSurveyResults(month, area || null), [month, area]);

  const months = r ? [...new Set([monthStart(perthToday()), ...r.months.map((m) => m.month)])].sort().reverse() : [monthStart(perthToday())];
  const flags = r ? surveyFlags(r) : [];
  const n = r?.responses ?? 0;

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/wellbeing" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-steel-600 hover:text-steel-900">Wellbeing</Link>
      <PageHeader eyebrow="Wellbeing" title="Survey Results" subtitle="Totals from the anonymous monthly survey. Groups under 5 responses are never shown on their own." />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field label="Month">
          <Select value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}{r?.months.find((x) => x.month === m) ? ` (${r.months.find((x) => x.month === m)!.responses})` : ''}</option>)}
          </Select>
        </Field>
        <Field label="Group">
          <Select value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Everyone</option>
            {(r?.areas ?? []).map((x) => <option key={x.area} value={x.area}>{x.area} ({x.responses})</option>)}
          </Select>
        </Field>
      </div>

      {loading && !r ? <Spinner /> : error || !r ? <ErrorBanner message={error ?? 'Could not load the results'} onRetry={reload} /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 border-l-[6px] border-coast-teal bg-coast-mist p-4">
            <span className="font-display text-3xl text-coast-tide">{r.responses}</span>
            <span className="min-w-0 flex-1 text-sm text-steel-900">
              {r.responses === 1 ? 'response' : 'responses'} from {r.group === 'Everyone' ? 'everyone' : r.group}, {monthName(r.month)}.
              {r.merged > 0 && r.group === 'Everyone' && ` ${r.merged} of them came from smaller areas, which are counted here only so no one can be identified.`}
            </span>
          </div>

          {r.hidden ? (
            <Card><p className="flex items-start gap-2 text-sm text-steel-700"><Lock className="mt-0.5 h-4 w-4 shrink-0" />Fewer than 5 responses for this group, so the results are hidden to keep answers anonymous.</p></Card>
          ) : (
            <>
              <Card title="Flags to look at">
                {flags.length ? (
                  <ul className="space-y-3">
                    {flags.map((f) => (
                      <li key={f.key} className="border-l-4 border-amber-400 bg-amber-50 p-3">
                        <p className="font-bold text-steel-900">{f.title}</p>
                        <p className="text-sm text-steel-700">{f.detail}</p>
                        <p className="mt-1 text-sm font-semibold text-steel-900">{f.response}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-steel-700">Nothing has reached the survey's suggested flag levels this month.</p>}
                <p className="mt-3 text-xs text-steel-500">The flags are the survey's suggested starting points for review, not validated cut-offs.</p>
              </Card>

              <Card title={`3. ${M3.q}`} padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead><tr className="border-b border-steel-200 text-left text-xs uppercase text-steel-500">
                      <th className="px-4 py-2 font-bold">Statement</th><th className="w-20 px-2 py-2 text-right font-bold">Disagree</th><th className="w-20 px-2 py-2 text-right font-bold">Neutral</th><th className="w-20 px-4 py-2 text-right font-bold">Agree</th>
                    </tr></thead>
                    <tbody className="divide-y divide-steel-100">
                      {M3.statements.map((t, i) => {
                        const c = r.m3?.[i];
                        const dis = share(c, ['1', '2'], n);
                        return (
                          <tr key={t}>
                            <td className="px-4 py-2"><span className="mr-1 font-bold text-coast-teal">{String.fromCharCode(97 + i)}.</span>{t}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{dis >= 30 ? <Badge color="amber">{dis}%</Badge> : `${dis}%`}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{share(c, ['3'], n)}%</td>
                            <td className="px-4 py-2 text-right font-bold tabular-nums">{share(c, ['4', '5'], n)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid gap-5 lg:grid-cols-2">
                <CountTable title={`2. ${M2.q}`} options={M2.options} counts={r.work_patterns} of={n} />
                <CountTable title={`4. ${M4.q}`} options={M4.options} counts={r.harms} of={n} />
                <CountTable title={`5. ${M5.q}`} options={scaleOptions(OFTEN)} counts={r.stress} of={n} />
                <CountTable title={`6. ${M6.q}`} options={scaleOptions(OFTEN)} counts={r.drained} of={n} />
                <CountTable title={`7. ${M7.q}`} options={scaleOptions(HEALTH)} counts={r.health} of={n} />
                <CountTable title={`8. ${M8.q}`} options={M8.options} counts={r.support_areas} of={n} />
                <CountTable title={`9. ${M9.q}`} options={M9.options} counts={r.knows_support} of={n} />
              </div>

              {([[`10. ${M10.q}`, r.comments], [`11. ${M11.q}`, r.other]] as const).map(([t, list]) => (
                <Card key={t} title={t} padded={false}>
                  <p className="px-4 pt-3 text-xs text-steel-500">Sorted A to Z, so the order says nothing about who wrote what.</p>
                  <ul className="divide-y divide-steel-100">
                    {(list ?? []).map((x, i) => <li key={`${i}-${x}`} className="px-4 py-2 text-sm text-steel-800">{x}</li>)}
                    {!list?.length && <li className="px-4 py-4 text-sm text-steel-500">No written answers.</li>}
                  </ul>
                </Card>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
