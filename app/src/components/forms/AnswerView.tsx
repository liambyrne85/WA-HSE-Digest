import { clsx } from 'clsx';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatAnswerDate } from '../../lib/labels';
import type { Question, TemplateSchema } from '../../lib/types';
import { Link } from 'react-router-dom';
import { Badge } from '../ui';
import { useAuth } from '../../contexts/AuthContext';
import { assetLabel, useSharedMasterData } from '../../lib/masterData';
import { criticalRiskName } from '../../lib/criticalRisks';
import { CriticalRiskIcon } from '../safety/CriticalRiskIcon';
import { isNegative } from './FormRenderer';

/** Shows a stored file reference (storage path or data URL) as an image. */
export function StoredImage({ value, alt, className }: { value: string; alt: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(value.startsWith('storage:') ? null : value);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!value.startsWith('storage:')) return;
    let alive = true;
    api.fileUrl(value).then((u) => alive && setSrc(u)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [value]);
  if (failed) return <span className="text-xs text-red-600">Couldn't load file</span>;
  if (!src) return <span className={clsx('block animate-pulse rounded-lg bg-steel-200', className)} />;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block">
      <img src={src} alt={alt} className={clsx('rounded-lg border-2 border-steel-200 object-cover', className)} />
    </a>
  );
}

function MasterNames({ type, ids }: { type: 'person' | 'asset'; ids: string[] }) {
  const { profile } = useAuth();
  const { data } = useSharedMasterData(profile?.id ?? null);
  const name = (id: string) => {
    if (type === 'person') return data?.people.find((p) => p.id === id)?.full_name ?? 'Person';
    const a = data?.assets.find((x) => x.id === id);
    return a ? assetLabel(a) : 'Plant item';
  };
  return (
    <span className="flex flex-wrap gap-1.5">
      {ids.map((id) => (type === 'asset' && data?.assets.some((x) => x.id === id)
        ? <Link key={id} to={`/plant/${id}`} className="bg-steel-100 px-2 py-1 text-sm font-semibold underline-offset-2 hover:underline">{name(id)}</Link>
        : <span key={id} className="bg-steel-100 px-2 py-1 text-sm font-semibold">{name(id)}</span>))}
    </span>
  );
}

function Value({ q, v }: { q: Question; v: unknown }) {
  const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
  if (empty) return <span className="text-sm italic text-steel-500">Not answered</span>;
  switch (q.type) {
    case 'pass_fail_na':
      return <Badge color={v === 'pass' ? 'green' : v === 'fail' ? 'red' : 'slate'}>{v === 'na' ? 'N/A' : String(v)}</Badge>;
    case 'yes_no':
      return <Badge color={v === 'yes' ? 'green' : v === 'unsure' ? 'amber' : 'red'}>{String(v)}</Badge>;
    case 'critical_risks': {
      const entries = Object.entries(v as Record<string, string>);
      if (!entries.length) return <span className="text-sm italic text-steel-500">None ticked</span>;
      return (
        <ul className="space-y-1.5">
          {entries.map(([code, a]) => (
            <li key={code} className="flex items-center gap-2 text-sm">
              <CriticalRiskIcon code={code} className="h-8 w-8" />
              <span className="min-w-0 flex-1 font-semibold">{code} {criticalRiskName(code)}</span>
              <Badge color={a === 'yes' ? 'green' : a === 'unsure' ? 'amber' : a === 'no' ? 'red' : 'slate'}>{a === 'in' ? 'Not answered' : `Controls: ${a}`}</Badge>
            </li>
          ))}
        </ul>
      );
    }
    case 'date':
    case 'datetime':
      return <span className="font-semibold tabular-nums">{formatAnswerDate(String(v))}</span>;
    case 'number':
      return <span className="font-semibold tabular-nums">{String(v)}{q.unit ? ` ${q.unit}` : ''}</span>;
    case 'photo':
      return (
        <div className="flex flex-wrap gap-2">
          {(v as string[]).map((p, i) => <StoredImage key={i} value={p} alt={`${q.label} ${i + 1}`} className="h-24 w-24" />)}
        </div>
      );
    case 'signature':
      return <StoredImage value={v as string} alt="Signature" className="h-24 w-full max-w-xs bg-white object-contain" />;
    case 'person':
    case 'asset':
      return <MasterNames type={q.type} ids={Array.isArray(v) ? (v as string[]) : [String(v)]} />;
    case 'table': {
      const rows = (v as Record<string, string>[]).filter((r) => Object.values(r ?? {}).some((x) => String(x ?? '').trim()));
      const cols = q.columns ?? [];
      const numeric = cols.filter((c) => c.type === 'number');
      return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[320px] text-left text-sm">
            <thead className="text-xs font-bold uppercase text-steel-500">
              <tr>{cols.map((c) => <th key={c.id} className={clsx('py-1 pr-3', c.type === 'number' && 'text-right')}>{c.label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-steel-100">
              {rows.map((r, i) => (
                <tr key={i}>{cols.map((c) => <td key={c.id} className={clsx('py-1.5 pr-3', c.type === 'number' && 'text-right tabular-nums')}>{r[c.id] || '—'}</td>)}</tr>
              ))}
            </tbody>
            {numeric.length > 0 && (
              <tfoot className="border-t-2 border-steel-200 font-bold">
                <tr>{cols.map((c, i) => (
                  <td key={c.id} className={clsx('py-1.5 pr-3', c.type === 'number' && 'text-right tabular-nums')}>
                    {c.type === 'number' ? Math.round(rows.reduce((n, r) => n + (Number(r[c.id]) || 0), 0) * 100) / 100 : i === 0 ? 'Total' : ''}
                  </td>
                ))}</tr>
              </tfoot>
            )}
          </table>
        </div>
      );
    }
    default:
      return <span className="whitespace-pre-wrap text-[15px] text-steel-900">{String(v)}</span>;
  }
}

/** Read-only rendering of a submitted record against the exact template version it was filled in on. */
export function AnswerView({ schema, answers }: { schema: TemplateSchema; answers: Record<string, unknown> }) {
  return (
    <div className="space-y-5">
      {schema.sections.map((s, i) => (
        <section key={s.id}>
          <h3 className="mb-2 flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-steel-900 font-display text-xs font-bold text-white">{i + 1}</span>
            <span className="font-display text-lg font-bold uppercase tracking-wide">{s.title}</span>
          </h3>
          <dl className="divide-y divide-steel-100 rounded-xl border border-steel-200 bg-white">
            {s.questions.map((q) => {
              const v = answers[q.id];
              const failedCritical = q.critical && isNegative(q, v);
              const extraPhotos = answers[`${q.id}__photo`] as string[] | undefined;
              return (
                <div key={q.id} className={clsx('grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4', failedCritical && 'bg-red-50')}>
                  <dt className="text-sm font-semibold text-steel-700">
                    {q.label}
                    {failedCritical && <Badge color="red" className="ml-2">Critical</Badge>}
                  </dt>
                  <dd className="min-w-0 space-y-2">
                    <Value q={q} v={v} />
                    {!!extraPhotos?.length && (
                      <div className="flex flex-wrap gap-2">
                        {extraPhotos.map((p, j) => <StoredImage key={j} value={p} alt={`${q.label} evidence ${j + 1}`} className="h-20 w-20" />)}
                      </div>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
