import { clsx } from 'clsx';
import { AlertOctagon, ChevronRight, ClipboardCheck, Pencil, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Combobox, Field, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../lib/api';
import { addDays, formatDate, perthToday } from '../../lib/labels';
import { projectOptions } from '../../lib/masterData';
import { useOutbox } from '../../lib/offline/outbox';
import { loadShift, saveShift, type SafetyKind, type Shift } from '../../lib/safetyTool';
import type { Project, RecordRow } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';

const KIND_LABEL: Record<string, string> = { take5: 'Take 5', hazard: 'Hazard', incident: 'Incident' };

/** Shift details: entered once at the start of the shift, then used to fill in every form. */
function ShiftCard({ userId, projects, shift, onSaved }: { userId: string; projects: Project[]; shift: Shift | null; onSaved: (s: Shift) => void }) {
  const [editing, setEditing] = useState(!shift);
  const [projectId, setProjectId] = useState(shift?.projectId ?? (projects.length === 1 ? projects[0]!.id : ''));
  const [area, setArea] = useState(shift?.area ?? '');
  const [supervisor, setSupervisor] = useState(shift?.supervisor ?? '');
  const [err, setErr] = useState<string | null>(null);
  const project = projects.find((p) => p.id === shift?.projectId);

  if (shift && !editing) {
    return (
      <section className="border-2 border-line bg-white p-4" aria-label="Today's shift">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-widest text-steel-500">Today's shift · {formatDate(shift.date)}</p>
            <p className="mt-1 text-base font-bold">{project ? (project.code ? `${project.code} – ${project.name}` : project.name) : 'Project not set'}</p>
            <p className="text-sm text-steel-700">{shift.area || 'Work area not set'} · BCS lead: {shift.supervisor || 'not set'}</p>
          </div>
          <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Change</Button>
        </div>
      </section>
    );
  }
  return (
    <section className="space-y-3 border-2 border-graphite bg-white p-4" aria-label="Shift details">
      <div>
        <h2 className="text-lg">Start of shift</h2>
        <p className="text-sm text-steel-700">Fill this in once. Every Take 5 and report today starts with it.</p>
      </div>
      <Field label="Project or site" required error={err}>
        <Combobox aria-label="Project or site" placeholder="Choose your project" value={projectId || null}
          onChange={(v) => { setProjectId(v ?? ''); setErr(null); }} options={projectOptions({ projects })} />
      </Field>
      <Field label="Work area">
        <Input value={area} placeholder="e.g. Level 3 east, CV-201 transfer tower" onChange={(e) => setArea(e.target.value)} />
      </Field>
      <Field label="BCS lead (supervisor) on shift">
        <Input value={supervisor} placeholder="Name" onChange={(e) => setSupervisor(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button block onClick={() => {
          if (!projectId) { setErr('Choose your project or site'); return; }
          onSaved(saveShift(userId, { projectId, area: area.trim(), supervisor: supervisor.trim() }));
          setEditing(false);
        }}>Save shift details</Button>
        {shift && <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>}
      </div>
      <p className="text-xs text-steel-500">Kept on this phone until the end of the day.</p>
    </section>
  );
}

function BigButton({ to, title, body, icon: Icon, accent }: { to: string; title: string; body: string; icon: typeof ClipboardCheck; accent?: boolean }) {
  return (
    <Link to={to} className={clsx('flex min-h-[96px] items-center gap-4 border-2 px-4 py-3 transition-colors',
      accent ? 'border-hivis-500 bg-hivis-500 text-graphite hover:border-hivis-400 hover:bg-hivis-400' : 'border-graphite bg-graphite text-white hover:bg-gunmetal')}>
      <Icon className="h-10 w-10 shrink-0" strokeWidth={2.2} />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-2xl leading-tight">{title}</span>
        <span className={clsx('block text-sm font-semibold', accent ? 'text-graphite' : 'text-steel-300')}>{body}</span>
      </span>
      <ChevronRight className="h-7 w-7 shrink-0" />
    </Link>
  );
}

/** The Safety home: three big buttons, today's shift and my recent entries. */
export default function SafetyHomePage() {
  const { profile, can } = useAuth();
  const [shift, setShift] = useState<Shift | null>(() => loadShift(profile?.id));
  const { items } = useOutbox();
  const { data } = useAsync(async () => {
    const from = addDays(perthToday(), -14);
    const [projects, a, b] = await Promise.all([
      api.listProjects().then((ps) => ps.filter((p) => p.is_active)).catch(() => [] as Project[]),
      api.listRecords('risk_assessment', { from }).catch(() => [] as RecordRow[]),
      api.listRecords('safety_event', { from }).catch(() => [] as RecordRow[]),
    ]);
    const mine = [...a, ...b].filter((r) => r.submitted_by === profile?.id && ['take5', 'hazard', 'incident'].includes(String(r.summary?.form_kind)))
      .sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 6);
    return { projects, mine };
    // Reload when something saved on the phone has sent.
  }, [profile?.id, items.filter((i) => i.kind === 'record').length]);
  const waiting = items.filter((i) => i.kind === 'record' && i.link);
  const first = profile?.full_name?.split(' ')[0];
  const show = (k: SafetyKind) => (k === 'take5' ? can('risk_assessment', 2) : can('safety_event', 2));

  return (
    <div className="space-y-6">
      <div>
        <span className="bcs-rule" />
        <h1 className="text-3xl">Safety</h1>
        <p className="mt-1 text-steel-700">{first ? `Hi ${first}. ` : ''}Stop, think, then start. If something's not right, raise it.</p>
      </div>

      {profile && data && <ShiftCard key={shift?.date ?? 'new'} userId={profile.id} projects={data.projects} shift={shift} onSaved={setShift} />}

      <div className="space-y-3">
        {show('take5') && <BigButton to="/safety-tool/new/take5" accent title="Take 5" body="Before every task, and when things change" icon={ClipboardCheck} />}
        {show('hazard') && <BigButton to="/safety-tool/new/hazard" title="Report a hazard" body="Something that could hurt someone" icon={TriangleAlert} />}
        {show('incident') && <BigButton to="/safety-tool/new/incident" title="Report an incident" body="Injury, near miss, damage or spill" icon={AlertOctagon} />}
        {!show('take5') && !show('hazard') && !show('incident') && (
          <p className="border-2 border-line bg-white p-4 text-sm">Your account can't add safety records yet. Ask your BCS lead or the HSE team to give you access.</p>
        )}
      </div>

      {(waiting.length > 0 || !!data?.mine.length) && (
        <section>
          <h2 className="mb-2 text-lg">My recent entries</h2>
          <ul className="divide-y divide-line border-2 border-line bg-white">
            {waiting.map((w) => (
              <li key={w.id} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{w.label}</span>
                  <span className="block text-sm text-steel-600">Saved on this phone · number given when it sends</span>
                </span>
              </li>
            ))}
            {data?.mine.map((r) => (
              <li key={r.id}>
                <Link to={`/safety-tool/done/${r.id}`} className="flex min-h-[60px] items-center gap-3 px-4 py-3 hover:bg-concrete">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold tabular-nums">{r.reference} <span className="font-semibold text-steel-600">· {KIND_LABEL[String(r.summary.form_kind)]}</span></span>
                    <span className="block text-sm text-steel-600">
                      {formatDate(r.record_date ?? r.created_at)}{r.linked_from_reference ? ` · raised from ${r.linked_from_reference}` : ''}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-steel-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
