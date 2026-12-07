import { clsx } from 'clsx';
import {
  AlertTriangle, Archive, ArrowLeft, CheckCircle2, ClipboardCheck, Construction, ListPlus, Pencil, Plus, Search, Trash2, Truck, Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActionRow, RaiseActionModal } from '../components/actions/ActionsPanel';
import { CustomFieldsEditor, CustomFieldsView, missingRequired, useCustomFields } from '../components/custom/CustomFields';
import {
  Badge, Button, Card, Checkbox, Combobox, EmptyState, ErrorBanner, Field, Input, Modal, PageHeader, Select, Spinner, Textarea,
} from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import {
  ASSET_CATEGORIES, ASSET_CATEGORY, COMPLIANCE_DEFAULTS, SERVICE_KIND, addDays, builtInStatus, dueLight, formatDate, perthToday,
} from '../lib/labels';
import { personOptions, projectOptions } from '../lib/masterData';
import type { AssetCategory, AssetService, ComplianceItem, FormTemplate, Vehicle } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';

type CatFilter = '' | AssetCategory;

/** Worst traffic light across an item's compliance dates. */
export function complianceLight(v: Pick<Vehicle, 'compliance'>) {
  const lights = (v.compliance ?? []).map((c) => dueLight(c.due_date));
  return lights.find((l) => l.key === 'expired') ?? lights.find((l) => l.key === 'soon') ?? lights.find((l) => l.key === 'valid') ?? dueLight(null);
}

/** The published pre-start form for an item's category (falls back to any form that asks for an item). */
export function prestartTemplateFor(templates: FormTemplate[], category: AssetCategory) {
  const pub = templates.filter((t) => t.status === 'published' && t.category === 'plant_prestart' && t.current_version_id);
  return pub.find((t) => t.draft_schema?.settings?.assetCategory === category)
    ?? (category === 'vehicle' || category === 'mobile_plant' ? pub.find((t) => t.draft_schema?.settings?.requireVehicle && !t.draft_schema?.settings?.assetCategory) : undefined)
    ?? null;
}

async function loadPlant() {
  const [vehicles, projects, people, prestarts, templates, types, orgs, jobRoles] = await Promise.all([
    api.listVehicles(), api.listProjects(), api.listDirectory(),
    api.listRecords('plant_prestart', { from: addDays(perthToday(), -30) }).catch(() => []),
    api.listTemplates(), api.listLookupValues('vehicle_types').catch(() => []),
    api.listOrganizations().catch(() => []), api.listJobRoles().catch(() => []),
  ]);
  return { vehicles, projects, people, prestarts: prestarts.filter((r) => r.status !== 'draft'), templates, types: types.filter((t) => t.is_active), orgs, jobRoles };
}
type PlantData = Awaited<ReturnType<typeof loadPlant>>;

