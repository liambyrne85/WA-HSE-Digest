import { AlertOctagon, ArrowLeft, Link2, RefreshCw } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { FormRenderer, type Answers } from '../../components/forms/FormRenderer';
import { Button, Combobox, ErrorBanner, Field, Spinner } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../lib/api';
import { projectOptions } from '../../lib/masterData';
import { newId } from '../../lib/id';
import { submitOrQueue } from '../../lib/offline/outbox';
import {
  fitAnswers, hazardToIncident, isSafetyKind, loadSafetyForm, loadShift, SAFETY_NOUN, SAFETY_TITLE, shiftAnswers, take5Flags, type SafetyKind,
} from '../../lib/safetyTool';
import type { Project, RecordRow } from '../../lib/types';
import { errMsg, useAsync } from '../../lib/useAsync';

/** What a form can be opened with: answers carried from another form, and the record it was raised from. */
export interface SafetyFormState {
  answers?: Answers;
  projectId?: string;
  linkedFromId?: string;
  linkedFromRef?: string | null;
}
/** What the confirmation screen is told. */
export interface SafetyDoneState {
  kind: SafetyKind;
  answers: Answers;
  projectId: string;
  reference: string | null;
  queued: boolean;
  linkedFromRef?: string | null;
}

const SUBMIT: Record<SafetyKind, string> = { take5: 'Submit Take 5', hazard: 'Send hazard report', incident: 'Send incident report' };

export default function SafetyFormPage() {
  const { kind: kindParam } = useParams();
  const kind: SafetyKind = isSafetyKind(kindParam) ? kindParam : 'take5';
  const loc = useLocation();
  // Remount on every visit so "This is an incident" starts the incident form afresh.
  return <SafetyForm key={`${kind}:${loc.key}`} kind={kind} carried={(loc.state ?? {}) as SafetyFormState} />;
}

