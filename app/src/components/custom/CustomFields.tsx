import { Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/labels';
import type { CustomEntity, CustomField, CustomValues, LookupValue } from '../../lib/types';
import { errMsg, useAsync } from '../../lib/useAsync';
import { useToast } from '../../contexts/ToastContext';
import { Button, Card, Field, Input, Modal, Select, Textarea } from '../ui';

type Value = CustomValues[string];

/** Active fields for one kind of record, plus the values of any lists they pick from. */
export function useCustomFields(entity: CustomEntity) {
  const r = useAsync(async () => {
    const fields = (await api.listCustomFields(entity)).filter((f) => !f.archived_at).sort((a, b) => a.sort_order - b.sort_order);
    const keys = [...new Set(fields.map((f) => f.lookup_list_key).filter(Boolean))] as string[];
    const lists: Record<string, LookupValue[]> = {};
    await Promise.all(keys.map(async (k) => { lists[k] = (await api.listLookupValues(k)).filter((v) => v.is_active); }));
    return { fields, lists };
  }, [entity]);
  return { fields: r.data?.fields ?? [], lists: r.data?.lists ?? {}, loading: r.loading };
}

const empty = (v: Value | undefined) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

/** Names of required fields that are still blank. */
export function missingRequired(fields: CustomField[], values: CustomValues | undefined) {
  return fields.filter((f) => f.required && empty(values?.[f.key])).map((f) => f.label);
}

export function showValue(f: CustomField, v: Value | undefined) {
  if (empty(v)) return '—';
  if (f.field_type === 'yes_no') return v ? 'Yes' : 'No';
  if (f.field_type === 'date') return formatDate(String(v));
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

/** Read-only list of values. Renders nothing when there are no fields. */
export function CustomFieldsView({ fields, values, className }: { fields: CustomField[]; values?: CustomValues | null; className?: string }) {
  if (!fields.length) return null;
  return (
    <dl className={className ?? 'grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2'}>
      {fields.map((f) => {
        const v = values?.[f.key];
        return (
          <div key={f.key}>
            <dt className="text-xs font-bold uppercase text-steel-500">{f.label}</dt>
            <dd className="break-words font-semibold">
              {f.field_type === 'url' && !empty(v) ? <a className="underline" href={String(v)} target="_blank" rel="noreferrer">{String(v)}</a>
                : f.field_type === 'email' && !empty(v) ? <a className="underline" href={`mailto:${v}`}>{String(v)}</a>
                  : f.field_type === 'phone' && !empty(v) ? <a className="underline" href={`tel:${String(v).replace(/\s/g, '')}`}>{String(v)}</a>
                    : showValue(f, v)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Inputs for each field. `editable` limits which fields can be changed (others show read-only). */
export function CustomFieldsEditor({ fields, lists, values, onChange, editable }: {
  fields: CustomField[]; lists: Record<string, LookupValue[]>; values: CustomValues; onChange: (v: CustomValues) => void; editable?: (f: CustomField) => boolean;
}) {
  if (!fields.length) return null;
  const set = (k: string, v: Value) => onChange({ ...values, [k]: empty(v) ? null : v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const v = values[f.key];
        const can = editable ? editable(f) : true;
        const choices = f.lookup_list_key ? (lists[f.lookup_list_key] ?? []).map((x) => x.label) : f.options;
        const wide = f.field_type === 'long_text' || f.field_type === 'multi_select';
        let input;
        if (!can) input = <p className="min-h-[44px] py-2.5 font-semibold text-steel-700">{showValue(f, v)}</p>;
        else if (f.field_type === 'long_text') input = <Textarea rows={3} value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)} />;
        else if (f.field_type === 'yes_no') input = (
          <Select value={v === true ? 'yes' : v === false ? 'no' : ''} onChange={(e) => set(f.key, e.target.value === '' ? null : e.target.value === 'yes')}>
            <option value="">—</option><option value="yes">Yes</option><option value="no">No</option>
          </Select>);
        else if (f.field_type === 'select') input = (
          <Select value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)}>
            <option value="">— Choose —</option>
            {[...choices, ...(v && !choices.includes(String(v)) ? [String(v)] : [])].map((o) => <option key={o} value={o}>{o}</option>)}
          </Select>);
        else if (f.field_type === 'multi_select') {
          const cur = Array.isArray(v) ? v : [];
          input = (
            <div className="flex flex-wrap gap-2">
              {choices.map((o) => {
                const on = cur.includes(o);
                return (
                  <button key={o} type="button" aria-pressed={on} onClick={() => set(f.key, on ? cur.filter((x) => x !== o) : [...cur, o])}
                    className={`min-h-[44px] border-2 px-3 text-sm font-semibold ${on ? 'border-steel-900 bg-steel-900 text-white' : 'border-steel-200 bg-white text-steel-700'}`}>{o}</button>
                );
              })}
            </div>);
        } else {
          const type = { number: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' }[f.field_type as string] ?? 'text';
          input = <Input type={type} inputMode={f.field_type === 'number' ? 'decimal' : undefined} value={String(v ?? '')}
            onChange={(e) => set(f.key, f.field_type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)} />;
        }
        return (
          <div key={f.key} className={wide ? 'sm:col-span-2' : undefined}>
            <Field label={f.label} required={f.required && can} hint={can ? f.help_text ?? undefined : 'Only Admin can change this.'}>{input}</Field>
          </div>
        );
      })}
    </div>
  );
}

/** A card showing a record's extra fields with an Edit button. Hidden when Admin hasn't added any. */
export function CustomFieldsCard({ entity, values, canEdit, onSave, editable, title = 'More details' }: {
  entity: CustomEntity; values?: CustomValues | null; canEdit: boolean; onSave: (v: CustomValues) => Promise<unknown>;
  editable?: (f: CustomField) => boolean; title?: string;
}) {
  const toast = useToast();
  const { fields, lists } = useCustomFields(entity);
  const [draft, setDraft] = useState<CustomValues | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(null); }, [values]);
  if (!fields.length) return null;
  const anyEditable = canEdit && fields.some((f) => !editable || editable(f));
  const save = async () => {
    if (!draft) return;
    const missing = missingRequired(fields.filter((f) => !editable || editable(f)), draft);
    if (missing.length) { toast(`Fill in ${missing.join(', ')}`, 'error'); return; }
    setBusy(true);
    try { await onSave({ ...(values ?? {}), ...draft }); setDraft(null); toast('Saved'); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Card title={title} actions={anyEditable && <Button size="sm" variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setDraft({ ...(values ?? {}) })}>Edit</Button>}>
      <CustomFieldsView fields={fields} values={values} />
      {draft && (
        <Modal open onClose={() => setDraft(null)} title={`Edit ${title.toLowerCase()}`}
          footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button loading={busy} onClick={() => void save()}>Save</Button></>}>
          <CustomFieldsEditor fields={fields} lists={lists} values={draft} onChange={setDraft} editable={editable} />
        </Modal>
      )}
    </Card>
  );
}