/** Plant & Equipment register: mobile plant, vehicles, ladders and electrical. Visibility follows the item's project (enforced in the database). */
export default function PlantPage() {
  const { level, can } = useAuth();
  const full = level('vehicle') >= 4;
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const cat = (params.get('cat') ?? '') as CatFilter;
  const [status, setStatus] = useState<'' | 'in_service' | 'out_of_service' | 'missing' | 'due'>('');
  const [editing, setEditing] = useState<Partial<Vehicle> | null>(null);

  const { data, loading, error, reload } = useAsync(loadPlant, []);
  useEffect(() => api.subscribeChanges(() => { void reload(); }), [reload]);

  const today = perthToday();
  const lastPrestart = (id: string) => data?.prestarts.filter((r) => r.vehicle_id === id).sort((a, b) => (b.record_date ?? '').localeCompare(a.record_date ?? ''))[0];
  const projName = (id: string | null) => { const p = data?.projects.find((x) => x.id === id); return p ? p.code || p.name : 'No project'; };
  const personName = (id: string | null) => data?.people.find((p) => p.id === id)?.full_name;

  const list = useMemo(() => (data?.vehicles ?? []).filter((v) => {
    if (cat && v.category !== cat) return false;
    if (projectId && v.project_id !== projectId) return false;
    if (status === 'missing') return v.is_active && v.daily_prestart_required && v.status === 'in_service' && lastPrestart(v.id)?.record_date !== today;
    if (status === 'due' && !['soon', 'expired'].includes(complianceLight(v).key)) return false;
    if ((status === 'in_service' || status === 'out_of_service') && v.status !== status) return false;
    const s = q.trim().toLowerCase();
    return !s || [v.fleet_number, v.rego, v.vehicle_type, v.make_model, v.serial_number, personName(v.operator_id)].some((x) => x?.toLowerCase().includes(s));
  }), [data, q, projectId, status, cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const focus = params.get('focus');
  if (focus) return <Navigate to={`/plant/${focus}`} replace />;
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load the plant register'} onRetry={reload} />;
  const outCount = data.vehicles.filter((v) => v.status === 'out_of_service').length;
  const dueCount = data.vehicles.filter((v) => ['soon', 'expired'].includes(complianceLight(v).key)).length;
  const countCat = (c: CatFilter) => data.vehicles.filter((v) => !c || v.category === c).length;

  return (
    <div>
      <PageHeader eyebrow="Plant & Equipment" title="Plant Register"
        subtitle={`${data.vehicles.length} items${outCount ? ` · ${outCount} out of service` : ''}${dueCount ? ` · ${dueCount} with compliance due` : ''}`}
        actions={full && <Button icon={<Plus className="h-5 w-5" />} onClick={() => setEditing({ is_active: true, daily_prestart_required: true, status: 'in_service', category: cat || 'mobile_plant', compliance: [] })}>Add item</Button>} />

      {/* Category tabs */}
      <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          {([['', 'All'], ...ASSET_CATEGORIES.map((c) => [c, ASSET_CATEGORY[c]!.label])] as [CatFilter, string][]).map(([k, l]) => (
            <button key={k || 'all'} onClick={() => setParams(k ? { cat: k } : {}, { replace: true })} aria-pressed={cat === k}
              className={clsx('flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap border-2 px-3.5 text-sm font-semibold',
                cat === k ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white text-steel-700 hover:border-steel-300')}>
              {l}<span className={clsx('px-1.5 text-xs', cat === k ? 'bg-white/20' : 'bg-steel-100')}>{countCat(k)}</span>
            </button>
          ))}
          {can('scaffold') && (
            <Link to="/scaffolds" className="flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap border-2 border-steel-200 bg-white px-3.5 text-sm font-semibold text-steel-700 hover:border-steel-300">
              <Construction className="h-4 w-4" />Scaffolding
            </Link>
          )}
        </div>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-steel-500" />
          <Input aria-label="Search plant" placeholder="Asset no., make, rego, serial…" className="pl-10" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Combobox aria-label="Project" clearable placeholder="All projects" value={projectId} onChange={setProjectId} options={projectOptions(data, { openOnly: false })} />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="">Any status</option>
          <option value="missing">Pre-start not done today</option>
          <option value="due">Compliance due or expired</option>
          <option value="out_of_service">Out of service</option>
          <option value="in_service">In service</option>
        </Select>
      </div>

      {!list.length ? (
        <EmptyState icon={<Truck className="h-10 w-10" />} title={data.vehicles.length ? 'Nothing matches' : 'Nothing in the register yet'}
          body={data.vehicles.length ? 'Try clearing the filters.' : full ? 'Add plant, vehicles, ladders and electrical equipment so crews can do pre-starts against them.' : 'Ask your Manager to add items on your project.'} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => {
            const last = lastPrestart(v.id);
            const doneToday = last?.record_date === today;
            const out = v.status === 'out_of_service';
            const tpl = prestartTemplateFor(data.templates, v.category);
            const light = complianceLight(v);
            return (
              <li key={v.id} className={clsx('card flex flex-col overflow-hidden', out && 'ring-2 ring-red-600')}>
                <Link to={`/plant/${v.id}`} className="flex-1 p-4 hover:bg-steel-50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-steel-500">{ASSET_CATEGORY[v.category]?.short}</p>
                      <p className="whitespace-nowrap text-2xl font-bold leading-tight tracking-tight">{v.fleet_number}</p>
                      <p className="truncate text-sm text-steel-600">{[v.make_model || v.vehicle_type, v.rego].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    {out ? <VStatus k="out_of_service" /> : !v.is_active ? <Badge color="slate">Inactive</Badge> : <VStatus k="in_service" />}
                  </div>
                  <p className="mt-2 truncate text-xs text-steel-500">{projName(v.project_id)}{personName(v.operator_id) ? ` · ${personName(v.operator_id)}` : ''}</p>
                  {out && <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-red-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{v.out_of_service_reason ?? 'Tagged out'}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {(v.compliance ?? []).length > 0 && <Badge color={light.color}>Compliance: {light.key === 'soon' ? 'due soon' : light.label.toLowerCase()}</Badge>}
                    <span className={clsx('text-sm font-semibold', doneToday ? 'text-emerald-700' : v.daily_prestart_required && !out ? 'text-amber-700' : 'text-steel-500')}>
                      {doneToday ? <><CheckCircle2 className="mr-1 inline h-4 w-4" />Checked today</> : last ? `Last check ${formatDate(last.record_date)}` : 'No check in 30 days'}
                    </span>
                  </div>
                </Link>
                {tpl && v.is_active && can('plant_prestart', 2) && (
                  <Link to={`/records/new?template=${tpl.id}&vehicle=${v.id}`}
                    className={clsx('flex min-h-[52px] items-center justify-center gap-2 border-t-2 font-bold uppercase tracking-wide',
                      doneToday ? 'border-steel-100 bg-steel-50 text-steel-700' : 'border-steel-900 bg-steel-900 text-white')}>
                    <ClipboardCheck className="h-5 w-5" /> {doneToday ? 'Another check' : v.category === 'ladder' || v.category === 'electrical' ? 'Pre-use check' : 'Do pre-start'}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editing && <VehicleModal v={editing} data={data} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </div>
  );
}

/** One plant item: details, compliance dates, service history, pre-starts and actions. */
export function AssetDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { level, can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const cf = useCustomFields('vehicle');
  const [editing, setEditing] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [service, setService] = useState<Partial<AssetService> | null>(null);
  const [raising, setRaising] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const [plant, services, actions] = await Promise.all([loadPlant(), api.listAssetServices(id).catch(() => []), api.listActions().catch(() => [])]);
    return { ...plant, services, actions: actions.filter((a) => a.vehicle_id === id || (a.source_module === 'plant_prestart' && plant.prestarts.some((r) => r.id === a.submission_id && r.vehicle_id === id))) };
  }, [id]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load this item'} onRetry={reload} />;
  const v = data.vehicles.find((x) => x.id === id);
  if (!v) return <EmptyState icon={<Truck className="h-10 w-10" />} title="Item not found" body="It may have been archived, or it is on a project you can't see." action={<Button onClick={() => nav('/plant')}>Back to the register</Button>} />;
  const full = level('vehicle') >= 4;
  const manage = full || (level('vehicle') >= 3 && !!v.project_id && data.projects.some((p) => p.id === v.project_id));
  const projName = (pid: string | null) => { const p = data.projects.find((x) => x.id === pid); return p ? `${p.code ? `${p.code} – ` : ''}${p.name}` : 'No project (yard)'; };
  const personName = (pid: string | null) => data.people.find((p) => p.id === pid)?.full_name;
  const tpl = prestartTemplateFor(data.templates, v.category);
  const checks = data.prestarts.filter((r) => r.vehicle_id === v.id);

  const setOut = async (out: boolean, reason?: string) => {
    try {
      await api.saveVehicle({ id: v.id, status: out ? 'out_of_service' : 'in_service', out_of_service_reason: out ? reason ?? null : null,
        out_of_service_at: out ? new Date().toISOString() : null, ...(out ? {} : { out_of_service_record_id: null }) });
      toast(out ? `${v.fleet_number} tagged out of service` : `${v.fleet_number} returned to service`);
      setTagging(false);
      void reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div>
      <Link to={`/plant?cat=${v.category}`} className="mb-3 inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-600 hover:text-steel-900">
        <ArrowLeft className="h-4 w-4" /> {ASSET_CATEGORY[v.category]?.label}
      </Link>
      <PageHeader eyebrow={ASSET_CATEGORY[v.category]?.label ?? 'Plant & Equipment'} title={v.fleet_number}
        subtitle={[v.make_model || v.vehicle_type, v.rego, v.serial_number && `S/N ${v.serial_number}`].filter(Boolean).join(' · ') || undefined}
        actions={<>
          {tpl && v.is_active && can('plant_prestart', 2) && <Button icon={<ClipboardCheck className="h-5 w-5" />} onClick={() => nav(`/records/new?template=${tpl.id}&vehicle=${v.id}`)}>
            {v.category === 'ladder' || v.category === 'electrical' ? 'Pre-use check' : 'Do pre-start'}
          </Button>}
          {manage && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>}
        </>} />

      {v.status === 'out_of_service' && (
        <div className="mb-5 flex flex-col gap-3 border-2 border-red-600 bg-red-50 p-4 sm:flex-row sm:items-center">
          <AlertTriangle className="h-6 w-6 shrink-0 text-red-700" />
          <div className="flex-1">
            <p className="font-bold text-red-800">{vLabel('out_of_service')} since {formatDate(v.out_of_service_at)}</p>
            <p className="text-sm text-red-800">{v.out_of_service_reason ?? 'Do not operate.'}</p>
            {v.out_of_service_record_id && <Link className="text-sm font-semibold text-red-800 underline" to={`/records/${v.out_of_service_record_id}`}>Open the check that tagged it out</Link>}
          </div>
          {manage && <Button icon={<Wrench className="h-4 w-4" />} onClick={async () => {
            if (await confirm({ title: 'Return to service', message: `Confirm ${v.fleet_number} has been repaired and is safe to use?`, confirmLabel: 'Return to service' })) await setOut(false);
          }}>Return to service</Button>}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-1">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item k="Category" v={ASSET_CATEGORY[v.category]?.label} />
            <Item k="Type" v={v.vehicle_type} />
            <Item k="Project" v={projName(v.project_id)} />
            <Item k="Usual operator" v={personName(v.operator_id)} />
            <Item k="Daily check" v={v.daily_prestart_required ? 'Required' : 'Not required'} />
            <Item k="Status" v={v.status === 'out_of_service' ? vLabel('out_of_service') : vLabel('in_service')} />
            {v.notes && <div className="col-span-2"><Item k="Notes" v={v.notes} /></div>}
          </dl>
          <CustomFieldsView fields={cf.fields} values={v.custom} className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-steel-100 pt-3 text-sm" />
          <div className="mt-4 flex flex-wrap gap-2 border-t border-steel-100 pt-4">
            {manage && v.status !== 'out_of_service' && <Button size="sm" variant="danger" icon={<AlertTriangle className="h-4 w-4" />} onClick={() => setTagging(true)}>Tag out</Button>}
            {full && <Button size="sm" variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={async () => {
              if (!(await confirm({ title: 'Archive item', message: `Archive ${v.fleet_number}? It leaves the register; its checks, services and history are kept.`, confirmLabel: 'Archive', danger: true }))) return;
              try { await api.saveVehicle({ id: v.id, archived_at: new Date().toISOString(), is_active: false }); toast('Item archived'); nav('/plant'); } catch (e) { toast(errMsg(e), 'error'); }
            }}>Archive</Button>}
          </div>
        </Card>

        <Card title="Compliance" className="lg:col-span-2" padded={false}
          actions={manage ? <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Update dates</Button> : undefined}>
          <ul className="divide-y divide-steel-100">
            {(v.compliance ?? []).map((c) => {
              const l = dueLight(c.due_date);
              return (
                <li key={c.kind + c.label} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3">
                  <span className="flex items-center gap-3">
                    <span className={clsx('h-3 w-3 shrink-0', l.key === 'expired' ? 'bg-red-600' : l.key === 'soon' ? 'bg-amber-400' : l.key === 'valid' ? 'bg-emerald-600' : 'bg-steel-300')} aria-hidden />
                    <span>
                      <span className="block font-bold">{c.label}</span>
                      <span className="block text-xs text-steel-500">{c.due_date ? `Due ${formatDate(c.due_date)}` : 'No date set'}{c.last_done ? ` · last done ${formatDate(c.last_done)}` : ''}</span>
                    </span>
                  </span>
                  <Badge color={l.color}>{l.label}</Badge>
                </li>
              );
            })}
            {!(v.compliance ?? []).length && <li className="px-4 py-6 text-center text-sm text-steel-500">No compliance dates recorded.{manage ? ' Use Update dates to add registration, service or test and tag dates.' : ''}</li>}
          </ul>
        </Card>

        <Card title="Service and maintenance" className="lg:col-span-2" padded={false}
          actions={manage ? <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setService({ kind: 'service', service_date: perthToday() })}>Log service</Button> : undefined}>
          <ul className="divide-y divide-steel-100">
            {data.services.map((s) => (
              <li key={s.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{SERVICE_KIND[s.kind]} · {formatDate(s.service_date)}</p>
                  <div className="flex items-center gap-2">
                    {s.result && <Badge color={s.result === 'pass' ? 'green' : 'red'}>{s.result === 'pass' ? 'Passed' : 'Failed'}</Badge>}
                    {s.next_due && <Badge color={dueLight(s.next_due).color}>Next {formatDate(s.next_due)}</Badge>}
                  </div>
                </div>
                <p className="text-sm text-steel-600">{[s.provider, s.reference].filter(Boolean).join(' · ')}</p>
                {s.notes && <p className="mt-1 text-sm">{s.notes}</p>}
              </li>
            ))}
            {!data.services.length && <li className="px-4 py-6 text-center text-sm text-steel-500">No services logged yet.</li>}
          </ul>
        </Card>

        <Card title="Checks, last 30 days" padded={false}>
          <ul className="divide-y divide-steel-100">
            {checks.slice(0, 10).map((r) => (
              <li key={r.id}><Link to={`/records/${r.id}`} className="flex min-h-[52px] items-center justify-between gap-2 px-4 py-2 hover:bg-steel-50">
                <span className="text-sm"><span className="font-mono text-xs text-steel-600">{r.reference}</span> · {formatDate(r.record_date)}<span className="block text-xs text-steel-500">{personName(r.submitted_by) ?? ''}{r.project_id ? ` · ${projName(r.project_id)}` : ''}</span></span>
                {Number(r.summary?.failed_items) > 0 ? <Badge color="red">{String(r.summary?.failed_items)} failed</Badge> : <Badge color="green">All passed</Badge>}
              </Link></li>
            ))}
            {!checks.length && <li className="px-4 py-6 text-center text-sm text-steel-500">None.</li>}
          </ul>
        </Card>

        <Card title="Actions" className="lg:col-span-3" padded={false}
          actions={can('action', 2) ? <Button size="sm" variant="secondary" icon={<ListPlus className="h-4 w-4" />} onClick={() => setRaising(true)}>Raise action</Button> : undefined}>
          <ul className="divide-y divide-steel-100">
            {data.actions.map((a) => <ActionRow key={a.id} a={a} people={data.people} />)}
            {!data.actions.length && <li className="px-4 py-6 text-center text-sm text-steel-500">No actions on this item.</li>}
          </ul>
        </Card>
      </div>

      {tagging && <TagOutModal v={v} onClose={() => setTagging(false)} onSave={(reason) => setOut(true, reason)} />}
      {editing && <VehicleModal v={v} data={data} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void reload(); }} />}
      {service && <ServiceModal vehicle={v} s={service} onClose={() => setService(null)} onSaved={() => { setService(null); void reload(); }} />}
      {raising && <RaiseActionModal projectId={v.project_id} vehicleId={v.id} onClose={() => setRaising(false)} onSaved={() => { setRaising(false); void reload(); }} />}
    </div>
  );
}

const Item = ({ k, v }: { k: string; v: string | null | undefined }) => (
  <div><dt className="text-xs font-bold uppercase tracking-wider text-steel-500">{k}</dt><dd className="font-semibold text-steel-900">{v || '—'}</dd></div>
);

function TagOutModal({ v, onClose, onSave }: { v: Vehicle; onClose: () => void; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`Tag out ${v.fleet_number}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={async () => { setBusy(true); await onSave(reason.trim()); setBusy(false); }}>Tag out of service</Button></>}>
      <Field label="Reason" required hint="Crews see this when they pick the item for a check.">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Hydraulic leak on boom ram, booked in for repair" />
      </Field>
    </Modal>
  );
}

function ServiceModal({ vehicle, s, onClose, onSaved }: { vehicle: Vehicle; s: Partial<AssetService>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Partial<AssetService>>(s);
  const [bump, setBump] = useState(true);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<AssetService>) => setF((x) => ({ ...x, ...p }));
  const matching = (vehicle.compliance ?? []).find((c) => c.kind === f.kind) ?? (f.kind === 'repair' ? undefined : (vehicle.compliance ?? []).find((c) => c.kind === 'inspection' && f.kind === 'inspection'));
  const save = async () => {
    if (!f.service_date) { toast('Enter the date it was done', 'error'); return; }
    setBusy(true);
    try {
      await api.saveAssetService({ ...f, vehicle_id: vehicle.id });
      if (bump && matching && f.next_due) {
        await api.saveVehicle({ id: vehicle.id, compliance: (vehicle.compliance ?? []).map((c) => (c === matching ? { ...c, due_date: f.next_due!, last_done: f.service_date! } : c)) });
      }
      toast('Service logged');
      onSaved();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Log service · ${vehicle.fleet_number}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save service</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" required>
          <Select value={f.kind ?? 'service'} onChange={(e) => set({ kind: e.target.value as AssetService['kind'] })}>
            {Object.entries(SERVICE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Date done" required><Input type="date" max={perthToday()} value={f.service_date ?? ''} onChange={(e) => set({ service_date: e.target.value })} /></Field>
        <Field label="Result">
          <Select value={f.result ?? ''} onChange={(e) => set({ result: (e.target.value || null) as AssetService['result'] })}>
            <option value="">Not applicable</option><option value="pass">Passed</option><option value="fail">Failed</option>
          </Select>
        </Field>
        <Field label="Next due"><Input type="date" value={f.next_due ?? ''} onChange={(e) => set({ next_due: e.target.value || null })} /></Field>
        <Field label="Done by"><Input value={f.provider ?? ''} onChange={(e) => set({ provider: e.target.value })} placeholder="Workshop or technician" /></Field>
        <Field label="Job or invoice number"><Input value={f.reference ?? ''} onChange={(e) => set({ reference: e.target.value })} /></Field>
      </div>
      <Field label="Notes"><Textarea className="min-h-[64px]" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {matching && f.next_due && (
        <Checkbox label={`Update the ${matching.label.toLowerCase()} due date to ${formatDate(f.next_due)}`} checked={bump} onChange={setBump} />
      )}
    </Modal>
  );
}

function VehicleModal({ v, data, onClose, onSaved }: { v: Partial<Vehicle>; data: PlantData; onClose: () => void; onSaved: () => void }) {
  const { level } = useAuth();
  const full = level('vehicle') >= 4;
  const toast = useToast();
  const cf = useCustomFields('vehicle');
  const [f, setF] = useState<Partial<Vehicle>>(() => ({
    ...v, compliance: v.compliance?.length || v.id ? v.compliance ?? [] : (COMPLIANCE_DEFAULTS[v.category ?? 'mobile_plant'] ?? []).map((c) => ({ ...c, due_date: null })),
  }));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Vehicle>) => setF((x) => ({ ...x, ...p }));
  const setComp = (i: number, p: Partial<ComplianceItem>) => set({ compliance: (f.compliance ?? []).map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const save = async () => {
    if (!f.fleet_number?.trim()) { toast('Asset number is required', 'error'); return; }
    const missing = missingRequired(cf.fields, f.custom);
    if (missing.length) { toast(`Fill in ${missing.join(', ')}`, 'error'); return; }
    setBusy(true);
    try {
      await api.saveVehicle({
        ...(f.id ? { id: f.id } : {}), category: f.category ?? 'mobile_plant', fleet_number: f.fleet_number.trim(), rego: f.rego?.trim() || null,
        vehicle_type: f.vehicle_type || null, make_model: f.make_model?.trim() || null, serial_number: f.serial_number?.trim() || null,
        compliance: (f.compliance ?? []).filter((c) => c.label.trim()).map((c) => ({ ...c, label: c.label.trim() })),
        ...(full || !f.id ? { project_id: f.project_id || null } : {}), operator_id: f.operator_id || null,
        is_active: f.is_active ?? true, daily_prestart_required: f.daily_prestart_required ?? true, notes: f.notes || null,
        ...(cf.fields.length ? { custom: f.custom ?? {} } : {}),
      });
      toast(f.id ? 'Item updated' : 'Item added');
      onSaved();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const people = personOptions({ people: data.people, orgs: data.orgs, jobRoles: data.jobRoles }, { activeOnly: true });
  return (
    <Modal open wide onClose={onClose} title={f.id ? `Edit ${v.fleet_number}` : 'Add plant or equipment'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>{f.id ? 'Save changes' : 'Add to register'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" required>
          <Select value={f.category ?? 'mobile_plant'} disabled={!!f.id && !full} onChange={(e) => {
            const c = e.target.value as AssetCategory;
            set({ category: c, ...(!f.id && !(f.compliance ?? []).some((x) => x.due_date) ? { compliance: (COMPLIANCE_DEFAULTS[c] ?? []).map((x) => ({ ...x, due_date: null })) } : {}) });
          }}>
            {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{ASSET_CATEGORY[c]!.label}</option>)}
          </Select>
        </Field>
        <Field label="Asset number" required><Input value={f.fleet_number ?? ''} onChange={(e) => set({ fleet_number: e.target.value })} placeholder={f.category === 'ladder' ? 'LAD-04' : f.category === 'electrical' ? 'EL-12' : 'EWP-11'} /></Field>
        <Field label="Make and model"><Input value={f.make_model ?? ''} onChange={(e) => set({ make_model: e.target.value })} placeholder="e.g. Genie Z-45" /></Field>
        <Field label="Serial number"><Input value={f.serial_number ?? ''} onChange={(e) => set({ serial_number: e.target.value })} /></Field>
        {(f.category === 'vehicle' || f.category === 'mobile_plant') && (
          <Field label="Rego"><Input value={f.rego ?? ''} onChange={(e) => set({ rego: e.target.value.toUpperCase() })} placeholder="1ABC234" /></Field>
        )}
        <Field label="Type">
          <Select value={f.vehicle_type ?? ''} onChange={(e) => set({ vehicle_type: e.target.value })}>
            <option value="">Select…</option>
            {data.types.map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}
            {f.vehicle_type && !data.types.some((t) => t.label === f.vehicle_type) && <option value={f.vehicle_type}>{f.vehicle_type}</option>}
          </Select>
        </Field>
        <Field label="Project / site">
          <Combobox aria-label="Project / site" clearable placeholder="No project (yard)" disabled={!full && !!f.id} value={f.project_id ?? null}
            onChange={(p) => set({ project_id: p })} options={projectOptions(data)} />
        </Field>
        <Field label="Usual operator">
          <Combobox aria-label="Usual operator" clearable placeholder="Anyone" value={f.operator_id ?? null} onChange={(p) => set({ operator_id: p })} options={people} />
        </Field>
      </div>

      <div className="mt-4">
        <span className="label">Compliance dates</span>
        <p className="mb-2 text-xs text-steel-500">People with full plant access are alerted 14 days before each date.</p>
        <ul className="space-y-2">
          {(f.compliance ?? []).map((c, i) => (
            <li key={i} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
              <Input aria-label="Compliance item" value={c.label} onChange={(e) => setComp(i, { label: e.target.value })} />
              <Input aria-label={`${c.label} due date`} type="date" className="w-[11rem]" value={c.due_date ?? ''} onChange={(e) => setComp(i, { due_date: e.target.value || null })} />
              <button type="button" aria-label={`Remove ${c.label}`} onClick={() => set({ compliance: (f.compliance ?? []).filter((_, j) => j !== i) })}
                className="flex h-11 w-11 items-center justify-center text-steel-500 hover:bg-steel-100 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <Button size="sm" variant="ghost" className="mt-1" icon={<Plus className="h-4 w-4" />}
          onClick={() => set({ compliance: [...(f.compliance ?? []), { kind: 'other', label: '', due_date: null }] })}>Add a date</Button>
      </div>

      <div className="mt-2 space-y-1">
        <Checkbox label="Daily check required" description="Counts on Home when not done on a weekday" checked={f.daily_prestart_required ?? true} onChange={(x) => set({ daily_prestart_required: x })} />
        <Checkbox label="Active" description="Inactive items can't be picked for checks" checked={f.is_active ?? true} onChange={(x) => set({ is_active: x })} />
      </div>
      <Field label="Notes"><Textarea className="min-h-[64px]" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <CustomFieldsEditor fields={cf.fields} lists={cf.lists} values={f.custom ?? {}} onChange={(c) => set({ custom: c })} />
    </Modal>
  );
}

const V_DEFAULT = { in_service: { label: 'In service', color: 'green' }, out_of_service: { label: 'Out of service', color: 'red' } } as const;
const vLabel = (k: keyof typeof V_DEFAULT) => builtInStatus('vehicle', k, V_DEFAULT[k]).label;
function VStatus({ k }: { k: keyof typeof V_DEFAULT }) {
  const st = builtInStatus('vehicle', k, V_DEFAULT[k]);
  return <Badge color={st.color}>{st.label}</Badge>;
}
