import { clsx } from 'clsx';
import { AlertTriangle, CalendarClock, CheckCircle2, ExternalLink, FileUp, History, Link2, Play, Send, Undo2, XCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { DEV_EVENT, DEV_STATUS, hoursLabel, isOverdue, lastRejection, tierLinks } from '../../lib/development';
import { formatDate, formatDateTime, perthToday } from '../../lib/labels';
import type { DevCatalogue, DevCourse, DevEnrolment, DevEnrolmentEvent, DevTier, DirectoryEntry } from '../../lib/types';
import { errMsg } from '../../lib/useAsync';
import { Badge, Button, Combobox, ErrorBanner, Field, Input, Modal, Select, Textarea } from '../ui';

export const nameOf = (people: DirectoryEntry[], id: string | null | undefined) => people.find((p) => p.id === id)?.full_name ?? 'Someone';

/** Thin progress bar: Graphite fill on a light track (no accent colour). */
export function ProgressBar({ pct, label }: { pct: number; label?: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 min-w-[80px] flex-1 bg-steel-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Core courses completed'}>
        <div className="h-full bg-steel-900" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-10 text-right text-sm font-bold tabular-nums text-steel-900">{pct}%</span>
    </div>
  );
}

export function RequirementTag({ core }: { core: boolean }) {
  return (
    <span className={clsx('inline-flex items-center px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider',
      core ? 'bg-steel-900 text-white' : 'border border-steel-300 text-steel-600')}>{core ? 'Core' : 'Elective'}</span>
  );
}

/** Provider · focus area · hours. */
export function CourseMeta({ course, cat }: { course: DevCourse; cat: DevCatalogue }) {
  const focus = cat.focusAreas.find((f) => f.id === course.focus_area_id)?.name;
  return (
    <p className="mt-0.5 text-sm text-steel-600">
      {[course.provider, focus, hoursLabel(course)].filter(Boolean).join(' · ')}
    </p>
  );
}

export function OpenCourse({ course, variant = 'secondary' }: { course: DevCourse; variant?: 'secondary' | 'ghost' | 'primary' }) {
  return (
    <a href={course.external_url} target="_blank" rel="noopener noreferrer">
      <Button size="sm" variant={variant} icon={<ExternalLink className="h-4 w-4" />}>Open on {course.provider}</Button>
    </a>
  );
}

/** Which pathways a course belongs to, and whether it is core or elective there. */
export function pathwaysOf(cat: DevCatalogue, courseId: string) {
  return cat.pathway.filter((p) => p.course_id === courseId && !p.archived_at)
    .map((p) => ({ tier: cat.tiers.find((t) => t.id === p.tier_id)!, core: p.requirement === 'core' }))
    .filter((x) => x.tier).sort((a, b) => a.tier.sort_order - b.tier.sort_order);
}

export type Viewer = 'self' | 'manager';

/**
 * One enrolment with the actions the viewer may take. The database checks every action again.
 *   self:    Open, Mark as started, Submit completion; due date / withdraw on their own self-enrolments.
 *   manager: Verify / Send back, change the due date, withdraw (and submit on someone's behalf for Admin/HR).
 */
export function EnrolmentCard({ e, cat, people, events, viewer, canManage, isAdmin, meId, onChanged }: {
  e: DevEnrolment; cat: DevCatalogue; people: DirectoryEntry[]; events: DevEnrolmentEvent[]; viewer: Viewer; canManage: boolean; isAdmin: boolean; meId: string;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [modal, setModal] = useState<null | 'submit' | 'due' | 'withdraw' | 'reject' | 'history'>(null);
  const [busy, setBusy] = useState(false);
  const course = cat.courses.find((c) => c.id === e.course_id);
  if (!course) return null;
  const overdue = isOverdue(e);
  const rejected = lastRejection(events, e);
  const own = e.profile_id === meId;
  const open = e.status === 'not_started' || e.status === 'in_progress';
  const canEditDates = open && ((own && e.source === 'self') || canManage);
  const canSubmit = open && (own || isAdmin);
  const canVerify = e.status === 'submitted' && canManage && !own;
  const tiers = pathwaysOf(cat, course.id);
  const fromTier = e.pathway_tier_id ? cat.tiers.find((t) => t.id === e.pathway_tier_id) : null;

  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await f(); toast(done); onChanged(); } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(false); }
  };

  return (
    <li className={clsx('border bg-white p-4', overdue ? 'border-red-300 border-l-4 border-l-red-600' : 'border-steel-200')}>
      <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {tiers.map((t) => <span key={t.tier.id} className="text-[11px] font-bold uppercase tracking-wider text-steel-500">{t.tier.name} · {t.core ? 'core' : 'elective'}</span>)}
          </div>
          <p className="mt-0.5 text-[17px] font-bold leading-snug text-steel-900">{course.title}</p>
          <CourseMeta course={course} cat={cat} />
          {!course.is_active && <p className="mt-1 text-xs font-semibold text-steel-500">No longer in the catalogue. Your record stays here.</p>}
        </div>
        <Badge color={overdue ? 'red' : DEV_STATUS[e.status].color}>{overdue ? 'Overdue' : DEV_STATUS[e.status].label}</Badge>
      </div>

      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {e.due_date && open && <div className={clsx('flex gap-1', overdue ? 'font-bold text-red-700' : 'text-steel-700')}><dt>Due</dt><dd>{formatDate(e.due_date)}</dd></div>}
        <div className="flex gap-1 text-steel-700">
          <dt className="sr-only">Source</dt>
          <dd>{e.source === 'self' ? (own ? 'You enrolled' : 'Enrolled themselves') : `Assigned by ${e.assigned_by === meId ? 'you' : nameOf(people, e.assigned_by)}`}{fromTier ? ` (${fromTier.name} pathway)` : ''}</dd>
        </div>
        {e.status === 'completed' && <div className="flex gap-1 text-steel-700"><dt>Completed</dt><dd>{formatDate(e.completed_at)}{e.verified_by ? `, verified by ${e.verified_by === meId ? 'you' : nameOf(people, e.verified_by)}` : ''}</dd></div>}
        {e.status === 'submitted' && <div className="flex gap-1 text-steel-700"><dt>Submitted</dt><dd>{formatDate(e.submitted_at)}</dd></div>}
      </dl>
      {e.note_from_assigner && open && <p className="mt-2 border-l-2 border-steel-300 pl-3 text-sm text-steel-700">{e.note_from_assigner}</p>}
      {rejected && (
        <p className="mt-2 flex gap-2 border-l-4 border-amber-400 bg-amber-50 p-2 text-sm text-steel-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><b>Sent back by {nameOf(people, rejected.actor_id)}:</b> {rejected.comment}</span>
        </p>
      )}
      {(e.status === 'submitted' || e.status === 'completed') && <Evidence e={e} />}

      <div className="mt-3 flex flex-wrap gap-2">
        {canVerify && <>
          <Button size="sm" loading={busy} icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => run(() => api.devVerify(e.id, true, null), 'Completion verified')}>Verify completion</Button>
          <Button size="sm" variant="secondary" icon={<Undo2 className="h-4 w-4" />} onClick={() => setModal('reject')}>Send back</Button>
        </>}
        {open && own && <OpenCourse course={course} variant={e.status === 'not_started' ? 'primary' : 'secondary'} />}
        {e.status === 'not_started' && own && viewer === 'self' && (
          <Button size="sm" variant="secondary" loading={busy} icon={<Play className="h-4 w-4" />} onClick={() => run(() => api.devStart(e.id), 'Marked as started')}>Mark as started</Button>
        )}
        {canSubmit && (own || viewer === 'manager') && <Button size="sm" variant={own && e.status === 'in_progress' ? 'primary' : 'secondary'} icon={<Send className="h-4 w-4" />} onClick={() => setModal('submit')}>{own ? 'Submit completion' : 'Submit on their behalf'}</Button>}
        {!(open && own) && <OpenCourse course={course} variant="ghost" />}
        {canEditDates && <Button size="sm" variant="ghost" icon={<CalendarClock className="h-4 w-4" />} onClick={() => setModal('due')}>Change due date</Button>}
        {canEditDates && <Button size="sm" variant="ghost" icon={<XCircle className="h-4 w-4" />} onClick={() => setModal('withdraw')}>Withdraw</Button>}
        <Button size="sm" variant="ghost" icon={<History className="h-4 w-4" />} onClick={() => setModal('history')}>History</Button>
      </div>

      {modal === 'submit' && <SubmitModal e={e} course={course} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />}
      {modal === 'due' && <DueDateModal e={e} course={course} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />}
      {modal === 'withdraw' && <ReasonModal title={`Withdraw from ${course.title}`} confirm="Withdraw from the course" optional
        hint="The course stays in the history as withdrawn. They can enrol again later."
        onClose={() => setModal(null)} onSubmit={async (c) => { await api.devWithdraw(e.id, c); toast('Withdrawn'); setModal(null); onChanged(); }} />}
      {modal === 'reject' && <ReasonModal title={`Send back ${course.title}`} confirm="Send it back" label="What needs fixing"
        hint="They see this and the course goes back to in progress, so they can submit again."
        onClose={() => setModal(null)} onSubmit={async (c) => { await api.devVerify(e.id, false, c); toast('Sent back'); setModal(null); onChanged(); }} />}
      {modal === 'history' && <HistoryModal e={e} course={course} people={people} onClose={() => setModal(null)} />}
    </li>
  );
}

