import { clsx } from 'clsx';
import { AlertTriangle, ChevronLeft, ExternalLink, FileJson, HeartPulse, Upload, XCircle } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PackView } from '../components/wellbeing/PackView';
import { Button, EmptyState, ErrorBanner, Modal, Select, Spinner, Textarea } from '../components/ui';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import type { WellbeingResource } from '../lib/types';
import { errMsg, useAsync } from '../lib/useAsync';
import { PACK_EXAMPLE, checkPack, previewRows } from '../lib/wellbeingPack';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const monthName = (ymd: string) => new Date(`${ymd.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Sessions published with a pack (same month). */
export const packSessions = (all: WellbeingResource[], month: string | null) =>
  all.filter((r) => r.kind === 'session' && !r.archived_at && !!month && r.month === month);

/** One month's pack, full page. /wellbeing/pack/2027-01 (or the latest when no month is given). */
export default function WellbeingPackPage() {
  const { month } = useParams();
  const nav = useNavigate();
  const { data, loading, error, reload } = useAsync(() => api.listWellbeingResources(), []);
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load the pack'} onRetry={reload} />;
  const packs = data.filter((r) => r.kind === 'pack' && !r.archived_at).sort((a, b) => (b.month ?? '').localeCompare(a.month ?? ''));
  const pack = month ? packs.find((p) => p.month?.startsWith(month)) : packs[0];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/wellbeing" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-steel-600 hover:text-steel-900"><ChevronLeft className="h-4 w-4" />Wellbeing</Link>
        {packs.length > 1 && (
          <Select aria-label="Pick a month" className="w-auto" value={pack?.month?.slice(0, 7) ?? ''} onChange={(e) => nav(`/wellbeing/pack/${e.target.value}`)}>
            {packs.map((p) => <option key={p.id} value={p.month?.slice(0, 7) ?? ''}>{p.month ? monthName(p.month) : p.title}</option>)}
          </Select>
        )}
      </div>
      {!pack ? <EmptyState icon={<HeartPulse className="h-10 w-10" />} title="No pack for this month yet" /> : pack.content?.main_topic ? (
        <div className="border border-steel-200 print:border-0">
          <PackView pack={pack} sessions={packSessions(data, pack.month)} support={data.filter((r) => r.kind === 'support')} />
        </div>
      ) : (
        // A pack uploaded as a file or link only
        <div className="card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-coast-tide">{pack.month ? monthName(pack.month) : ''}</p>
          <h1 className="mt-1 text-3xl">{pack.title}</h1>
          {pack.summary && <p className="mt-2 whitespace-pre-line text-steel-700">{pack.summary}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {pack.file_path && <Button icon={<ExternalLink className="h-4 w-4" />} onClick={async () => window.open(await api.fileUrl(pack.file_path!), '_blank', 'noopener')}>Open the pack</Button>}
            {pack.url && <a href={pack.url} target="_blank" rel="noopener noreferrer"><Button variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>Read online</Button></a>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Administrator: paste the wellbeing agent's JSON, check it, preview it, publish it. */
export function ImportPackModal({ existing, onClose }: { existing: WellbeingResource[]; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const check = useMemo(() => (text.trim() ? checkPack(text) : null), [text]);
  const preview = useMemo(() => (check?.pack ? previewRows(check.pack) : null), [check]);
  const replacing = check?.pack ? existing.find((r) => r.kind === 'pack' && !r.archived_at && r.month?.startsWith(check.pack!.month)) : undefined;

  const publish = async () => {
    if (!check?.pack) return;
    if (replacing && !(await confirm({ title: 'Replace this month\'s pack', message: `There is already a pack for ${monthName(check.pack.month)}. Publishing archives it (and the sessions imported with it) and shows this one instead.`, confirmLabel: 'Replace the pack' }))) return;
    setBusy(true);
    try {
      await api.importWellbeingPack(check.pack);
      toast(`Pack for ${monthName(check.pack.month)} published`);
      onClose();
      nav(`/wellbeing/pack/${check.pack.month}`);
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal open wide onClose={onClose} title="Import monthly pack"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button size="lg" loading={busy} disabled={!check?.pack} onClick={publish}>
          {check?.pack ? `Publish pack for ${monthName(check.pack.month)}` : 'Publish pack'}
        </Button>
      </>}>
      <div className="space-y-4">
        <p className="text-sm text-steel-600">Paste what the monthly wellbeing agent produced. It is checked as you paste; nothing is published until you press Publish.</p>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="application/json,.json,.txt" className="hidden"
            onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = ''; }} />
          <Button size="sm" variant="secondary" icon={<Upload className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>Load a .json file</Button>
          {text && <Button size="sm" variant="ghost" onClick={() => { setText(''); setShowPreview(false); }}>Clear</Button>}
        </div>
        <Textarea aria-label="Pack JSON" className="min-h-[180px] text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={PACK_EXAMPLE} spellCheck={false} />
        <details className="text-sm">
          <summary className="min-h-[44px] cursor-pointer py-2 font-semibold text-steel-700"><FileJson className="mr-1 inline h-4 w-4" />The format the agent needs to produce</summary>
          <pre className="overflow-x-auto whitespace-pre bg-steel-50 p-3 text-xs">{PACK_EXAMPLE}</pre>
        </details>

        {check && (
          <div className="space-y-2">
            {check.errors.length > 0 && (
              <div className="border-l-4 border-red-600 bg-red-50 p-3">
                <p className="mb-1 flex items-center gap-1.5 font-bold text-red-700"><XCircle className="h-4 w-4" />Fix before publishing</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-steel-900">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {check.warnings.length > 0 && (
              <div className="border-l-4 border-amber-400 bg-amber-50 p-3">
                <p className="mb-1 flex items-center gap-1.5 font-bold text-steel-900"><AlertTriangle className="h-4 w-4" />Worth a look</p>
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-steel-900">{check.warnings.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {check.pack && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-l-4 border-coast-teal bg-coast-mist p-3 text-sm">
                <span>
                  <b>{monthName(check.pack.month)}: {check.pack.main_topic}.</b>{' '}
                  {plural(check.pack.videos?.length ?? 0, 'video')}, {plural(check.pack.online_sessions?.length ?? 0, 'online session')} and {plural(check.pack.in_person_sessions?.length ?? 0, 'R&R session')}.
                  {replacing && ' This replaces the pack already published for that month.'}
                </span>
                <Button size="sm" variant="secondary" onClick={() => setShowPreview((v) => !v)}>{showPreview ? 'Hide preview' : 'Preview the pack'}</Button>
              </div>
            )}
          </div>
        )}
        {showPreview && preview && (
          <div className={clsx('border-2 border-steel-200')}>
            <PackView preview pack={preview.pack} sessions={preview.sessions} support={existing.filter((r) => r.kind === 'support')} />
          </div>
        )}
      </div>
    </Modal>
  );
}
