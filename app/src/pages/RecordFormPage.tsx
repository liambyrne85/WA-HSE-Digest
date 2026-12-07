import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FormRenderer, type Answers } from '../components/forms/FormRenderer';
import { Badge, Combobox, ErrorBanner, Field, Spinner } from '../components/ui';
import { assetOptions, projectOptions } from '../lib/masterData';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { ASSET_CATEGORY, MODULE_LABEL, MODULE_ROUTE } from '../lib/labels';
import { newId } from '../lib/id';
import { submitOrQueue } from '../lib/offline/outbox';
import { ACTION_KEY, InlineActionEditor, isInlineActionKey, type InlineAction } from '../components/actions/InlineAction';
import { useAuth } from '../contexts/AuthContext';
import type { RecordRow } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';


/** Fill in a new record (/records/new?template=…) or edit a draft / returned record (/records/:id/edit). */
export default function RecordFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const templateId = params.get('template');
  const nav = useNavigate();
  const toast = useToast();
  const [projectId, setProjectId] = useState<string>('');
  const [projectError, setProjectError] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState<string>(params.get('vehicle') ?? '');
  const [vehicleError, setVehicleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recordId] = useState(() => id ?? newId());

  const { data, loading, error } = useAsync(async () => {
    const [projects, vehicles] = await Promise.all([
      api.listProjects().then((ps) => ps.filter((p) => p.is_active)),
      api.listVehicles().then((vs) => vs.filter((v) => v.is_active)).catch(() => []),
    ]);
    if (id) {
      const d = await api.getRecord(id);
      if (!d) throw new Error('Record not found');
      setProjectId(d.record.project_id ?? '');
      setVehicleId(d.record.vehicle_id ?? '');
      return { version: d.version, answers: d.record.answers as Answers, record: d.record, projects, vehicles };
    }
    const t = await api.getTemplate(templateId ?? '');
    if (!t?.current_version_id) throw new Error('That form is not published');
    const version = await api.getTemplateVersion(t.current_version_id);
    if (!version) throw new Error('That form is not published');
    const preVehicle = vehicles.find((v) => v.id === params.get('vehicle'));
    if (preVehicle?.project_id && projects.some((p) => p.id === preVehicle.project_id)) setProjectId(preVehicle.project_id);
    else if (projects.length === 1) setProjectId(projects[0]!.id);
    return { version, answers: {} as Answers, record: null, projects, vehicles };
  }, [id, templateId]);

  const { profile } = useAuth();
  const settings = data?.version.schema.settings;
  const module0 = data?.version.category;
  const actionsAllowed = module0 === 'audit' || module0 === 'field_leadership';
  const { data: assignable } = useAsync(async () => (actionsAllowed ? api.listAssignable(projectId || null).catch(() => []) : []), [projectId, actionsAllowed]);

  const save = async (rawAnswers: Answers, requested: 'draft' | 'submitted') => {
    if (!data) return;
    // Actions raised from No / Fail answers: kept with a draft, created when submitted.
    const qLabel = (qid: string) => data.version.schema.sections.flatMap((s) => s.questions).find((q) => q.id === qid)?.label ?? '';
    const inline = Object.entries(rawAnswers).filter(([k, v]) => isInlineActionKey(k) && (v as InlineAction | undefined)?.enabled)
      .map(([k, v]) => ({ qid: k.replace(/__action$/, ''), a: v as InlineAction }))
      .filter(({ qid }) => ['no', 'fail'].includes(String(rawAnswers[qid])));
    if (requested === 'submitted') {
      const missing = inline.find(({ a }) => !a.title.trim() || !a.assignee_id || !a.due_date);
      if (missing) { toast(`Finish the action for “${qLabel(missing.qid)}” (who it's assigned to), or remove it`, 'error'); return; }
    }
    const answers = requested === 'submitted' ? Object.fromEntries(Object.entries(rawAnswers).filter(([k]) => !isInlineActionKey(k))) : rawAnswers;
    // A leader correcting a record that's already in progress keeps its current status.
    const inProgress = data.record && !['draft', 'rejected', 'returned'].includes(data.record.status);
    const status = inProgress ? data.record!.status : requested;
    if (requested === 'submitted' && data.version.schema.settings?.requireProject && !projectId) {
      setProjectError('Choose the project or site');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (requested === 'submitted' && data.version.schema.settings?.requireVehicle && !vehicleId) {
      setVehicleError('Choose the item you checked');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Raise each inline action (queued behind the record when offline, so it never arrives first).
    async function raiseInline(queueOnly: boolean) {
      let n = 0;
      for (const { qid, a } of inline) {
        const answer = String(rawAnswers[qid]) === 'fail' ? 'Fail' : 'No';
        await submitOrQueue({ id: `raise-${a.id}`, kind: 'action_raise', label: `Action · ${a.title}`,
          payload: { id: a.id, submission_id: recordId, title: a.title.trim(), description: `Raised from “${qLabel(qid)}” answered ${answer}.`,
            priority: a.priority, assignee_id: a.assignee_id, due_date: a.due_date }, link: `/records/${recordId}` }, { queueOnly })
          .then(() => { n++; })
          .catch((e) => toast(`Action “${a.title}” not raised: ${errMsg(e)}`, 'error'));
      }
      return n;
    }
    setBusy(true);
    try {
      const input = { id: recordId, template_version_id: data.version.id, project_id: projectId || null, vehicle_id: vehicleId || null, answers, status, isNew: !id };
      let row: RecordRow;
      if (!id) {
        // New records work with no coverage: kept on the phone and sent when back in range.
        const fleet = data.vehicles.find((v) => v.id === vehicleId)?.fleet_number;
        const res = await submitOrQueue<RecordRow>({ id: recordId, kind: 'record', label: `${data.version.name}${fleet ? ` · ${fleet}` : ''}${status === 'draft' ? ' (draft)' : ''}`,
          payload: input, link: `/records/${recordId}` });
        if (res.queued) {
          if (requested === 'submitted') await raiseInline(true);
          toast(`Saved on this phone${inline.length && requested === 'submitted' ? ` with ${inline.length} action${inline.length === 1 ? '' : 's'}` : ''}. It will send by itself when you have coverage.`);
          nav(MODULE_ROUTE[data.version.category as keyof typeof MODULE_ROUTE] ?? '/', { replace: true });
          return;
        }
        row = res.result!;
      } else row = await api.saveRecord(input);
      const raised = requested === 'submitted' ? await raiseInline(false) : 0;
      toast(inProgress ? `${row.reference} updated` : status === 'draft' ? `Draft saved (${row.reference})` : `${row.reference} submitted${raised ? ` with ${raised} action${raised === 1 ? '' : 's'}` : ''}`);
      nav(`/records/${row.id}`, { replace: true });
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Not found'} />;
  const module = data.version.category as keyof typeof MODULE_LABEL;
  const back = data.record ? `/records/${data.record.id}` : MODULE_ROUTE[module] ?? '/';

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-start gap-3">
        <Link to={back} aria-label="Back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white text-steel-600 shadow-card hover:text-steel-900">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{MODULE_LABEL[module]}{data.record?.reference ? ` · ${data.record.reference}` : ''}</p>
          <h1 className="text-3xl font-bold uppercase leading-tight">{data.version.name}</h1>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge color="slate" dot={false}>Form v{data.version.version}</Badge>
            {data.record?.submitted_at && ['draft', 'rejected', 'returned'].includes(data.record.status) && <Badge color="amber">Returned for changes</Badge>}
          </div>
        </div>
      </div>
      <FormRenderer
        schema={data.version.schema}
        initialAnswers={data.answers}
        busy={busy}
        submitLabel={data.record && !['draft', 'rejected', 'returned'].includes(data.record.status) ? 'Save changes'
          : data.record?.submitted_at ? 'Resubmit' : 'Submit'}
        onSubmit={(a) => save(a, 'submitted')}
        onSaveDraft={!data.record || data.record.status === 'draft' ? (a) => save(a, 'draft') : undefined}
        negativeExtra={actionsAllowed ? (q, answers, setAnswer) => (
          <InlineActionEditor q={q} value={answers[ACTION_KEY(q.id)] as InlineAction | undefined} onChange={(v) => setAnswer(ACTION_KEY(q.id), v)}
            people={assignable ?? []} meId={profile?.id} />
        ) : undefined}
        header={
          <div className="space-y-4 rounded-xl border-2 border-steel-200 bg-white p-4">
            {(settings?.requireVehicle || settings?.assetCategory || vehicleId) && (
              <div>
                <Field label={settings?.assetCategory ? ASSET_CATEGORY[settings.assetCategory]?.short ?? 'Item' : 'Plant or equipment'} required={!!settings?.requireVehicle} error={vehicleError}>
                  <Combobox aria-label="Plant or equipment" placeholder="Search asset number, make or rego" value={vehicleId || null}
                    clearable={!settings?.requireVehicle}
                    onChange={(id) => {
                      const v = data.vehicles.find((x) => x.id === id);
                      setVehicleId(id ?? ''); setVehicleError(null);
                      if (v?.project_id && data.projects.some((p) => p.id === v.project_id)) { setProjectId(v.project_id); setProjectError(null); }
                    }}
                    options={assetOptions({ assets: data.vehicles, projects: data.projects }, settings?.assetCategory)
                      .map((o) => (data.vehicles.find((v) => v.id === o.value)?.status === 'out_of_service' ? { ...o, hint: `OUT OF SERVICE${o.hint ? ` · ${o.hint}` : ''}` } : o))} />
                </Field>
                {data.vehicles.find((v) => v.id === vehicleId)?.status === 'out_of_service' && (
                  <p className="mt-2 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    Tagged out of service: {data.vehicles.find((v) => v.id === vehicleId)?.out_of_service_reason ?? 'see the vehicle register'}. Do not operate until it is returned to service.
                  </p>
                )}
                {!data.vehicles.length && <p className="mt-2 text-xs text-steel-500">Nothing in the plant register on your projects yet. Ask your Manager to add it.</p>}
              </div>
            )}
            <Field label="Project / site" required={!!settings?.requireProject} error={projectError}>
              <Combobox aria-label="Project / site" placeholder="Select project" clearable={!settings?.requireProject} value={projectId || null}
                onChange={(v) => { setProjectId(v ?? ''); setProjectError(null); }} options={projectOptions({ projects: data.projects })} />
            </Field>
            {!data.projects.length && <p className="mt-2 text-xs text-steel-500">No active projects available to you yet.</p>}
          </div>
        }
      />
    </div>
  );
}
