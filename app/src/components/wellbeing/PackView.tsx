import { clsx } from 'clsx';
import { CalendarDays, Captions, CirclePlay, Clock, ExternalLink, MapPin, MonitorPlay, Phone, Printer, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { TZ, formatDate } from '../../lib/labels';
import type { PackSupport, WellbeingResource } from '../../lib/types';
import { WellbeingLockup } from '../layout/BrandMark';
import { Button } from '../ui';

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const monthName = (ymd: string) => new Date(`${ymd.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const part = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('en-AU', { timeZone: TZ, ...o });
const time = (iso: string) => part(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

/** The link under each item on paper (links can't be clicked on a printout). */
const PrintUrl = ({ url }: { url?: string | null }) => (url ? <p className="mt-1 hidden break-all text-xs text-steel-600 print:block">{shortUrl(url)}</p> : null);

function Section({ title, sub, icon, children, count }: { title: string; sub?: string; icon?: ReactNode; children: ReactNode; count?: number }) {
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-3 border-b-2 border-steel-900 pb-2 break-after-avoid">
        <h2 className="flex items-center gap-2 text-xl text-steel-900">{icon && <span className="text-coast-tide">{icon}</span>}{title}</h2>
        {count != null && <span className="text-sm font-bold text-steel-500">{count}</span>}
      </div>
      {sub && <p className="-mt-1 mb-3 text-sm text-steel-600">{sub}</p>}
      {children}
    </section>
  );
}

function DateBlock({ iso }: { iso: string }) {
  return (
    <div className="flex w-16 shrink-0 flex-col items-center justify-center bg-coast-mist py-2 text-coast-tide print:border print:border-coast-teal">
      <span className="text-[11px] font-bold uppercase tracking-wider">{part(iso, { weekday: 'short' })}</span>
      <span className="font-display text-2xl leading-none">{part(iso, { day: 'numeric' })}</span>
      <span className="text-[11px] font-bold uppercase tracking-wider">{part(iso, { month: 'short' })}</span>
    </div>
  );
}

function SessionRow({ s }: { s: WellbeingResource }) {
  const c = s.content ?? {};
  const online = c.mode === 'online' || s.location === 'Online';
  const facts = [c.host, c.minutes ? `${c.minutes} min` : null, c.cost].filter(Boolean).join(' · ');
  return (
    <li className="flex gap-3 border border-steel-200 bg-white p-3 break-inside-avoid">
      {s.starts_at && <DateBlock iso={s.starts_at} />}
      <div className="min-w-0 flex-1">
        <p className="font-bold text-steel-900">{s.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-steel-700">
          {s.starts_at && <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" />{time(s.starts_at)} WA time</span>}
          {!online && s.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{s.location}</span>}
        </p>
        {facts && <p className="mt-0.5 text-xs text-steel-500">{facts}</p>}
        {s.summary && <p className="mt-1 text-sm text-steel-700">{s.summary}</p>}
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs font-bold uppercase tracking-wider text-coast-tide">
          {online && c.recording && <span>Recording available</span>}
          {!online && c.family_welcome && <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />Partners and kids welcome</span>}
          {!online && c.region && <span className="text-steel-500">{c.region}</span>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2 print:hidden">
          {online && s.dial_in && <a href={s.dial_in} target="_blank" rel="noopener noreferrer"><Button size="sm" icon={<MonitorPlay className="h-4 w-4" />}>Dial in</Button></a>}
          {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>{online ? 'Register' : 'Book a place'}</Button></a>}
        </div>
        <PrintUrl url={s.url ?? s.dial_in} />
      </div>
    </li>
  );
}

/** One month's wellbeing pack, laid out like a printed booklet. Used for the live pack and the import preview. */
export function PackView({ pack, sessions, support, preview }: { pack: WellbeingResource; sessions: WellbeingResource[]; support: WellbeingResource[]; preview?: boolean }) {
  const c = pack.content ?? {};
  const videos = c.videos ?? [];
  const tips = c.tips ?? [];
  const online = sessions.filter((s) => (s.content?.mode ?? (s.location === 'Online' ? 'online' : 'in_person')) === 'online').sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const inPerson = sessions.filter((s) => !online.includes(s)).sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const lines: PackSupport[] = [
    ...support.filter((s) => !s.archived_at).sort((a, b) => Number(b.is_crisis) - Number(a.is_crisis) || a.sort_order - b.sort_order)
      .map((s) => ({ name: s.title, phone: s.phone, url: s.url, summary: s.summary, crisis: s.is_crisis })),
    ...(c.extra_support ?? []),
  ] as (PackSupport & { crisis?: boolean })[];
  const month = pack.month ? monthName(pack.month) : '';

  return (
    <article className="pack bg-white text-steel-900">
      {/* Cover */}
      <header className="bg-coast-tide px-5 py-8 text-white sm:px-8 sm:py-10 print:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <WellbeingLockup on="dark" className="h-14 w-auto" />
          {!preview && <Button variant="onDark" size="sm" className="print:hidden" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print or save as PDF</Button>}
        </div>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-coast-mist">Monthly pack · {month}</p>
        <h1 className="mt-3 max-w-3xl text-[2.25rem] leading-[1.05] text-white sm:text-5xl">{c.main_topic || pack.title}</h1>
        {c.intro && <p className="mt-4 max-w-2xl text-base text-coast-mist sm:text-lg">{c.intro}</p>}
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 border-t border-white/30 pt-4 text-sm">
          {[[videos.length, videos.length === 1 ? 'video' : 'videos'], [online.length, online.length === 1 ? 'online session' : 'online sessions'], [inPerson.length, 'on your R&R']].map(([n, l]) => (
            <div key={String(l)} className="flex items-baseline gap-2"><dt className="font-display text-2xl">{n}</dt><dd className="font-semibold text-coast-mist">{l}</dd></div>
          ))}
        </dl>
      </header>

      <div className="space-y-8 px-5 py-7 sm:px-8 print:space-y-6 print:px-0">
        {tips.length > 0 && (
          <Section title={tips.length === 3 ? 'Three things to try' : 'Things to try'}>
            <ol className="grid gap-3 md:grid-cols-3">
              {tips.map((t, i) => (
                <li key={i} className="flex gap-3 border-l-[6px] border-coast-teal bg-coast-mist p-4 break-inside-avoid">
                  <span className="font-display text-3xl leading-none text-coast-tide">{i + 1}</span>
                  <span className="text-[15px] text-steel-900">{t}</span>
                </li>
              ))}
            </ol>
          </Section>
        )}

        {videos.length > 0 && (
          <Section title="Watch" icon={<CirclePlay className="h-6 w-6" />} sub="Short videos you can watch on your phone at camp or at home." count={videos.length}>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {videos.map((v, i) => (
                <li key={i} className="flex flex-col border border-steel-200 border-t-4 border-t-coast-teal bg-white p-4 break-inside-avoid">
                  {v.topic && <p className="text-xs font-bold uppercase tracking-wider text-coast-tide">{v.topic}</p>}
                  <p className="mt-1 text-[17px] font-bold leading-snug">{v.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-steel-600">
                    {[v.source, v.minutes ? `${v.minutes} min` : null].filter(Boolean).join(' · ')}
                    {v.captions && <span className="inline-flex items-center gap-1"><Captions className="h-4 w-4" />Captions</span>}
                  </p>
                  {v.why && <p className="mt-2 flex-1 text-sm text-steel-700">{v.why}</p>}
                  <div className="mt-3 print:hidden">
                    <a href={v.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<CirclePlay className="h-4 w-4" />}>Watch the video</Button></a>
                  </div>
                  <PrintUrl url={v.url} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        <div className={clsx('grid gap-8', online.length && inPerson.length && 'lg:grid-cols-2')}>
          {online.length > 0 && (
            <Section title="Dial in" icon={<MonitorPlay className="h-6 w-6" />} sub="Online sessions you can join from camp or home." count={online.length}>
              <ul className="space-y-2">{online.map((s) => <SessionRow key={s.id} s={s} />)}</ul>
            </Section>
          )}
          {inPerson.length > 0 && (
            <Section title="On your R&R" icon={<CalendarDays className="h-6 w-6" />} sub="Sessions and groups to go along to while you're home." count={inPerson.length}>
              <ul className="space-y-2">{inPerson.map((s) => <SessionRow key={s.id} s={s} />)}</ul>
            </Section>
          )}
        </div>

        {lines.length > 0 && (
          <Section title="Need to talk?" icon={<Phone className="h-6 w-6" />} sub="Free and confidential. You can call for yourself or about a mate.">
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {(lines as (PackSupport & { crisis?: boolean })[]).map((l, i) => (
                <li key={i} className={clsx('border-2 bg-white p-3 break-inside-avoid', l.crisis ? 'border-red-600' : 'border-coast-teal')}>
                  <a href={l.phone ? tel(l.phone) : l.url ?? undefined} className="flex items-center gap-3">
                    <Phone className={clsx('h-5 w-5 shrink-0', l.crisis ? 'text-red-600' : 'text-coast-tide')} />
                    <span className="min-w-0">
                      <span className="block font-bold">{l.name}</span>
                      {l.phone && <span className={clsx('block whitespace-nowrap font-display text-lg', l.crisis ? 'text-red-700' : 'text-coast-tide')}>{l.phone}</span>}
                      {l.summary && <span className="block text-sm text-steel-600">{l.summary}</span>}
                    </span>
                  </a>
                  {!l.phone && <PrintUrl url={l.url} />}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <footer className="border-t border-steel-200 pt-4 text-xs text-steel-500">
          {c.checked_on ? `Links checked on ${formatDate(c.checked_on)}. ` : ''}These services are run outside BCS and are confidential. Times are WA time.
        </footer>
      </div>
    </article>
  );
}