function SafetyForm({ kind, carried }: { kind: SafetyKind; carried: SafetyFormState }) {
  const nav = useNavigate();
  const { profile } = useAuth();
  const shift = loadShift(profile?.id);
  const [recordId] = useState(newId);
  const [projectId, setProjectId] = useState(carried.projectId ?? shift?.projectId ?? '');
  const [projectError, setProjectError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const last = useRef<Answers>({});

  const { data, loading, error } = useAsync(async () => {
    const [form, projects] = await Promise.all([
      loadSafetyForm(kind),
      api.listProjects().then((ps) => ps.filter((p) => p.is_active)).catch(() => [] as Project[]),
    ]);
    const schema = form.version.schema;
    const initial = { ...fitAnswers(schema, shiftAnswers(kind, shift)), ...fitAnswers(schema, carried.answers ?? {}) };
    if (!projectId && projects.length === 1) setProjectId(projects[0]!.id);
    return { ...form, projects, initial };
  }, [kind]);

  const save = async (answers: Answers) => {
    if (!data) return;
    last.current = answers;
    if (data.version.schema.settings?.requireProject && !projectId) {
      setProjectError('Choose the project or site');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      const res = await submitOrQueue<RecordRow>({
        id: recordId, kind: 'record', label: SAFETY_TITLE[kind].replace(/^Report an? /, '').replace(/^./, (c) => c.toUpperCase()),
        payload: { id: recordId, template_version_id: data.version.id, project_id: projectId || null, vehicle_id: null,
          linked_from_id: carried.linkedFromId ?? null, answers, status: 'submitted', isNew: true },
        link: `/safety-tool/done/${recordId}`,
      });
      const done: SafetyDoneState = { kind, answers, projectId, reference: res.result?.reference ?? null, queued: res.queued, linkedFromRef: carried.linkedFromRef };
      nav(`/safety-tool/done/${recordId}`, { replace: true, state: done });
    } catch (e) {
      // Not sent and not kept: say so, keep everything filled in and let them try again.
      setSaveError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not open the form'} />;
  const schema = data.version.schema;

  return (
    <div>
      <div className="mb-4 flex items-start gap-3">
        <Link to="/safety-tool" aria-label="Back to Safety" className="flex h-12 w-12 shrink-0 items-center justify-center border-2 border-graphite bg-white">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <span className="bcs-rule !mb-2" />
          <h1 className="text-3xl leading-none">{SAFETY_TITLE[kind]}</h1>
          {carried.linkedFromId && (
            <p className="mt-2 inline-flex items-center gap-1.5 bg-white px-2 py-1 text-sm font-semibold">
              <Link2 className="h-4 w-4" /> Raised from {carried.linkedFromRef ?? 'your last entry'}
            </p>
          )}
        </div>
      </div>
      <FormRenderer
        schema={schema}
        initialAnswers={data.initial}
        busy={busy}
        submitLabel={SUBMIT[kind]}
        submitVariant="accent"
        onSubmit={(a) => void save(a)}
        notice={kind === 'take5' ? (a) => (take5Flags(schema, a).length > 0 ? (
          <div role="alert" className="mt-2 flex items-start gap-2 border-2 border-graphite bg-warning px-3 py-2 text-graphite">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="text-sm"><span className="font-display text-base">Stop. Make it safe or raise it.</span><br />
              Don't start until it's fixed. Submit this Take 5 and you can report the hazard straight after.</p>
          </div>
        ) : null) : undefined}
        footer={(a) => (
          <>
            {kind === 'take5' && take5Flags(schema, a).length > 0 && a['q-t5-decision'] === 'Safe to start' && (
              <p className="border-2 border-graphite bg-white p-3 text-sm font-semibold">You answered No or Unsure above. Fix it first, or choose “Stopped and told the BCS lead”.</p>
            )}
            {kind === 'hazard' && (
              <div className={a['q-hz-harm'] === 'yes' ? 'border-2 border-graphite bg-warning p-4' : 'border-2 border-line bg-white p-4'}>
                <p className="mb-2 text-sm font-semibold">{a['q-hz-harm'] === 'yes'
                  ? 'Someone was hurt, something was damaged or it nearly happened. Report it as an incident instead.'
                  : 'Has someone been hurt, or did it nearly happen?'}</p>
                <Button variant={a['q-hz-harm'] === 'yes' ? 'primary' : 'secondary'} block disabled={busy}
                  onClick={() => nav('/safety-tool/new/incident', { state: {
                    answers: hazardToIncident(a), projectId, linkedFromId: carried.linkedFromId, linkedFromRef: carried.linkedFromRef,
                  } satisfies SafetyFormState })}>
                  This is an incident
                </Button>
              </div>
            )}
            {saveError && (
              <div role="alert" className="border-2 border-red-600 bg-white p-4">
                <p className="font-display text-base text-red-600">Not sent</p>
                <p className="mt-1 text-sm">Your {SAFETY_NOUN[kind]} was not saved. Everything you filled in is still here.</p>
                <p className="mt-1 text-xs text-steel-600">Reason: {saveError}</p>
                <Button className="mt-3" block variant="primary" icon={<RefreshCw className="h-4 w-4" />} loading={busy} onClick={() => void save(last.current)}>Try again</Button>
              </div>
            )}
          </>
        )}
        header={
          <div className="space-y-3 border-2 border-line bg-white p-4">
            <p className="text-sm"><span className="font-semibold text-steel-600">Reported by</span> <span className="font-bold">{profile?.full_name ?? 'you'}</span></p>
            <Field label="Project or site" required={!!schema.settings?.requireProject} error={projectError}>
              <Combobox aria-label="Project or site" placeholder="Choose your project" value={projectId || null}
                onChange={(v) => { setProjectId(v ?? ''); setProjectError(null); }} options={projectOptions({ projects: data.projects })} />
            </Field>
          </div>
        }
      />
    </div>
  );
}
