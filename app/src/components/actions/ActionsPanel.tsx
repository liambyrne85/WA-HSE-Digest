import { clsx } from 'clsx';
import { ArrowRight, ListChecks, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { addDays, daysUntil, formatDate, perthToday, builtInStatus } from '../../lib/labels';
import type { Action, ActionPriority, DirectoryEntry } from '../../lib/types';
import { errMsg, useAsync } from '../../lib/useAsync';
import { Badge, Button, Card, Combobox, Field, Input, Modal, Textarea } from '../ui';
import { assetOptions, loadMasterData, projectOptions } from '../../lib/masterData';

export const PRIORITY: Record<ActionPriority, { label: string; color: 'red' | 'amber' | 'slate'; on: string }> = {
  high: { label: 'High', color: 'red', on: 'border-red-600 bg-red-600 text-white' },
  medium: { label: 'Medium', color: 'amber', on: 'border-amber-400 bg-amber-400 text-steel-900' },
  low: { label: 'Low', color: 'slate', on: 'border-steel-600 bg-steel-600 text-white' },
};

export const isOverdue = (a: Action) => a.status === 'open' && (daysUntil(a.due_date) ?? 0) < 0;

export function ActionStatusBadge({ a }: { a: Action }) {
  if (a.status !== 'open') {
    const st = builtInStatus('action', a.status, a.status === 'closed' ? { label: 'Closed', color: 'green' } : { label: 'Cancelled', color: 'slate' });
    return <Badge color={st.color}>{st.label}</Badge>;
  }
  const d = daysUntil(a.due_date) ?? 0;
  if (d < 0) return <Badge color="red">{-d}d overdue</Badge>;
  if (d === 0) return <Badge color="amber">Due today</Badge>;
  const open = builtInStatus('action', 'open', { label: 'Open', color: 'blue' });
  return <Badge color={open.color}>{open.label}</Badge>;
}

export function ActionRow({ a, people, showSource }: { a: Action; people: DirectoryEntry[]; showSource?: boolean }) {
  const who = people.find((p) => p.id === a.assignee_id)?.full_name ?? 'Team member';
  return (
    <li>
      <Link to={`/actions/${a.id}`} className={clsx('flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-steel-50', isOverdue(a) && 'bg-red-50 hover:bg-red-100')}>
        <div className="min-w-0 flex-1">
          <p className={clsx('font-bold', isOverdue(a) ? 'text-red-800' : 'text-steel-900')}><span className="mr-2 font-mono text-sm text-brand-700">{a.reference}</span>{a.title}</p>
          <p className="truncate text-xs text-steel-500">
            {[who, a.status === 'closed' ? `closed ${formatDate(a.closed_at)}` : `due ${formatDate(a.due_date)}`, showSource ? a.source_reference : null, `${PRIORITY[a.priority].label} priority`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <ActionStatusBadge a={a} />
        <ArrowRight className="h-4 w-4 shrink-0 text-steel-500" />
      </Link>
    </li>
  );
}

/** Actions raised on a record (incident, audit, field leadership) or an investigation. */
export function ActionsPanel({ submissionId, investigationId, projectId, canRaise, title = 'Actions', emptyText }: {
  submissionId?: string; investigationId?: string; projectId: string | null; canRaise: boolean; title?: string; emptyText?: string;
}) {
  const [raising, setRaising] = useState(false);
  const { data, reload } = useAsync(async () => {
    const [actions, people] = await Promise.all([api.listActions({ submissionId, investigationId }), api.listDirectory()]);
    return { actions, people };
  }, [submissionId, investigationId]);
  useEffect(() => api.subscribeChanges(() => { void reload(); }), [reload]);
  const open = data?.actions.filter((a) => a.status === 'open').length ?? 0;
  return (
    <Card title={<span className="flex items-center gap-2"><ListChecks className="h-5 w-5" />{title}{data ? ` (${open} open)` : ''}</span>} padded={false}
      actions={canRaise ? <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setRaising(true)}>Raise action</Button> : undefined}>
      <ul className="divide-y divide-steel-100">
        {data?.actions.map((a) => <ActionRow key={a.id} a={a} people={data.people} />)}
        {data && !data.actions.length && <li className="px-4 py-5 text-sm text-steel-500">{emptyText ?? `No actions raised yet.${canRaise ? ' Raise one to assign a fix to someone with a due date.' : ''}`}</li>}
      </ul>
      {raising && data && (
        <RaiseActionModal submissionId={submissionId} investigationId={investigationId} projectId={projectId}
          onClose={() => setRaising(false)} onSaved={() => { setRaising(false); void reload(); }} />
      )}
    </Card>
  );
}

/**
 * Raise an action. From a record or investigation it inherits the project;
 * raised on its own (Home, Actions, a plant item or scaffold) it can name a project and a plant item.
 */
export function RaiseActionModal({ submissionId, investigationId, projectId: fixedProject, vehicleId, scaffoldId, onClose, onSaved }: {
  submissionId?: string; investigationId?: string; projectId: string | null; vehicleId?: string; scaffoldId?: string;
  onClose: () => void; onSaved: (a: Action) => void;
}) {
  const { profile } = useAuth();
  const standalone = !submissionId && !investigationId;
  const [projectPick, setProjectPick] = useState<string | null>(fixedProject);
  const [assetPick, setAssetPick] = useState<string | null>(vehicleId ?? null);
  const projectId = standalone ? projectPick : fixedProject;
  const { data: md } = useAsync(() => (standalone ? loadMasterData() : Promise.resolve(null)), [standalone]);
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const dueDays = useTheme().settings.action_due_days ?? 7;
  const [due, setDue] = useState(addDays(perthToday(), dueDays));
  const [priority, setPriority] = useState<ActionPriority>('medium');
  const [busy, setBusy] = useState(false);
  const { data: people } = useAsync(() => api.listAssignable(projectId), [projectId]);
  const sorted = people ?? [];
  const save = async () => {
    if (!title.trim()) { toast('Say what needs to be done', 'error'); return; }
    if (!assignee) { toast('Choose who the action is assigned to', 'error'); return; }
    setBusy(true);
    try {
      const a = await api.raiseAction({ submission_id: submissionId ?? null, investigation_id: investigationId ?? null,
        ...(standalone ? { project_id: projectId, vehicle_id: scaffoldId ? null : assetPick, scaffold_id: scaffoldId ?? null } : {}), title: title.trim(),
        description: description.trim() || null, assignee_id: assignee, due_date: due, priority });
      toast(`${a.reference} raised and assigned`);
      onSaved(a);
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open drawer onClose={onClose} title="Raise action"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button size="lg" loading={busy} onClick={save}>Raise and assign</Button></>}>
      <div className="space-y-4">
        <Field label="Action" required><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fit kick plates to lift 4, bays 3–5" autoFocus /></Field>
        <Field label="Details"><Textarea className="min-h-[72px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What needs doing and what good looks like" /></Field>
        {standalone && !scaffoldId && md && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project">
              <Combobox aria-label="Project" clearable placeholder="No project" value={projectPick} onChange={setProjectPick} options={projectOptions(md)} />
            </Field>
            <Field label="Plant or equipment">
              <Combobox aria-label="Plant or equipment" clearable placeholder="None" value={assetPick}
                onChange={(v) => { setAssetPick(v); const pj = md.assets.find((x) => x.id === v)?.project_id; if (pj && !projectPick) setProjectPick(pj); }}
                options={assetOptions(md)} />
            </Field>
          </div>
        )}
        <Field label="Assigned to" required hint="They're notified in the app and by email, and must close it out with a comment and evidence.">
          <Combobox aria-label="Assigned to" placeholder="Choose a person" value={assignee || null} onChange={(v) => setAssignee(v ?? '')}
            options={[
              ...(profile ? [{ value: profile.id, label: `Me (${profile.full_name})`, group: 'You' }] : []),
              ...sorted.filter((p) => p.id !== profile?.id).map((p) => ({ value: p.id, label: p.full_name, group: 'People you can assign' })),
            ]} />
        </Field>
        <Field label="Close out by" required>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="max-w-[200px]" min={perthToday()} value={due} onChange={(e) => setDue(e.target.value)} />
            {[1, 7, 14, 28].map((n) => (
              <Button key={n} size="sm" variant={due === addDays(perthToday(), n) ? 'dark' : 'secondary'} onClick={() => setDue(addDays(perthToday(), n))}>
                {n === 1 ? 'Tomorrow' : n === 7 ? '1 week' : n === 14 ? '2 weeks' : '4 weeks'}
              </Button>
            ))}
          </div>
        </Field>
        <div>
          <span className="label">Priority</span>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(PRIORITY) as ActionPriority[]).reverse().map((k) => (
              <button key={k} type="button" aria-pressed={priority === k} onClick={() => setPriority(k)}
                className={clsx('min-h-[52px] rounded-lg border-2 font-bold uppercase', priority === k ? PRIORITY[k].on : 'border-steel-200 bg-white text-steel-600')}>
                {PRIORITY[k].label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
