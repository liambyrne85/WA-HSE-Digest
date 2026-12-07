import { clsx } from 'clsx';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export interface ComboOption {
  value: string;
  label: string;
  /** second line: position, company, asset type … */
  hint?: string;
  /** heading the option is listed under */
  group?: string;
  disabled?: boolean;
}

interface BaseProps {
  options: ComboOption[];
  placeholder?: string;
  /** text shown when nothing matches the search */
  emptyText?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
  /** show a "None" option that clears the choice (single only) */
  clearable?: boolean;
}
interface SingleProps extends BaseProps { multiple?: false; value: string | null | undefined; onChange: (v: string | null) => void }
interface MultiProps extends BaseProps { multiple: true; value: string[]; onChange: (v: string[]) => void }

/**
 * Searchable dropdown for the shared master data (people, plant and equipment,
 * projects). Type to filter; arrow keys and Enter pick; Escape closes.
 * 44px+ tap targets, square corners (BCS brand kit).
 */
export function Combobox(props: SingleProps | MultiProps) {
  const { options, placeholder = 'Select…', emptyText = 'Nothing matches', disabled, className, clearable } = props;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = props.multiple ? props.value : props.value ? [props.value] : [];

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? options.filter((o) => `${o.label} ${o.hint ?? ''} ${o.group ?? ''}`.toLowerCase().includes(s)) : options;
    return list.slice(0, 200);
  }, [options, q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  useEffect(() => { setActive(0); }, [q, open]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const pick = (o: ComboOption) => {
    if (o.disabled) return;
    if (props.multiple) {
      props.onChange(selected.includes(o.value) ? selected.filter((v) => v !== o.value) : [...selected, o.value]);
      setQ('');
    } else {
      props.onChange(o.value);
      setOpen(false);
      setQ('');
    }
  };

  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? 'Unknown';
  const summary = props.multiple
    ? selected.length ? `${selected.length} selected` : placeholder
    : selected[0] ? labelOf(selected[0]) : placeholder;

  let lastGroup: string | undefined;
  return (
    <div ref={wrap} className={clsx('relative', className)}>
      <button type="button" id={props.id} disabled={disabled} aria-label={props['aria-label']} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={clsx('flex min-h-[48px] w-full items-center justify-between gap-2 border-2 bg-white px-3 text-left text-base',
          open ? 'border-steel-900' : 'border-steel-200 hover:border-steel-300', disabled && 'cursor-not-allowed opacity-60')}>
        <span className={clsx('truncate', !selected.length && 'text-steel-500')}>{summary}</span>
        <ChevronDown className="h-5 w-5 shrink-0 text-steel-500" />
      </button>

      {props.multiple && selected.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selected.map((v) => (
            <span key={v} className="inline-flex min-h-[32px] items-center gap-1 bg-steel-100 pl-2.5 text-sm font-semibold text-steel-800">
              {labelOf(v)}
              <button type="button" aria-label={`Remove ${labelOf(v)}`} disabled={disabled}
                onClick={() => props.onChange(selected.filter((x) => x !== v))}
                className="flex h-8 w-8 items-center justify-center text-steel-500 hover:text-steel-900"><X className="h-4 w-4" /></button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="absolute z-40 mt-1 w-full min-w-[16rem] border-2 border-steel-900 bg-white shadow-xl">
          <div className="relative border-b border-steel-200">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-500" />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to search"
              role="combobox" aria-controls={listId} aria-expanded aria-autocomplete="list"
              className="h-11 w-full bg-white pl-9 pr-3 text-base outline-none"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, filtered.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                else if (e.key === 'Enter') { e.preventDefault(); const o = filtered[active]; if (o) pick(o); }
                else if (e.key === 'Escape') { setOpen(false); }
              }} />
          </div>
          <ul id={listId} role="listbox" aria-multiselectable={props.multiple || undefined} className="max-h-72 overflow-y-auto py-1">
            {clearable && !props.multiple && !q && (
              <li role="option" aria-selected={!selected.length}>
                <button type="button" onClick={() => { (props as SingleProps).onChange(null); setOpen(false); }}
                  className="flex min-h-[44px] w-full items-center px-3 text-left text-sm italic text-steel-500 hover:bg-steel-50">None</button>
              </li>
            )}
            {filtered.length === 0 && <li className="px-3 py-3 text-sm text-steel-500">{emptyText}</li>}
            {filtered.map((o, i) => {
              const heading = o.group && o.group !== lastGroup ? o.group : null;
              lastGroup = o.group;
              const on = selected.includes(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on} aria-disabled={o.disabled || undefined}>
                  {heading && <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-widest text-steel-500">{heading}</p>}
                  <button type="button" onClick={() => pick(o)} onMouseEnter={() => setActive(i)} disabled={o.disabled}
                    className={clsx('flex min-h-[44px] w-full items-center gap-2 px-3 py-1.5 text-left',
                      i === active && 'bg-steel-100', o.disabled && 'cursor-not-allowed opacity-50')}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-steel-900">{o.label}</span>
                      {o.hint && <span className="block truncate text-xs text-steel-500">{o.hint}</span>}
                    </span>
                    {on && <Check className="h-5 w-5 shrink-0 text-steel-900" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {props.multiple && (
            <div className="border-t border-steel-200 p-2">
              <button type="button" onClick={() => setOpen(false)} className="min-h-[44px] w-full bg-steel-900 text-sm font-bold uppercase tracking-wide text-white">
                Done
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
