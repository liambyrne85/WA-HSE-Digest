import { clsx } from 'clsx';
import { AlertTriangle, ArrowDown, ArrowUp, Pencil, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { CourseMeta, OpenCourse } from '../components/development/DevParts';
import { Badge, Button, Checkbox, ErrorBanner, Field, Input, Modal, Select, Textarea } from '../components/ui';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { tierLinks } from '../lib/development';
import type { DevCatalogue, DevCourse, DevEnrolment, DevLevel, DevRequirement } from '../lib/types';
import { errMsg } from '../lib/useAsync';

const LEVELS: Record<DevLevel, string> = { introductory: 'Introductory', intermediate: 'Intermediate', advanced: 'Advanced' };

/** Admin/HR: keep the course list current. Courses are deactivated, never deleted, so people's records stay. */
export function DevelopmentCatalogueTab({ cat, enrolments, reload }: { cat: DevCatalogue; enrolments: DevEnrolment[]; reload: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<Partial<DevCourse> | null>(null);
  const [view, setView] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const tiers = [...cat.tiers].sort((a, b) => a.sort_order - b.sort_order);
  const count = (cid: string) => enrolments.filter((e) => e.course_id === cid && e.status !== 'withdrawn').length;
  const match = (c: DevCourse) => !q.trim() || c.title.toLowerCase().includes(q.trim().toLowerCase()) || c.external_url.includes(q.trim().toLowerCase());
  const unlinked = cat.courses.filter((c) => c.is_active && !cat.pathway.some((p) => p.course_id === c.id && !p.archived_at) && match(c));
  const inactive = cat.courses.filter((c) => !c.is_active && match(c));

  const act = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await f(); toast(done); reload(); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const move = (tierId: string, idx: number, dir: -1 | 1) => {
    const links = tierLinks(cat, tierId, { includeInactive: true });
    const a = links[idx]; const b = links[idx + dir];
    if (!a || !b || a.requirement !== b.requirement) return;
    void act(async () => {
      await api.saveDevPathwayCourse({ tier_id: tierId, course_id: a.course_id, requirement: a.requirement, sort_order: b.sort_order });
      await api.saveDevPathwayCourse({ tier_id: tierId, course_id: b.course_id, requirement: b.requirement, sort_order: a.sort_order === b.sort_order ? a.sort_order + dir : a.sort_order });
    }, 'Order changed');
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-3 border-l-4 border-amber-400 bg-amber-50 p-3 text-sm text-steel-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <p>Alison renames and retires courses without notice. Open every link once before people start using the pathways, and check them each quarter.
          When a course disappears, deactivate it here: it leaves the catalogue and everyone's record of it stays.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ provider: 'Alison', is_active: true, is_diploma: false })}>Add a course</Button>
        <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <span className="sr-only">Search the catalogue</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
          <Input className="pl-9" placeholder="Search title or link" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Select aria-label="Show" className="w-auto" value={view} onChange={(e) => setView(e.target.value)}>
          <option value="">Every pathway</option>
          {tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          <option value="unlinked">Not in a pathway</option>
          <option value="inactive">Deactivated</option>
        </Select>
      </div>

      {tiers.filter((t) => !view || view === t.id).map((t) => {
        const links = tierLinks(cat, t.id, { includeInactive: true });
        const shown = links.map((l, i) => ({ l, i })).filter(({ l }) => match(l.course));
        return (
          <section key={t.id}>
            <div className="mb-2 flex items-end justify-between gap-2 border-b-2 border-steel-900 pb-2">
              <h2 className="text-xl text-steel-900">{t.name}</h2>
              <span className="text-sm font-bold text-steel-500">{links.filter((l) => l.requirement === 'core' && l.course.is_active).length} core · {links.filter((l) => l.requirement === 'elective' && l.course.is_active).length} elective</span>
            </div>
            <ul className="divide-y divide-steel-100 border border-steel-200 bg-white">
              {shown.map(({ l, i }) => (
                <li key={l.id} className={clsx('flex flex-wrap items-center gap-3 px-3 py-2', !l.course.is_active && 'bg-steel-50')}>
                  <div className="flex flex-col">
                    <button type="button" aria-label={`Move ${l.course.title} up`} disabled={busy || links[i - 1]?.requirement !== l.requirement} onClick={() => move(t.id, i, -1)}
                      className="flex h-[22px] w-11 items-center justify-center text-steel-600 hover:bg-steel-100 disabled:opacity-25"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Move ${l.course.title} down`} disabled={busy || links[i + 1]?.requirement !== l.requirement} onClick={() => move(t.id, i, 1)}
                      className="flex h-[22px] w-11 items-center justify-center text-steel-600 hover:bg-steel-100 disabled:opacity-25"><ArrowDown className="h-4 w-4" /></button>
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <p className="font-bold text-steel-900">{l.course.title} {!l.course.is_active && <Badge color="slate">Deactivated</Badge>}</p>
                    <CourseMeta course={l.course} cat={cat} />
                    <p className="text-xs text-steel-500">{count(l.course_id)} enrolled</p>
                  </div>
                  <Select aria-label={`${l.course.title}: core or elective`} className="w-auto" value={l.requirement} disabled={busy}
                    onChange={(e) => act(() => api.saveDevPathwayCourse({ tier_id: t.id, course_id: l.course_id, requirement: e.target.value as DevRequirement }), 'Pathway updated')}>
                    <option value="core">Core</option><option value="elective">Elective</option>
                  </Select>
                  <OpenCourse course={l.course} variant="ghost" />
                  <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(l.course)}>Edit</Button>
                  <Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} disabled={busy}
                    onClick={async () => {
                      if (!(await confirm({ title: 'Take this course off the pathway', message: `${l.course.title} comes off the ${t.name} pathway. It stays in the catalogue and in people's records.`, confirmLabel: 'Take it off the pathway' }))) return;
                      void act(() => api.saveDevPathwayCourse({ tier_id: t.id, course_id: l.course_id, requirement: l.requirement, archived_at: new Date().toISOString() }), 'Taken off the pathway');
                    }}>Take off pathway</Button>
                </li>
              ))}
              {!shown.length && <li className="px-3 py-4 text-sm text-steel-500">No courses match.</li>}
            </ul>
          </section>
        );
      })}

      {[['unlinked', 'Not in a pathway', unlinked], ['inactive', 'Deactivated', inactive]].map(([key, title, list]) => (
        (!view || view === key) && (list as DevCourse[]).length > 0 && (
          <section key={key as string}>
            <h2 className="mb-2 border-b-2 border-steel-900 pb-2 text-xl text-steel-900">{title as string}</h2>
            <ul className="divide-y divide-steel-100 border border-steel-200 bg-white">
              {(list as DevCourse[]).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <div className="min-w-[200px] flex-1"><p className="font-bold text-steel-900">{c.title}</p><CourseMeta course={c} cat={cat} /><p className="text-xs text-steel-500">{count(c.id)} enrolled</p></div>
                  <OpenCourse course={c} variant="ghost" />
                  <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(c)}>Edit</Button>
                </li>
              ))}
            </ul>
          </section>
        )
      ))}

      {edit && <CourseModal cat={cat} initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function CourseModal({ cat, initial, onClose, onSaved }: { cat: DevCatalogue; initial: Partial<DevCourse>; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [c, setC] = useState<Partial<DevCourse>>(initial);
  const [focusAreas, setFocusAreas] = useState(cat.focusAreas);
  const [newFocus, setNewFocus] = useState('');
  const tiers = [...cat.tiers].sort((a, b) => a.sort_order - b.sort_order);
  const current = (tierId: string) => cat.pathway.find((p) => p.tier_id === tierId && p.course_id === initial.id && !p.archived_at)?.requirement ?? '';
  const [links, setLinks] = useState<Record<string, DevRequirement | ''>>(Object.fromEntries(tiers.map((t) => [t.id, current(t.id)])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof DevCourse>(k: K, v: DevCourse[K]) => setC((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  const save = async () => {
    setError(null);
    if (!c.title?.trim()) return setError('Add the course title');
    if (!/^https:\/\/\S+$/i.test(c.external_url?.trim() ?? '')) return setError('The course link must start with https://');
    if (c.est_hours_min != null && c.est_hours_max != null && c.est_hours_min > c.est_hours_max) return setError('The shortest time is more than the longest');
    setBusy(true);
    try {
      let focusId = c.focus_area_id ?? null;
      if (newFocus.trim()) { const f = await api.saveDevFocusArea(newFocus); focusId = f.id; setFocusAreas((x) => [...x, f]); }
      const { created_at: _a, updated_at: _b, ...rest } = c;
      const saved = await api.saveDevCourse({ ...rest, focus_area_id: focusId, title: c.title.trim(), external_url: c.external_url!.trim(), provider: c.provider?.trim() || 'Alison' });
      for (const t of tiers) {
        const want = links[t.id];
        const had = current(t.id);
        if (want === had) continue;
        const existing = cat.pathway.find((p) => p.tier_id === t.id && p.course_id === saved.id);
        const order = Math.max(0, ...cat.pathway.filter((p) => p.tier_id === t.id).map((p) => p.sort_order)) + 10;
        await api.saveDevPathwayCourse(want
          ? { tier_id: t.id, course_id: saved.id, requirement: want, archived_at: null, sort_order: existing && !existing.archived_at ? existing.sort_order : order }
          : { tier_id: t.id, course_id: saved.id, requirement: existing?.requirement ?? 'elective', archived_at: new Date().toISOString() });
      }
      toast(initial.id ? 'Course saved' : 'Course added');
      onSaved();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Modal open wide onClose={onClose} title={initial.id ? 'Edit course' : 'Add a course'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{initial.id ? 'Save the course' : 'Add the course'}</Button></>}>
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <Field label="Title" required><Input value={c.title ?? ''} onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Provider"><Input value={c.provider ?? ''} onChange={(e) => set('provider', e.target.value)} /></Field>
          <Field label="Course link" required hint="The course page on the provider's site. People open it in a new tab."><Input type="url" inputMode="url" placeholder="https://" value={c.external_url ?? ''} onChange={(e) => set('external_url', e.target.value)} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Focus area">
            <Select value={c.focus_area_id ?? ''} onChange={(e) => set('focus_area_id', e.target.value || null)} disabled={!!newFocus.trim()}>
              <option value="">None</option>
              {focusAreas.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
          </Field>
          <Field label="Or a new focus area"><Input value={newFocus} onChange={(e) => setNewFocus(e.target.value)} placeholder="For example: Plant and logistics" /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Level">
            <Select value={c.level ?? ''} onChange={(e) => set('level', (e.target.value || null) as DevLevel | null)}>
              <option value="">Not set</option>
              {(Object.keys(LEVELS) as DevLevel[]).map((l) => <option key={l} value={l}>{LEVELS[l]}</option>)}
            </Select>
          </Field>
          <Field label="Hours, shortest"><Input type="number" min={0} step={0.5} value={c.est_hours_min ?? ''} onChange={(e) => set('est_hours_min', num(e.target.value))} /></Field>
          <Field label="Hours, longest"><Input type="number" min={0} step={0.5} value={c.est_hours_max ?? ''} onChange={(e) => set('est_hours_max', num(e.target.value))} /></Field>
        </div>
        <Checkbox checked={!!c.is_diploma} onChange={(v) => set('is_diploma', v)} label="This is a diploma" description="Diplomas are longer courses with more modules" />
        <Field label="Description (optional)"><Textarea value={c.description ?? ''} onChange={(e) => set('description', e.target.value || null)} /></Field>
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-steel-900">Pathways</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {tiers.map((t) => (
              <Field key={t.id} label={t.name}>
                <Select value={links[t.id] ?? ''} onChange={(e) => setLinks((x) => ({ ...x, [t.id]: e.target.value as DevRequirement | '' }))}>
                  <option value="">Not on this pathway</option><option value="core">Core</option><option value="elective">Elective</option>
                </Select>
              </Field>
            ))}
          </div>
        </fieldset>
        <Checkbox checked={c.is_active !== false} onChange={(v) => set('is_active', v)} label="In the catalogue"
          description="Untick when the provider retires the course. It leaves the catalogue and people's records of it stay." />
      </div>
    </Modal>
  );
}
