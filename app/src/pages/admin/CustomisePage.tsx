import { clsx } from 'clsx';
import { Archive, ArrowDown, ArrowUp, Copy, Eye, EyeOff, Lock, Pencil, Plus, Power, RotateCcw, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Badge, Button, Card, Checkbox, EmptyState, ErrorBanner, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea, Toggle,
} from '../../components/ui';
import { OPTIONAL_FOR_USERS, SIMPLE_MENU, type NavItem } from '../../components/layout/nav';
import { DEFAULT_TILES, TILES } from '../../components/layout/quickActions';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { ACCESS_LEVEL, LEVEL_NOTE, MODULE_LABEL, ROLE_LABEL, applyStatusLabels } from '../../lib/labels';
import type {
  AccessLevel, AccessProfile, AppModule, AppRole, BadgeColor, CustomEntity, CustomField, CustomFieldType, ModuleKey, ModuleLevels, WorkflowModule, WorkflowPipeline,
} from '../../lib/types';
import { errMsg, useAsync } from '../../lib/useAsync';

type Tab = 'modules' | 'access' | 'fields' | 'statuses';
const ROLES: AppRole[] = ['admin', 'hset', 'project_manager', 'supervisor', 'worker'];
const LEVELS: AccessLevel[] = [0, 1, 2, 3, 4];
const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; const [x] = b.splice(i, 1); b.splice(i + d, 0, x!); return b; };

/** Admin: switch modules on and off, rename and reorder them, set Home tiles, access profiles,
 *  custom fields and the names of built-in statuses. Everything is recorded in the change history. */
export default function CustomisePage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => { const t = params.get('tab'); return (['modules', 'access', 'fields', 'statuses'].includes(t ?? '') ? t : 'modules') as Tab; });
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Settings" title="Customise App"
        subtitle="Make the app fit how you work: which modules are on, what they’re called, who can do what, and the extra details you record." />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { key: 'modules', label: 'Modules & menus' },
        { key: 'access', label: 'Access profiles' },
        { key: 'fields', label: 'Custom fields' },
        { key: 'statuses', label: 'Statuses & due dates' },
      ]} />
      <div className="mt-5">
        {tab === 'modules' && <ModulesTab />}
        {tab === 'access' && <AccessTab />}
        {tab === 'fields' && <FieldsTab />}
        {tab === 'statuses' && <StatusesTab />}
      </div>
      <p className="mt-6 text-sm text-steel-600">
        Rules that send alerts or ask for approvals are in <Link to="/admin/workflow" className="font-semibold underline">Workflow Settings</Link>.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modules & menus
