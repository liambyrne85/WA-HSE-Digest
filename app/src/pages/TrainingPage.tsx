import { clsx } from 'clsx';
import { BadgeCheck, GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TrainingRequest } from '../components/development/GrowWithBcs';
import { TrainingSwitch } from '../components/layout/TrainingSwitch';
import { Avatar, Badge, Button, Checkbox, Combobox, EmptyState, ErrorBanner, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { dueLight, formatDate } from '../lib/labels';
import type { Profile, WorkerTicket } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';

type Filter = 'all' | 'valid' | 'soon' | 'expired';

/** Traffic light for a ticket: no expiry date counts as valid. */
const light = (expires: string | null) => (expires ? dueLight(expires) : { key: 'valid' as const, label: 'Valid', color: 'green' as const });

function TicketModal({ initial, workers, ticketTypes, onClose, onSaved }: {
  initial: Partial<WorkerTicket>; workers: Profile[]; ticketTypes: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [t, setT] = useState<Partial<WorkerTicket>>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const set = <K extends keyof WorkerTicket>(k: K, v: WorkerTicket[K]) => setT((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (!t.profile_id) return setError('Choose a person');
    if (!t.ticket_type?.trim()) return setError('Choose a ticket type');
    setBusy(true);
    try {
      await api.saveTicket({ ...t, issued_on: t.issued_on || null, expires_on: t.expires_on || null });
      toast('Ticket saved');
      onSaved();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={t.id ? 'Edit ticket' : 'Add ticket / licence'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="space-y-4">
        {error && <ErrorBanner message={error} />}
        {workers.length > 1 && (
          <Field label="Person" required>
            <Combobox aria-label="Person" placeholder="Choose a person" disabled={!!t.id} value={t.profile_id ?? null} onChange={(v) => set('profile_id', v ?? '')}
              options={workers.map((w) => ({ value: w.id, label: w.full_name }))} />
          </Field>
        )}
        <Field label="Ticket type" required>
          <Select value={t.ticket_type ?? ''} onChange={(e) => set('ticket_type', e.target.value)}>
            <option value="">Select…</option>
            {[...new Set([...ticketTypes, ...(t.ticket_type ? [t.ticket_type] : [])])].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Licence / card number"><Input value={t.ticket_number ?? ''} onChange={(e) => set('ticket_number', e.target.value || null)} /></Field>
          <Field label="Issuer / RTO"><Input value={t.issuer ?? ''} onChange={(e) => set('issuer', e.target.value || null)} /></Field>
          <Field label="Issued"><Input type="date" value={t.issued_on ?? ''} onChange={(e) => set('issued_on', e.target.value)} /></Field>
          <Field label="Expires" hint="Leave blank if it doesn't expire"><Input type="date" value={t.expires_on ?? ''} onChange={(e) => set('expires_on', e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}

export default function TrainingPage() {
  const { profile, isLeader, isContractor, level } = useAuth();
  const [person, setPerson] = useState<string | null>(null);
  const [vocOnly, setVocOnly] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Partial<WorkerTicket> | null>(null);
  const { data, loading, error, reload } = useAsync(async () => {
    const [tickets, profiles, types] = await Promise.all([api.listTickets(), api.listProfiles(), api.listLookupValues('ticket_types')]);
    return { tickets, profiles, types: types.filter((t) => t.is_active).map((t) => t.label) };
  }, []);

  const scope = isLeader ? 'all' : level('training') >= 3 ? 'team' : isContractor ? 'crew' : 'me';
  const workers = useMemo(() => (data?.profiles ?? []).filter((p) => p.is_active && (scope !== 'me' || p.id === profile?.id)), [data, scope, profile]);
  const base = (data?.tickets ?? []).filter((t) => (!person || t.profile_id === person) && (!vocOnly || /^VOC/i.test(t.ticket_type)));
  const tickets = base.filter((t) => filter === 'all' || light(t.expires_on).key === filter);
  const count = (k: Filter) => base.filter((t) => k === 'all' || light(t.expires_on).key === k).length;
  const nameOf = (id: string) => data?.profiles.find((p) => p.id === id)?.full_name ?? 'Unknown';

  const grouped = useMemo(() => {
    const m = new Map<string, WorkerTicket[]>();
    tickets.forEach((t) => m.set(t.profile_id, [...(m.get(t.profile_id) ?? []), t]));
    return [...m.entries()].sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickets, data]);

  const del = async (t: WorkerTicket) => {
    if (!(await confirm({ title: 'Archive licence', message: `Archive ${t.ticket_type}? It's kept in the history but no longer shown.`, confirmLabel: 'Archive' }))) return;
    try { await api.archiveTicket(t.id); toast('Archived'); void reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  const title = scope === 'me' ? 'My Training' : 'Training & Competency';
  const subtitle = scope === 'me' ? 'Your tickets, licences, inductions and verifications of competency (VOCs). Only you, your managers and the HSE team see these.'
    : scope === 'crew' ? "Your crew's tickets. Other companies can't see these."
    : scope === 'team' ? 'Tickets, licences and VOCs for your team. Green is valid, amber expires within 30 days, red has expired.'
    : 'Every ticket, licence and VOC across BCS and subcontractors. Green is valid, amber expires within 30 days, red has expired.';

  return (
    <div>
      <TrainingSwitch />
      <PageHeader eyebrow="People" title={title} subtitle={subtitle}
        actions={<Button icon={<Plus className="h-5 w-5" />} onClick={() => setEditing({ profile_id: scope === 'me' ? profile!.id : undefined })}>Add ticket</Button>} />
      {scope !== 'crew' && <div className="mb-4"><TrainingRequest supervisor={scope !== 'me'} /></div>}
      <div className="mb-4 grid grid-cols-3 gap-2">
        {([['valid', 'Valid', 'bg-emerald-600'], ['soon', 'Expiring soon', 'bg-amber-400'], ['expired', 'Expired', 'bg-red-600']] as const).map(([k, l, c]) => (
          <button key={k} type="button" onClick={() => setFilter(filter === k ? 'all' : k)} aria-pressed={filter === k}
            className={clsx('flex min-h-[64px] items-center gap-3 border-2 bg-white px-3 text-left', filter === k ? 'border-steel-900' : 'border-steel-200 hover:border-steel-400')}>
            <span className={clsx('h-4 w-4 shrink-0', c)} aria-hidden />
            <span><span className="block font-display text-2xl leading-none">{count(k)}</span><span className="text-xs font-bold uppercase tracking-wider text-steel-600">{l}</span></span>
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        {scope !== 'me' && <Combobox className="sm:w-72" aria-label="Person" clearable placeholder="Everyone" value={person} onChange={setPerson}
          options={[...new Set((data?.tickets ?? []).map((t) => t.profile_id))].map((id) => ({ value: id, label: nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label))} />}
        <Checkbox label="VOCs only" checked={vocOnly} onChange={setVocOnly} />
        {filter !== 'all' && <Button size="sm" variant="ghost" onClick={() => setFilter('all')}>Show all</Button>}
      </div>
      {error && <ErrorBanner message={error} onRetry={reload} />}
      {loading && !data ? <Spinner /> : !tickets.length ? (
        <EmptyState icon={<GraduationCap className="h-10 w-10" />} title={filter !== 'all' ? 'Nothing here' : 'No tickets recorded'}
          action={filter === 'all' && <Button onClick={() => setEditing({ profile_id: scope === 'me' ? profile!.id : undefined })}>Add ticket</Button>} />
      ) : (
        <div className="space-y-5">
          {grouped.map(([pid, list]) => (
            <section key={pid}>
              {scope !== 'me' && (
                <div className="mb-2 flex items-center gap-2"><Avatar name={nameOf(pid)} size="sm" /><h2 className="text-lg font-bold uppercase">{nameOf(pid)}</h2></div>
              )}
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {list.map((t) => {
                  const st = light(t.expires_on);
                  return (
                    <li key={t.id} className={`card border-l-4 p-4 ${st.key === 'expired' ? 'border-l-red-600' : st.key === 'soon' ? 'border-l-amber-400' : 'border-l-emerald-600'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold leading-snug">{t.ticket_type}{/^VOC/i.test(t.ticket_type) && <span className="ml-2 align-middle text-[11px] font-bold uppercase tracking-wider text-steel-500">Competency</span>}</p>
                        <Badge color={st.color}>{st.label}</Badge>
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
                        <dt className="text-steel-500">Number</dt><dd className="font-mono">{t.ticket_number ?? '—'}</dd>
                        <dt className="text-steel-500">Issuer</dt><dd>{t.issuer ?? '—'}</dd>
                        <dt className="text-steel-500">Expires</dt><dd className="font-semibold">{t.expires_on ? formatDate(t.expires_on) : 'Never'}</dd>
                      </dl>
                      <div className="mt-3 flex items-center gap-2 border-t border-steel-100 pt-3">
                        {t.verified_at ? <span className="flex items-center gap-1 text-xs font-bold uppercase text-emerald-700"><BadgeCheck className="h-4 w-4" />Verified</span>
                          : <span className="text-xs font-bold uppercase text-steel-500">Unverified</span>}
                        <Button className="ml-auto" size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(t)}>Edit</Button>
                        <Button size="sm" variant="ghost" aria-label="Remove" icon={<Trash2 className="h-4 w-4 text-red-600" />} onClick={() => del(t)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {editing && data && <TicketModal initial={editing} workers={workers} ticketTypes={data.types}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </div>
  );
}
