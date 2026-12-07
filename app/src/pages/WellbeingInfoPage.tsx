import { ArrowRight, CalendarDays, ClipboardList, ExternalLink, HeartPulse, MapPin, Phone, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LEGAL_LINE, WellbeingLockup } from '../components/layout/BrandMark';
import { Button, Card, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { TZ } from '../lib/labels';
import type { WellbeingPublic } from '../lib/types';
import { RESULT, monthName } from '../lib/wellbeing';
import { URGENT } from '../lib/wellbeingGuide';
import { GetHelp } from './WellbeingPage';

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Links out of the page open a new tab, so nothing navigates inside the intranet's frame. */
const out = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** Where the buttons go: the app itself (staff sign in there). The demo has no real addresses, so it opens the demo. */
function appLink(path: string) {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`;
  return import.meta.env.VITE_MEMORY_ROUTER === '1' ? base : `${base}${path.replace(/^\//, '')}`;
}

/**
 * Wellbeing for the intranet (SharePoint Embed web part): no sign-in, information meant for everyone only.
 * The fatigue check and the survey stay in the app; the buttons open it in a new tab.
 */
export default function WellbeingInfoPage() {
  const [data, setData] = useState<WellbeingPublic | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    document.title = 'BCS Well-being';
    api.wellbeingPublic().then(setData).catch(() => setError(true));
  }, []);

  const crisis = data?.support.filter((s) => s.is_crisis) ?? [];
  const support = data?.support.filter((s) => !s.is_crisis) ?? [];
  const pack = data?.pack;
  const c = pack?.content ?? {};

  return (
    <div className="min-h-screen bg-white text-steel-900">
      <header className="bg-coast-tide px-4 py-6 text-white sm:px-6">
        <div className="mx-auto max-w-4xl">
        <WellbeingLockup on="dark" className="h-14 w-auto sm:h-16" />
        <h1 className="mt-4 text-[1.75rem] text-white sm:text-4xl">How are you going?</h1>
        <p className="mt-1 max-w-2xl text-sm text-coast-mist sm:text-base">Do your fatigue check before every shift, have your say in the monthly survey, and find support for you and your mates. Everything here is free and confidential.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href={appLink('/wellbeing')} {...out} className="inline-flex min-h-[48px] items-center gap-2 border-2 border-white bg-white px-4 text-sm font-bold uppercase tracking-[0.06em] text-coast-tide hover:bg-coast-mist">
            <HeartPulse className="h-5 w-5" />Do my fatigue check
          </a>
          <a href={appLink('/wellbeing/survey')} {...out} className="inline-flex min-h-[48px] items-center gap-2 border-2 border-white px-4 text-sm font-bold uppercase tracking-[0.06em] text-white hover:bg-coast-teal">
            <ClipboardList className="h-5 w-5" />Take this month's survey
          </a>
        </div>
        <p className="mt-2 text-xs text-coast-mist">Opens the BCS GRIT app in a new tab. Sign in with your usual details.</p>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-5 px-4 py-5 sm:px-6">
        <p className="border-l-4 border-red-600 bg-red-50 p-3 text-sm font-semibold text-steel-900">{URGENT}</p>
        {crisis.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {crisis.map((r) => (
              <a key={r.title} href={r.phone ? tel(r.phone) : r.url ?? '#'} {...out} className="flex min-h-[56px] items-center gap-3 border-2 border-red-600 bg-white px-4 py-2 hover:bg-red-50">
                <Phone className="h-5 w-5 shrink-0 text-red-600" />
                <span><span className="block font-bold">{r.title}{r.phone ? ` · ${r.phone}` : ''}</span>{r.summary && <span className="block text-sm text-steel-600">{r.summary}</span>}</span>
              </a>
            ))}
          </div>
        )}

        {!data && !error && <div className="py-6"><Spinner label="Loading this month's information…" /></div>}
        {error && <p className="text-sm text-steel-600">This month's information couldn't load. Open the Wellbeing page in the app instead.</p>}

        {pack && (
          <section className="border-l-[6px] border-coast-teal bg-coast-mist p-5">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-coast-tide">This month's topic · {monthName(pack.month)}</p>
            <h2 className="mt-1 font-display text-2xl uppercase leading-tight text-steel-900 sm:text-3xl">{c.main_topic || pack.title}</h2>
            {(c.intro || pack.summary) && <p className="mt-2 max-w-3xl text-sm text-steel-800 sm:text-base">{c.intro || pack.summary}</p>}
            {!!c.tips?.length && (
              <>
                <p className="mt-4 text-sm font-bold uppercase tracking-[0.06em] text-coast-tide">Try this month</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-steel-800">{c.tips.map((t) => <li key={t}>{t}</li>)}</ul>
              </>
            )}
            {!!c.videos?.length && (
              <>
                <p className="mt-4 text-sm font-bold uppercase tracking-[0.06em] text-coast-tide">Watch</p>
                <ul className="mt-1 divide-y divide-white border-y border-white">
                  {c.videos.map((v) => (
                    <li key={v.url + v.title}>
                      <a href={v.url} {...out} className="flex min-h-[48px] items-center gap-3 py-2 hover:underline">
                        <PlayCircle className="h-5 w-5 shrink-0 text-coast-tide" />
                        <span className="min-w-0 flex-1 text-sm"><span className="font-bold">{v.title}</span>{v.source ? ` · ${v.source}` : ''}{v.minutes ? ` · ${v.minutes} min` : ''}</span>
                        <ExternalLink className="h-4 w-4 shrink-0 text-steel-500" />
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <a href={appLink('/wellbeing/pack')} {...out} className="mt-4 inline-flex min-h-[44px] items-center gap-2 bg-coast-tide px-4 text-sm font-bold uppercase tracking-[0.06em] text-white hover:bg-coast-teal">
              Open the full pack<ArrowRight className="h-4 w-4" />
            </a>
          </section>
        )}

        {!!data?.sessions.length && (
          <Card title="Upcoming sessions" padded={false}>
            <p className="px-4 pt-3 text-sm text-steel-600">Dial in from site, or go along on your R&amp;R. Dial-in links are in the app.</p>
            <ul className="divide-y divide-steel-100">
              {data.sessions.map((s) => (
                <li key={s.title + s.starts_at} className="px-4 py-3">
                  <p className="font-bold">{s.title}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-steel-700"><CalendarDays className="h-4 w-4" />{when(s.starts_at)} (WA time){s.minutes ? ` · ${s.minutes} min` : ''}</p>
                  {s.location && <p className="mt-0.5 flex items-center gap-1.5 text-sm text-steel-700"><MapPin className="h-4 w-4" />{s.location}</p>}
                  {s.summary && <p className="mt-1 text-sm text-steel-600">{s.summary}</p>}
                  {s.url && <a href={s.url} {...out} className="mt-1 inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold underline">Details and registration<ExternalLink className="h-3.5 w-3.5" /></a>}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card title="Daily fatigue check">
          <p className="text-sm text-steel-700">Five quick questions in the app before you start work. You get a result straight away. Only you see your answers.</p>
          <ul className="mt-3 space-y-2">
            {(['green', 'amber', 'red'] as const).map((r) => (
              <li key={r} className={`border-l-[6px] p-3 text-sm ${r === 'green' ? 'border-green-600 bg-green-50' : r === 'amber' ? 'border-amber-400 bg-amber-50' : 'border-red-600 bg-red-50'}`}>
                <span className="font-bold uppercase">{RESULT[r].label}:</span> {RESULT[r].todo}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-steel-700">The monthly survey is anonymous: your name isn't sent with your answers, and results are only shown for groups of 5 or more people.</p>
        </Card>

        {support.length > 0 && (
          <Card title="Support" padded={false}>
            <ul className="divide-y divide-steel-100">
              {support.map((r) => (
                <li key={r.title} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1"><span className="block font-bold">{r.title}</span>{r.summary && <span className="block text-sm text-steel-700">{r.summary}</span>}</span>
                  {r.phone && <a href={tel(r.phone)}><Button size="sm" icon={<Phone className="h-4 w-4" />}>Call {r.phone}</Button></a>}
                  {r.url && <a href={r.url} {...out}><Button size="sm" variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>Website</Button></a>}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <GetHelp />

        <p className="pt-2 text-center text-xs text-steel-500">{LEGAL_LINE}</p>
      </div>
    </div>
  );
}