// ---------------------------------------------------------------------------
function ModulesTab() {
  const toast = useToast();
  const auth = useAuth();
  const { data, loading, error, reload } = useAsync(() => api.listModules(), []);
  const [rows, setRows] = useState<AppModule[]>([]);
  useEffect(() => { if (data) setRows(data); }, [data]);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load'} onRetry={reload} />;

  const save = async (m: AppModule, patch: Partial<AppModule>) => {
    try {
      await api.saveModule({ key: m.key, ...patch });
      await Promise.all([reload(), auth.reloadAccess()]);
      toast('Saved');
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const reorder = async (i: number, d: number) => {
    const next = move(rows, i, d);
    setRows(next);
    try {
      await Promise.all(next.map((m, j) => (m.sort_order !== (j + 1) * 10 ? api.saveModule({ key: m.key, sort_order: (j + 1) * 10 }) : null)));
      await Promise.all([reload(), auth.reloadAccess()]);
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <>
      <Card title="Modules" padded={false} className="mb-6">
        <p className="border-b border-steel-100 px-4 py-3 text-sm text-steel-600">
          Switched-off modules disappear for everyone except Admin, and their records can’t be opened. Nothing is deleted — switch it back on to carry on.
          Hidden from the menu means it’s still reachable from the + menu and links.
        </p>
        <ul className="divide-y divide-steel-100">
          {rows.map((m, i) => (
            <li key={m.key} className={clsx('flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap', !m.enabled && 'bg-steel-50')}>
              <div className="flex shrink-0 flex-col">
                <IconBtn label={`Move ${m.label} up`} disabled={i === 0} onClick={() => void reorder(i, -1)}><ArrowUp className="h-4 w-4" /></IconBtn>
              </div>
              <IconBtn label={`Move ${m.label} down`} disabled={i === rows.length - 1} onClick={() => void reorder(i, 1)}><ArrowDown className="h-4 w-4" /></IconBtn>
              <div className="min-w-[12rem] flex-1">
                <Input aria-label={`Name of ${MODULE_LABEL[m.key as WorkflowModule] ?? m.key}`} defaultValue={m.label} key={m.label} maxLength={40}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== m.label) void save(m, { label: v }); else e.target.value = m.label; }} />
                <p className="mt-0.5 truncate text-xs text-steel-500">{m.description}</p>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
                  <Toggle checked={m.show_in_menu} disabled={!m.enabled} onChange={(v) => void save(m, { show_in_menu: v })} label={`Show ${m.label} in the menu`} />
                  {m.show_in_menu ? <Eye className="h-4 w-4 text-steel-500" /> : <EyeOff className="h-4 w-4 text-steel-500" />}<span className="hidden sm:inline">Menu</span>
                </label>
                <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
                  <Toggle checked={m.enabled} onChange={(v) => void save(m, { enabled: v })} label={`${m.label} switched on`} />
                  <Power className={clsx('h-4 w-4', m.enabled ? 'text-emerald-700' : 'text-steel-500')} /><span>{m.enabled ? 'On' : 'Off'}</span>
                </label>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <UserMenuCard />
      <HomeTilesCard />
    </>
  );
}

/** Users get a short, flat menu. The Admin can add items to it; access doesn't change. */
function UserMenuCard() {
  const toast = useToast();
  const theme = useTheme();
  const { moduleLabel } = useAuth();
  const saved = theme.settings.worker_menu ?? [];
  const [busy, setBusy] = useState(false);
  const store = async (next: string[]) => {
    setBusy(true);
    try { await api.saveSettings({ worker_menu: next }); await theme.reload(); toast('Menu saved'); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const label = (n: NavItem) =>
    n.to === '/safety' ? 'Safety overview' : n.to === '/plant' ? 'Plant register' : n.module && !n.fixedLabel ? moduleLabel(n.module) : n.label;
  return (
    <Card title="Menu for Users" className="mb-6">
      <p className="mb-3 text-sm text-steel-600">
        Users see a short menu: {SIMPLE_MENU.map((s) => s.label).join(', ')}. Everything else they can open is linked from Home.
        Tick an item to add it to their menu as well. This doesn’t change what anyone can open.
      </p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {OPTIONAL_FOR_USERS().map((n) => (
          <li key={n.to}>
            <Checkbox label={label(n)} checked={saved.includes(n.to)}
              onChange={(v) => { if (!busy) void store(v ? [...saved, n.to] : saved.filter((x) => x !== n.to)); }} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HomeTilesCard() {
  const toast = useToast();
  const theme = useTheme();
  const { moduleLabel } = useAuth();
  const [role, setRole] = useState<AppRole>('worker');
  const saved = theme.settings.home_tiles?.[role];
  const [keys, setKeys] = useState<string[]>(saved?.length ? saved : DEFAULT_TILES[role]);
  useEffect(() => { const s = theme.settings.home_tiles?.[role]; setKeys(s?.length ? s : DEFAULT_TILES[role]); }, [role, theme.settings.home_tiles]);
  const custom = !!saved?.length;
  const store = async (next: string[] | null) => {
    try {
      const all = { ...(theme.settings.home_tiles ?? {}) };
      if (next) all[role] = next; else delete all[role];
      await api.saveSettings({ home_tiles: all });
      await theme.reload();
      toast(next ? 'Home tiles saved' : 'Back to the built-in tiles');
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const available = TILES.filter((t) => !keys.includes(t.key) && (!t.roles || t.roles.includes(role)));
  const dirty = JSON.stringify(keys) !== JSON.stringify(saved?.length ? saved : DEFAULT_TILES[role]);

  return (
    <Card title="Home screen tiles" actions={
      <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as AppRole)} className="w-auto">
        {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </Select>}>
      <p className="mb-3 text-sm text-steel-600">
        For {ROLE_LABEL[role]}s, the first three are the big buttons at the top of Home, and all of them are in the + menu on phones.
        A tile only shows if the person can use that module.
        {custom ? '' : ' Using the built-in set.'}
      </p>
      <ol className="mb-3 space-y-2">
        {keys.map((k, i) => {
          const t = TILES.find((x) => x.key === k);
          if (!t) return null;
          return (
            <li key={k} className="flex items-center gap-2 rounded-lg border-2 border-steel-200 bg-white px-3 py-1.5">
              <t.icon className="h-5 w-5 shrink-0 text-steel-600" />
              <span className="flex-1 font-semibold">{t.label}{t.module && <span className="ml-2 text-xs font-normal text-steel-500">{moduleLabel(t.module)}</span>}</span>
              {t.accent && <Badge color="orange" dot={false}>Accent</Badge>}
              <IconBtn label={`Move ${t.label} up`} disabled={i === 0} onClick={() => setKeys(move(keys, i, -1))}><ArrowUp className="h-4 w-4" /></IconBtn>
              <IconBtn label={`Move ${t.label} down`} disabled={i === keys.length - 1} onClick={() => setKeys(move(keys, i, 1))}><ArrowDown className="h-4 w-4" /></IconBtn>
              <IconBtn label={`Remove ${t.label}`} onClick={() => setKeys(keys.filter((x) => x !== k))}><X className="h-4 w-4 text-red-600" /></IconBtn>
            </li>
          );
        })}
      </ol>
      {available.length > 0 && (
        <Field label="Add a tile">
          <Select value="" onChange={(e) => e.target.value && setKeys([...keys, e.target.value])}>
            <option value="">Choose…</option>
            {available.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </Select>
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        <Button icon={<Save className="h-4 w-4" />} disabled={!dirty || !keys.length} onClick={() => void store(keys)}>Save tiles</Button>
        {custom && <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => void store(null)}>Use built-in tiles</Button>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Access profiles
// ---------------------------------------------------------------------------
function AccessTab() {
  const toast = useToast();
  const confirm = useConfirm();
  const auth = useAuth();
  const { data, loading, error, reload } = useAsync(async () => {
    const [profiles, modules, people] = await Promise.all([api.listAccessProfiles(), api.listModules(), api.listProfiles()]);
    return { profiles, modules, people };
  }, []);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<ModuleLevels>({});
  const [meta, setMeta] = useState({ name: '', description: '' });
  const [showArchived, setShowArchived] = useState(false);
  const current = data?.profiles.find((p) => p.id === selected) ?? data?.profiles.find((p) => !p.archived_at) ?? null;
  useEffect(() => {
    if (current) { setDraft(current.levels); setMeta({ name: current.name, description: current.description ?? '' }); }
  }, [current?.id, current?.levels]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load'} onRetry={reload} />;
  const list = data.profiles.filter((p) => showArchived || !p.archived_at);
  const usedBy = (p: AccessProfile) => data.people.filter((x) => x.is_active && (p.base_role ? x.role === p.base_role && !x.access_profile_id : x.access_profile_id === p.id)).length;
  const dirty = !!current && (JSON.stringify(draft) !== JSON.stringify(current.levels) || meta.name !== current.name || meta.description !== (current.description ?? ''));

  const create = async (from?: AccessProfile) => {
    try {
      const base = from ?? null;
      let name = base ? `${base.name.replace(/^Default – /, '')} (copy)` : 'New profile';
      for (let n = 2; data.profiles.some((p) => !p.archived_at && p.name.toLowerCase() === name.toLowerCase()); n++) name = `${base ? base.name.replace(/^Default – /, '') : 'New profile'} ${n}`;
      const p = await api.saveAccessProfile({ name, description: null, levels: base ? { ...base.levels } : { ...(data.profiles.find((x) => x.base_role === 'worker')?.levels ?? {}) } });
      await reload();
      setSelected(p.id);
      toast('Profile created — set its levels, then save');
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const save = async () => {
    if (!current) return;
    try {
      await api.saveAccessProfile({ id: current.id, levels: draft, name: meta.name.trim(), description: meta.description.trim() || null });
      await Promise.all([reload(), auth.reloadAccess()]);
      toast('Access saved — it applies the next time each person opens the app');
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
      <div>
        <Card padded={false}>
          <ul className="divide-y divide-steel-100">
            {list.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setSelected(p.id)} aria-pressed={current?.id === p.id}
                  className={clsx('flex min-h-[56px] w-full items-center justify-between gap-2 px-4 py-2 text-left',
                    current?.id === p.id ? 'bg-steel-900 text-white' : 'hover:bg-steel-50', p.archived_at && 'opacity-60')}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className={clsx('text-xs', current?.id === p.id ? 'text-steel-300' : 'text-steel-500')}>
                      {p.base_role ? 'Role default' : p.archived_at ? 'Archived' : 'Custom'} · {usedBy(p)} {usedBy(p) === 1 ? 'person' : 'people'}
                    </span>
                  </span>
                  {p.base_role && <Lock className="h-4 w-4 shrink-0 opacity-60" />}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => void create()}>New profile</Button>
          {current && <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={() => void create(current)}>Copy</Button>}
        </div>
        <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm text-steel-600">
          <input type="checkbox" className="h-5 w-5" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
        <p className="mt-3 text-sm text-steel-600">
          Admin always has full access. Everyone starts with their role’s default. Choose a different profile, or tweak single modules, on the person’s page in <Link to="/people" className="font-semibold underline">People</Link>.
        </p>
      </div>

      {current ? (
        <Card title={current.base_role ? `Default for ${ROLE_LABEL[current.base_role]}s` : 'Custom profile'}
          actions={!current.base_role && (current.archived_at
            ? <Button size="sm" variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={async () => { await api.saveAccessProfile({ id: current.id, archived_at: null }); void reload(); }}>Restore</Button>
            : <Button size="sm" variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={async () => {
              const n = usedBy(current);
              if (!(await confirm({ title: 'Archive profile', message: n ? `${n} ${n === 1 ? 'person uses' : 'people use'} this profile. They’ll go back to their role’s default access.` : 'Archive this profile?', confirmLabel: 'Archive' }))) return;
              try { await api.saveAccessProfile({ id: current.id, archived_at: new Date().toISOString() }); await Promise.all([reload(), auth.reloadAccess()]); toast('Profile archived'); } catch (e) { toast(errMsg(e), 'error'); }
            }}>Archive</Button>)}>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} disabled={!!current.base_role} /></Field>
            <Field label="What it’s for"><Input value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></Field>
          </div>
          <LevelGrid modules={data.modules} levels={draft} onChange={setDraft} />
          <div className="sticky bottom-20 mt-4 flex flex-wrap gap-2 lg:bottom-4">
            <Button icon={<Save className="h-4 w-4" />} disabled={!dirty} onClick={() => void save()}>Save access</Button>
            {dirty && <Button variant="secondary" onClick={() => { setDraft(current.levels); setMeta({ name: current.name, description: current.description ?? '' }); }}>Undo changes</Button>}
          </div>
        </Card>
      ) : <EmptyState title="No profiles yet" />}
    </div>
  );
}

/** One row per module with a 0–4 picker. `inherited` shows what applies when a level isn't set (person tweaks). */
export function LevelGrid({ modules, levels, onChange, inherited }: {
  modules: AppModule[]; levels: ModuleLevels; onChange: (l: ModuleLevels) => void; inherited?: ModuleLevels;
}) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-steel-600">
        {LEVELS.map((l) => <span key={l}><b>{l} {ACCESS_LEVEL[l].label}</b> – {ACCESS_LEVEL[l].hint}</span>)}
      </div>
      <ul className="divide-y divide-steel-100 rounded-lg border-2 border-steel-200">
        {modules.map((m) => {
          const set = levels[m.key];
          const value = (set ?? inherited?.[m.key] ?? 0) as AccessLevel;
          const note = LEVEL_NOTE[m.key]?.[value];
          return (
            <li key={m.key} className={clsx('flex flex-wrap items-center gap-2 px-3 py-2', !m.enabled && 'bg-steel-50')}>
              <div className="min-w-[10rem] flex-1">
                <p className="font-semibold">{m.label}{!m.enabled && <span className="ml-2 text-xs font-normal text-steel-500">(switched off)</span>}</p>
                <p className="text-xs text-steel-500">{note ?? ACCESS_LEVEL[value].hint}{inherited && set === undefined ? ' · from profile' : ''}</p>
              </div>
              <div className="flex" role="radiogroup" aria-label={`${m.label} access`}>
                {LEVELS.map((l) => (
                  <button key={l} type="button" role="radio" aria-checked={value === l} title={ACCESS_LEVEL[l].label}
                    onClick={() => onChange({ ...levels, [m.key]: l })}
                    className={clsx('min-h-[44px] min-w-[3.25rem] border-2 border-l-0 px-1.5 text-xs font-bold uppercase first:border-l-2',
                      value !== l ? 'border-steel-200 bg-white text-steel-600 hover:bg-steel-50'
                        : inherited && set === undefined ? 'border-steel-400 bg-steel-400 text-white' : 'border-steel-900 bg-steel-900 text-white')}>
                    {ACCESS_LEVEL[l].short}
                  </button>
                ))}
                {inherited && set !== undefined && (
                  <button type="button" onClick={() => { const n = { ...levels }; delete n[m.key]; onChange(n); }} title="Use the profile’s level"
                    className="ml-1 flex min-h-[44px] min-w-[44px] items-center justify-center text-steel-500 hover:text-steel-900" aria-label={`Clear ${m.label} tweak`}>
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Custom fields
// ---------------------------------------------------------------------------
export const ENTITY_LABEL: Record<CustomEntity, string> = {
  person: 'People', project: 'Projects & sites', vehicle: 'Vehicles & plant', action: 'Actions', investigation: 'Investigations', scaffold: 'Scaffolds',
};
const TYPE_LABEL: Record<CustomFieldType, string> = {
  text: 'Short text', long_text: 'Long text', number: 'Number', date: 'Date', yes_no: 'Yes / No',
  select: 'Pick one', multi_select: 'Pick several', email: 'Email', phone: 'Phone', url: 'Web link',
};
const codeFrom = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'f_$1').slice(0, 40) || 'field';

function FieldsTab() {
  const toast = useToast();
  const [entity, setEntity] = useState<CustomEntity>('person');
  const [editing, setEditing] = useState<Partial<CustomField> | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const [fields, lists] = await Promise.all([api.listCustomFields(), api.listLookupLists()]);
    return { fields, lists };
  }, []);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load'} onRetry={reload} />;
  const fields = data.fields.filter((f) => f.entity === entity && (showArchived || !f.archived_at));
  const set = async (f: CustomField, patch: Partial<CustomField>) => {
    try { await api.saveCustomField({ id: f.id, ...patch }); await reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {(Object.keys(ENTITY_LABEL) as CustomEntity[]).map((e) => (
          <button key={e} type="button" onClick={() => setEntity(e)} aria-pressed={entity === e}
            className={clsx('min-h-[44px] border-2 px-3 text-sm font-bold', entity === e ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white text-steel-700')}>
            {ENTITY_LABEL[e]} <span className="opacity-70">{data.fields.filter((f) => f.entity === e && !f.archived_at).length}</span>
          </button>
        ))}
      </div>
      <Card title={`Extra fields on ${ENTITY_LABEL[entity].toLowerCase()}`} padded={false}
        actions={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ entity, field_type: 'text', options: [], required: false, self_editable: false, sort_order: (fields.length + 1) * 10 })}>Add field</Button>}>
        {fields.length ? (
          <ul className="divide-y divide-steel-100">
            {fields.map((f, i) => (
              <li key={f.id} className={clsx('flex flex-wrap items-center gap-2 px-4 py-2.5', f.archived_at && 'opacity-60')}>
                <div className="min-w-[12rem] flex-1">
                  <p className="font-semibold">{f.label}{f.required && <span className="text-red-700"> *</span>}</p>
                  <p className="text-xs text-steel-500">{TYPE_LABEL[f.field_type]} · code <span className="font-mono">{f.key}</span>
                    {f.entity === 'person' && (f.self_editable ? ' · the person can fill it in' : ' · Admin only')}{f.archived_at ? ' · archived' : ''}</p>
                </div>
                <IconBtn label={`Move ${f.label} up`} disabled={i === 0} onClick={() => void Promise.all([set(f, { sort_order: fields[i - 1]!.sort_order }), set(fields[i - 1]!, { sort_order: f.sort_order === fields[i - 1]!.sort_order ? f.sort_order + 1 : f.sort_order })])}><ArrowUp className="h-4 w-4" /></IconBtn>
                <IconBtn label={`Edit ${f.label}`} onClick={() => setEditing(f)}><Pencil className="h-4 w-4" /></IconBtn>
                {f.archived_at
                  ? <IconBtn label={`Restore ${f.label}`} onClick={() => void set(f, { archived_at: null })}><RotateCcw className="h-4 w-4" /></IconBtn>
                  : <IconBtn label={`Archive ${f.label}`} onClick={() => void set(f, { archived_at: new Date().toISOString() })}><Archive className="h-4 w-4" /></IconBtn>}
              </li>
            ))}
          </ul>
        ) : <p className="px-4 py-6 text-sm text-steel-600">No extra fields yet. Add the details you want to record that the app doesn’t have, for example a fuel card number on vehicles or a shirt size on people.</p>}
      </Card>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm text-steel-600">
        <input type="checkbox" className="h-5 w-5" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived fields
      </label>
      <p className="mt-2 text-sm text-steel-600">Archiving hides a field but keeps what’s already been entered. Fields on forms (safety events, audits, pre-starts…) are set up in <Link to="/admin/templates" className="font-semibold underline">Form Templates</Link>.</p>
      {editing && <FieldEditor field={editing} lists={data.lists} taken={data.fields.filter((f) => f.entity === editing.entity).map((f) => f.key)}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </>
  );
}

function FieldEditor({ field, lists, taken, onClose, onSaved }: {
  field: Partial<CustomField>; lists: { key: string; name: string }[]; taken: string[]; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Partial<CustomField>>(field);
  const [optText, setOptText] = useState((field.options ?? []).join('\n'));
  const [codeTouched, setCodeTouched] = useState(!!field.id);
  const isNew = !field.id;
  const picks = f.field_type === 'select' || f.field_type === 'multi_select';
  const save = async () => {
    const options = optText.split('\n').map((o) => o.trim()).filter(Boolean);
    if (!f.label?.trim()) { toast('Give the field a name', 'error'); return; }
    if (picks && !options.length && !f.lookup_list_key) { toast('Add the choices, or pick a list', 'error'); return; }
    if (isNew && taken.includes(f.key ?? '')) { toast('That code is already used — change it', 'error'); return; }
    try {
      await api.saveCustomField({ ...f, label: f.label.trim(), options: picks ? options : [], lookup_list_key: picks ? f.lookup_list_key ?? null : null });
      toast('Field saved');
      onSaved();
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  return (
    <Modal open onClose={onClose} title={isNew ? `New field on ${ENTITY_LABEL[f.entity!].toLowerCase()}` : `Edit ${field.label}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void save()}>Save field</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required>
          <Input value={f.label ?? ''} autoFocus onChange={(e) => setF({ ...f, label: e.target.value, key: isNew && !codeTouched ? codeFrom(e.target.value) : f.key })} />
        </Field>
        <Field label="Code" hint={isNew ? 'Used in workflow rules and exports. Can’t be changed later.' : 'Can’t be changed.'}>
          <Input value={f.key ?? ''} disabled={!isNew} className="font-mono" onChange={(e) => { setCodeTouched(true); setF({ ...f, key: codeFrom(e.target.value) }); }} />
        </Field>
        <Field label="Type">
          <Select value={f.field_type} onChange={(e) => setF({ ...f, field_type: e.target.value as CustomFieldType })}>
            {(Object.keys(TYPE_LABEL) as CustomFieldType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </Select>
        </Field>
        <Field label="Help text"><Input value={f.help_text ?? ''} onChange={(e) => setF({ ...f, help_text: e.target.value || null })} /></Field>
      </div>
      {picks && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Choices (one per line)"><Textarea rows={5} value={optText} onChange={(e) => setOptText(e.target.value)} disabled={!!f.lookup_list_key} /></Field>
          <Field label="…or use a list" hint="Lists are managed in Workflow Settings › Lists.">
            <Select value={f.lookup_list_key ?? ''} onChange={(e) => setF({ ...f, lookup_list_key: e.target.value || null })}>
              <option value="">Use the choices typed here</option>
              {lists.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
            </Select>
          </Field>
        </div>
      )}
      <div className="mt-2 space-y-2">
        <Checkbox checked={!!f.required} onChange={(v) => setF({ ...f, required: v })} label="Must be filled in" description="Asked for when the record is saved." />
        {f.entity === 'person' && <Checkbox checked={!!f.self_editable} onChange={(v) => setF({ ...f, self_editable: v })} label="People can fill this in themselves"
          description="Otherwise only Admin can change it." />}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Built-in statuses and due dates
// ---------------------------------------------------------------------------
const STATUS_MODULES: WorkflowModule[] = ['investigation', 'action', 'vehicle', 'scaffold'];
const COLORS: BadgeColor[] = ['slate', 'blue', 'amber', 'orange', 'green', 'red', 'purple'];

function StatusesTab() {
  const toast = useToast();
  const theme = useTheme();
  const { moduleLabel } = useAuth();
  const { data, loading, error, reload } = useAsync(() => api.listPipelines(), []);
  const [edits, setEdits] = useState<Record<string, WorkflowPipeline>>({});
  const pipes = useMemo(() => STATUS_MODULES.map((m) => edits[m] ?? data?.find((p) => p.module === m)).filter(Boolean) as WorkflowPipeline[], [data, edits]);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load'} onRetry={reload} />;
  const days = async (k: 'action_due_days' | 'investigation_due_days' | 'defect_due_days', v: number) => {
    if (!Number.isInteger(v) || v < 1 || v > 365) { toast('Use a number of days from 1 to 365', 'error'); return; }
    try { await api.saveSettings({ [k]: v }); await theme.reload(); toast('Saved'); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <>
      <Card title="Default due dates" className="mb-6">
        <p className="mb-3 text-sm text-steel-600">Used when nobody picks a date. People can still choose another date.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Actions (days after raised)"><Input type="number" inputMode="numeric" min={1} max={365} defaultValue={theme.settings.action_due_days ?? 7}
            onBlur={(e) => void days('action_due_days', Number(e.target.value))} /></Field>
          <Field label="Investigations (days after the event)"><Input type="number" inputMode="numeric" min={1} max={365} defaultValue={theme.settings.investigation_due_days ?? 14}
            onBlur={(e) => void days('investigation_due_days', Number(e.target.value))} /></Field>
          <Field label="Scaffold defects (days after inspection)"><Input type="number" inputMode="numeric" min={1} max={365} defaultValue={theme.settings.defect_due_days ?? 7}
            onBlur={(e) => void days('defect_due_days', Number(e.target.value))} /></Field>
        </div>
      </Card>

      <p className="mb-3 text-sm text-steel-600">These statuses are built into how each module works, so you can rename and recolour them but not add or remove them.
        Statuses for form-based modules (safety events, reports, audits…) are edited in <Link to="/admin/workflow" className="font-semibold underline">Workflow Settings › Pipelines</Link>.</p>
      <div className="grid gap-5 md:grid-cols-2">
        {pipes.map((p) => {
          const dirty = !!edits[p.module];
          return (
            <Card key={p.module} title={moduleLabel(p.module)}>
              <ul className="space-y-2">
                {p.statuses.map((st, i) => (
                  <li key={st.key} className="flex items-center gap-2">
                    <Input aria-label={`Name for ${st.key}`} value={st.label} maxLength={40}
                      onChange={(e) => setEdits({ ...edits, [p.module]: { ...p, statuses: p.statuses.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) } })} />
                    <Select aria-label={`Colour for ${st.key}`} value={st.color} className="w-32"
                      onChange={(e) => setEdits({ ...edits, [p.module]: { ...p, statuses: p.statuses.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) } })}>
                      {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                    <Badge color={st.color}>{st.label || st.key}</Badge>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex gap-2">
                <Button size="sm" disabled={!dirty} icon={<Save className="h-4 w-4" />} onClick={async () => {
                  if (p.statuses.some((s) => !s.label.trim())) { toast('Every status needs a name', 'error'); return; }
                  try {
                    await api.savePipeline({ ...p, statuses: p.statuses.map((s) => ({ ...s, label: s.label.trim() })) });
                    const next = { ...edits }; delete next[p.module]; setEdits(next);
                    const fresh = await api.listPipelines();
                    applyStatusLabels(fresh);
                    await reload();
                    toast('Statuses saved');
                  } catch (e) { toast(errMsg(e), 'error'); }
                }}>Save</Button>
                {dirty && <Button size="sm" variant="secondary" onClick={() => { const next = { ...edits }; delete next[p.module]; setEdits(next); }}>Undo</Button>}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-steel-200 bg-white text-steel-600 hover:bg-steel-50 disabled:opacity-30">
      {children}
    </button>
  );
}

export type { ModuleKey };
