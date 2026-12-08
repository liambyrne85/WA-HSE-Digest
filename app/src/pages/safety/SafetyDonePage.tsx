import { clsx } from 'clsx';
import { AlertOctagon, CheckCircle2, Link2, Smartphone } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button, ErrorBanner, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { loadSafetyForm, SAFETY_NOUN, take5Flags, take5ToHazard, take5ToIncident, hazardToIncident, isSafetyKind, type SafetyKind } from '../../lib/safetyTool';
import type { RecordLink, TemplateSchema } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';
import type { SafetyDoneState, SafetyFormState } from './SafetyFormPage';

const NEXT: Record<SafetyKind, string> = {
  take5: 'Your Take 5 is on file for your BCS lead to see. Do a new one if the task, the crew or the conditions change.',
  hazard: 'The HSE team reviews every hazard report and assigns actions to fix it. Any action assigned to you shows in the app under Actions.',
  incident: 'Look after anyone hurt first, and phone your BCS lead now if you haven\'t. The HSE team reviews this report, decides if it needs an investigation and handles any report to the regulator.',
};

/** After every submit: the reference, what happens next, and the next linked step. */
export default function SafetyDonePage() {
  const { id = '' } = useParams();
  const loc = useLocation();
  const nav = useNavigate();
  const passed = loc.state as SafetyDoneState | null;

  const { data, loading, error } = useAsync(async () => {
    // Straight after a submit the form passes what we need (and a queued record isn't on the server yet).
    if (passed?.kind) {
      const form = await loadSafetyForm(passed.kind).catch(() => null);
      const links: RecordLink[] = passed.queued ? [] : (await api.getRecord(id).catch(() => null))?.links ?? [];
      return { ...passed, schema: form?.version.schema ?? null, links };
    }
    const d = await api.getRecord(id);
    if (!d) throw new Error('Record not found');
    const k = String(d.record.summary?.form_kind);
    if (!isSafetyKind(k)) { nav(`/records/${id}`, { replace: true }); return null; }
    return { kind: k, answers: d.record.answers, projectId: d.record.project_id ?? '', reference: d.record.reference, queued: false,
      linkedFromRef: d.record.linked_from_reference ?? null, schema: d.version.schema as TemplateSchema | null, links: d.links ?? [] };
  }, [id]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Not found'} />;
  const { kind, answers, projectId, reference, queued, schema } = data;
  const flags = kind === 'take5' && schema ? take5Flags(schema, answers) : [];
  const happened = kind === 'take5' && answers['q-t5-happened'] === 'yes';
  const raisedFrom = data.links.filter((l) => l.to_id === id);
  const ledTo = data.links.filter((l) => l.from_id === id);
  const hazardDone = ledTo.some((l) => l.to_reference?.startsWith('HAZ'));
  const incidentDone = ledTo.some((l) => l.to_reference?.startsWith('INC'));
  const go = (to: SafetyKind, carried: SafetyFormState) => nav(`/safety-tool/new/${to}`, { state: carried });
  const link = { projectId, linkedFromId: id, linkedFromRef: reference };

  return (
    <div className="space-y-5">
      <section className={clsx('border-2 p-5', queued ? 'border-graphite bg-white' : 'border-graphite bg-graphite text-white')}>
        <div className="flex items-center gap-3">
          {queued ? <Smartphone className="h-9 w-9 shrink-0" /> : <CheckCircle2 className="h-9 w-9 shrink-0 text-white" />}
          <h1 className={clsx('text-2xl leading-tight', !queued && 'text-white')}>{queued ? 'Saved on this phone' : `${SAFETY_NOUN[kind]} sent`}</h1>
        </div>
        <p className={clsx('mt-4 text-xs font-bold uppercase tracking-widest', queued ? 'text-steel-600' : 'text-steel-300')}>Reference</p>
        <p className="font-display text-3xl tabular-nums">{reference ?? 'Given when it sends'}</p>
        {queued && <p className="mt-2 text-sm">No coverage right now. It sends by itself when you're back in range. Open this page again later to check.</p>}
        {(data.linkedFromRef || raisedFrom.length > 0) && (
          <p className={clsx('mt-3 flex items-center gap-1.5 text-sm font-semibold', queued ? 'text-steel-700' : 'text-steel-300')}>
            <Link2 className="h-4 w-4" /> Raised from {raisedFrom.map((l) => l.from_reference).join(', ') || data.linkedFromRef}
          </p>
        )}
        {ledTo.length > 0 && (
          <p className={clsx('mt-1 flex items-center gap-1.5 text-sm font-semibold', queued ? 'text-steel-700' : 'text-steel-300')}>
            <Link2 className="h-4 w-4" /> Led to {ledTo.map((l) => l.to_reference).join(', ')}
          </p>
        )}
      </section>

      {flags.length > 0 && (
        <section role="alert" className="border-2 border-graphite bg-warning p-5 text-graphite">
          <div className="flex items-center gap-2"><AlertOctagon className="h-7 w-7 shrink-0" /><h2 className="text-2xl">Stop. Make it safe or raise it.</h2></div>
          <p className="mt-2 text-sm font-semibold">You answered No or Unsure to:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">{flags.map((f) => <li key={f}>{f}</li>)}</ul>
          <p className="mt-2 text-sm">Don't start until it's fixed. Tell your BCS lead{answers['q-t5-sup'] ? ` (${String(answers['q-t5-sup'])})` : ''}.</p>
          {!hazardDone && <div className="mt-4">
            <Button block size="lg" variant={happened ? 'primary' : 'accent'} onClick={() => go('hazard', { ...link, answers: take5ToHazard(schema!, answers, reference) })}>
              Report a hazard
            </Button>
            <p className="mt-1 text-xs">Filled in from this Take 5.</p>
          </div>}
        </section>
      )}

      {happened && !incidentDone && (
        <section className="border-2 border-graphite bg-white p-5">
          <h2 className="text-xl">Something already happened</h2>
          <p className="mt-1 text-sm">You said someone was hurt, something was damaged or it nearly happened. Report it as an incident now.</p>
          <Button className="mt-3" block size="lg" variant="accent" onClick={() => go('incident', { ...link, answers: take5ToIncident(answers, reference) })}>
            Report an incident
          </Button>
        </section>
      )}

      <section className="border-2 border-line bg-white p-5">
        <h2 className="text-lg">What happens next</h2>
        <p className="mt-1 text-sm">{NEXT[kind]}</p>
        {kind === 'hazard' && !incidentDone && (
          <Button className="mt-3" block variant="secondary" onClick={() => go('incident', { ...link, answers: hazardToIncident(answers) })}>This is an incident</Button>
        )}
      </section>

      <div className="flex flex-col gap-2">
        <Link to="/safety-tool" className="flex min-h-[56px] items-center justify-center border-2 border-graphite bg-graphite px-6 text-[15px] font-bold uppercase tracking-wide text-white hover:bg-gunmetal">
          Back to Safety
        </Link>
        {!queued && <Link to={`/records/${id}`} className="flex min-h-[48px] items-center justify-center text-sm font-semibold underline underline-offset-2">See the full record</Link>}
      </div>
    </div>
  );
}