function Evidence({ e }: { e: DevEnrolment }) {
  const toast = useToast();
  const openFile = async () => {
    try { window.open(await api.fileUrl(e.certificate_file!), '_blank', 'noopener'); } catch (err) { toast(errMsg(err), 'error'); }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {e.certificate_url && <a className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-steel-900 underline" href={e.certificate_url} target="_blank" rel="noopener noreferrer"><Link2 className="h-4 w-4" />Proof of completion</a>}
      {e.certificate_file && <button type="button" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-steel-900 underline" onClick={openFile}><FileUp className="h-4 w-4" />Proof of completion (file)</button>}
      {e.evidence_note && <span className="text-steel-600">“{e.evidence_note}”</span>}
    </div>
  );
}

export function SubmitModal({ e, course, onClose, onDone }: { e: DevEnrolment; course: DevCourse; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const submit = async () => {
    setError(null);
    if (!url.trim() && !file) return setError('Add the link to your proof of completion, or upload it');
    if (url.trim() && !/^https:\/\/\S+$/i.test(url.trim())) return setError('The link must start with https://');
    setBusy(true);
    try {
      const stored = file ? await api.devUploadCertificate(e.id, file) : null;
      await api.devSubmit(e.id, { url: url.trim() || null, file: stored, note: note.trim() || null });
      toast('Submitted. Your manager has been asked to verify it.');
      onDone();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Submit completion"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} icon={<Send className="h-4 w-4" />} onClick={submit}>Send for verification</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-steel-700"><b>{course.title}</b>. Add the free proof of completion from {course.provider}: the link to it, or a PDF or screenshot. You don't need to buy a certificate. Your manager checks it and marks the course complete.</p>
        {error && <ErrorBanner message={error} />}
        <Field label="Link to your proof of completion" hint={`From your ${course.provider} account, once you have passed the course`}>
          <Input type="url" inputMode="url" placeholder="https://" value={url} onChange={(x) => setUrl(x.target.value)} />
        </Field>
        <Field label="Or upload it" hint="PDF, screenshot or photo">
          <input ref={ref} type="file" accept="application/pdf,image/*" className="hidden" onChange={(x) => { setFile(x.target.files?.[0] ?? null); x.target.value = ''; }} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => ref.current?.click()}>{file ? 'Choose a different file' : 'Choose a file'}</Button>
            {file && <span className="text-sm text-steel-700">{file.name}</span>}
          </div>
        </Field>
        <Field label="Note for your manager (optional)"><Textarea value={note} onChange={(x) => setNote(x.target.value)} placeholder="For example: passed with 86%" /></Field>
      </div>
    </Modal>
  );
}

export function DueDateModal({ e, course, onClose, onDone }: { e: DevEnrolment; course: DevCourse; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [due, setDue] = useState(e.due_date ?? '');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try { await api.devSetDueDate(e.id, due || null, comment.trim() || null); toast('Due date changed'); onDone(); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Change due date"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{due ? `Set due date to ${formatDate(due)}` : 'Remove the due date'}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-steel-700"><b>{course.title}</b>{e.due_date ? `, due ${formatDate(e.due_date)} now.` : ', no due date now.'}</p>
        {error && <ErrorBanner message={error} />}
        <Field label="New due date" hint="Leave empty for no due date"><Input type="date" min={perthToday()} value={due} onChange={(x) => setDue(x.target.value)} /></Field>
        <Field label="Reason (optional)"><Input value={comment} onChange={(x) => setComment(x.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function ReasonModal({ title, confirm, label = 'Reason', hint, optional, onClose, onSubmit }: {
  title: string; confirm: string; label?: string; hint?: string; optional?: boolean; onClose: () => void; onSubmit: (comment: string | null) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    if (!optional && !text.trim()) return setError(`Add ${label.toLowerCase()}`);
    setBusy(true); setError(null);
    try { await onSubmit(text.trim() || null); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={title}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={go}>{confirm}</Button></>}>
      <div className="space-y-4">
        {hint && <p className="text-sm text-steel-700">{hint}</p>}
        {error && <ErrorBanner message={error} />}
        <Field label={optional ? `${label} (optional)` : label} required={!optional}><Textarea value={text} onChange={(x) => setText(x.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function HistoryModal({ e, course, people, onClose }: { e: DevEnrolment; course: DevCourse; people: DirectoryEntry[]; onClose: () => void }) {
  const [events, setEvents] = useState<DevEnrolmentEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.listDevEvents([e.id]).then(setEvents).catch((x) => setError(errMsg(x))); }, [e.id]);
  return (
    <Modal open onClose={onClose} title="History" footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <p className="mb-3 text-sm font-bold text-steel-900">{course.title}</p>
      {error && <ErrorBanner message={error} />}
      {!events ? <p className="text-sm text-steel-600">Loading…</p> : <EventList events={events} people={people} />}
    </Modal>
  );
}

export function EventList({ events, people }: { events: DevEnrolmentEvent[]; people: DirectoryEntry[] }) {
  const value = (x: DevEnrolmentEvent, v: string | null) =>
    x.event === 'due_date_changed' ? (v ? formatDate(v) : 'none') : v ? DEV_STATUS[v as keyof typeof DEV_STATUS]?.label ?? v : '';
  return (
    <ol className="space-y-3 border-l-2 border-steel-200 pl-4">
      {events.map((x) => (
        <li key={x.id} className="text-sm">
          <p className="font-bold text-steel-900">{DEV_EVENT[x.event]}
            {x.event === 'status_changed' || x.event === 'due_date_changed' ? <span className="font-normal text-steel-700"> · {value(x, x.from_value)} → {value(x, x.to_value)}</span> : null}
          </p>
          <p className="text-steel-600">{formatDateTime(x.created_at)} · {x.actor_id ? nameOf(people, x.actor_id) : 'Automatic'}</p>
          {x.comment && <p className="mt-0.5 text-steel-800">“{x.comment}”</p>}
        </li>
      ))}
    </ol>
  );
}

/** Manager / Admin: assign courses or a whole pathway to one or more people, with a due date and a note. */
export function AssignModal({ cat, people, candidates, initialPeople = [], initialCourses = [], initialMode = 'courses', onClose, onDone }: {
  cat: DevCatalogue; people: DirectoryEntry[]; candidates: string[]; initialPeople?: string[]; initialCourses?: string[]; initialMode?: 'courses' | 'pathway';
  onClose: () => void; onDone: () => void;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<'courses' | 'pathway'>(initialMode);
  const [who, setWho] = useState<string[]>(initialPeople);
  const [courses, setCourses] = useState<string[]>(initialCourses);
  const [tier, setTier] = useState<string>(cat.tiers[0]?.id ?? '');
  const [due, setDue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tierById = (id: string) => cat.tiers.find((t) => t.id === id) as DevTier;
  const coreCount = tier ? tierLinks(cat, tier).filter((p) => p.requirement === 'core').length : 0;
  const courseOptions = useMemo(() => cat.courses.filter((c) => c.is_active).map((c) => {
    const first = cat.pathway.filter((p) => p.course_id === c.id && !p.archived_at).map((p) => tierById(p.tier_id)).filter(Boolean).sort((a, b) => a.sort_order - b.sort_order)[0];
    return { value: c.id, label: c.title, hint: hoursLabel(c) ?? undefined, group: first?.name ?? 'Other courses', order: first?.sort_order ?? 99 };
  }).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)), [cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setError(null);
    if (!who.length) return setError('Pick at least one person');
    if (mode === 'courses' && !courses.length) return setError('Pick at least one course');
    setBusy(true);
    try {
      const r = mode === 'courses'
        ? await api.devAssignCourses(who, courses, due || null, note.trim() || null)
        : await api.devAssignPathway(who, tier, due || null, note.trim() || null);
      toast(r.created ? `${r.created} ${r.created === 1 ? 'course' : 'courses'} assigned${r.skipped ? `; ${r.skipped} already held` : ''}` : 'Nothing new to assign: they already hold those courses');
      onDone();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  const verb = mode === 'courses'
    ? `Assign ${courses.length || ''} ${courses.length === 1 ? 'course' : 'courses'}`.replace('  ', ' ')
    : `Assign the ${tier ? tierById(tier)?.name : ''} pathway`;
  return (
    <Modal open wide onClose={onClose} title="Assign development"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>{verb}{who.length > 1 ? ` to ${who.length} people` : ''}</Button></>}>
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}
        <div className="flex gap-2" role="radiogroup" aria-label="What to assign">
          {(['courses', 'pathway'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={clsx('min-h-[44px] flex-1 border-2 px-3 text-sm font-bold uppercase tracking-wide', mode === m ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-300 text-steel-700 hover:border-steel-900')}>
              {m === 'courses' ? 'Courses' : 'A whole pathway'}
            </button>
          ))}
        </div>
        <Field label="People" required>
          <Combobox multiple aria-label="People" placeholder="Pick people" value={who} onChange={setWho}
            options={candidates.map((id) => ({ value: id, label: nameOf(people, id) })).sort((a, b) => a.label.localeCompare(b.label))} />
        </Field>
        {mode === 'courses' ? (
          <Field label="Courses" required>
            <Combobox multiple aria-label="Courses" placeholder="Pick courses" value={courses} onChange={setCourses} options={courseOptions} />
          </Field>
        ) : (
          <Field label="Pathway" required hint={`Adds the ${coreCount} core courses. Courses someone already holds are skipped.`}>
            <Select value={tier} onChange={(x) => setTier(x.target.value)}>
              {[...cat.tiers].sort((a, b) => a.sort_order - b.sort_order).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Due date" hint="Optional"><Input type="date" min={perthToday()} value={due} onChange={(x) => setDue(x.target.value)} /></Field>
        </div>
        <Field label="Note to them (optional)"><Textarea value={note} onChange={(x) => setNote(x.target.value)} placeholder="Why this, and anything to know before they start" /></Field>
      </div>
    </Modal>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'red' | 'amber' }) {
  return (
    <div className={clsx('border-l-4 bg-white px-3 py-2', tone === 'red' ? 'border-red-600' : tone === 'amber' ? 'border-amber-400' : 'border-steel-900')}>
      <p className="font-display text-2xl leading-none text-steel-900">{value}</p>
      <p className="mt-1 text-xs font-bold uppercase tracking-wider text-steel-600">{label}</p>
    </div>
  );
}
