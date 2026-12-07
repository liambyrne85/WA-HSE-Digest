// Monthly wellbeing packs: check the JSON the wellbeing agent produces before it is published.
import type { PackSessionInput, PackSupport, PackVideo, WellbeingPackImport, WellbeingResource } from './types';
import { perthToday } from './labels';

export interface PackCheck {
  pack: WellbeingPackImport | null;
  /** must fix before publishing */
  errors: string[];
  /** worth a look; publishing is still allowed */
  warnings: string[];
}

/** BCS house style: words never used, plus the region rule. */
const BANNED = ['ensure', 'adequate', 'appropriate', 'in accordance with', 'world-class', 'tier-1', 'tier 1'];
const EMOJI = /\p{Extended_Pictographic}/u;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const optStr = (v: unknown) => str(v) || null;
const num = (v: unknown) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const bool = (v: unknown) => (typeof v === 'boolean' ? v : v === 'yes' || v === 'true' ? true : v === 'no' || v === 'false' ? false : null);
const https = (v: unknown) => /^https:\/\/\S+$/i.test(str(v));

/** "2027-01", "2027-01-01" or "January 2027" → "2027-01". */
function normMonth(v: unknown): string | null {
  const s = str(v).toLowerCase();
  let m = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;
  m = s.match(/^([a-z]+)\s+(\d{4})$/);
  const i = m ? MONTHS.indexOf(m[1]) : -1;
  return m && i >= 0 ? `${m[2]}-${String(i + 1).padStart(2, '0')}` : null;
}

/** A start time; times with no offset are taken as WA time (UTC+8, no daylight saving). */
function normStart(v: unknown, where: string, out: PackCheck): string | null {
  const s = str(v);
  if (!s) { out.errors.push(`${where}: add a start date and time (starts_at)`); return null; }
  const local = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(s);
  const iso = local ? `${s.replace(' ', 'T')}${s.length === 16 ? ':00' : ''}+08:00` : s;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) { out.errors.push(`${where}: "${s}" is not a date and time`); return null; }
  if (local) out.warnings.push(`${where}: no time zone given, so it is taken as WA time`);
  else if (!/\+08:00$/.test(s)) out.warnings.push(`${where}: converted to WA time from ${s}`);
  if (d.getTime() < Date.now()) out.warnings.push(`${where}: this is in the past`);
  return iso;
}

function styleCheck(text: string, where: string, out: PackCheck) {
  const low = text.toLowerCase();
  const hits = BANNED.filter((w) => new RegExp(`\\b${w.replace('-', '[- ]')}\\b`).test(low));
  if (hits.length) out.warnings.push(`${where}: uses ${hits.map((w) => `"${w}"`).join(', ')} (BCS banned words)`);
  if (EMOJI.test(text)) out.warnings.push(`${where}: has an emoji`);
  if (/\bperth\b/i.test(text)) out.warnings.push(`${where}: says "Perth". Use the suburb and WA, or "Western Australia"`);
}

/** Parse and check pasted JSON. Accepts the pack object, or { "pack": { … } }. */
export function checkPack(text: string): PackCheck {
  const out: PackCheck = { pack: null, errors: [], warnings: [] };
  let raw: unknown;
  try { raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) {
    out.errors.push(`This is not valid JSON (${(e as Error).message}). Paste exactly what the agent gave you.`);
    return out;
  }
  const p = (raw && typeof raw === 'object' && 'pack' in (raw as object) ? (raw as { pack: unknown }).pack : raw) as Record<string, unknown>;
  if (!p || typeof p !== 'object' || Array.isArray(p)) { out.errors.push('Expected one pack: { "month": …, "main_topic": … }'); return out; }

  const month = normMonth(p.month);
  if (!month) out.errors.push('month: use the form 2027-01');
  const main = str(p.main_topic);
  if (!main) out.errors.push('main_topic: say what this month is about');

  const tips = (Array.isArray(p.tips) ? p.tips : []).map(str).filter(Boolean);
  if (tips.length !== 3) out.warnings.push(`tips: ${tips.length} given; three reads best`);

  const videos: PackVideo[] = [];
  (Array.isArray(p.videos) ? p.videos : []).forEach((v: Record<string, unknown>, i) => {
    const where = `Video ${i + 1}${str(v?.title) ? ` "${str(v.title)}"` : ''}`;
    if (!str(v?.title)) out.errors.push(`${where}: add a title`);
    if (!https(v?.url)) out.errors.push(`${where}: the link must start with https://`);
    const minutes = num(v?.minutes);
    if (minutes != null && minutes > 20) out.warnings.push(`${where}: ${minutes} minutes is long to watch at camp`);
    videos.push({ title: str(v?.title), url: str(v?.url), source: optStr(v?.source), minutes, topic: optStr(v?.topic), captions: bool(v?.captions), why: optStr(v?.why) });
  });
  if (!videos.length) out.warnings.push('No videos in this pack');

  const sessions = (key: 'online_sessions' | 'in_person_sessions', label: string): PackSessionInput[] =>
    (Array.isArray(p[key]) ? (p[key] as Record<string, unknown>[]) : []).map((s, i) => {
      const where = `${label} ${i + 1}${str(s?.title) ? ` "${str(s.title)}"` : ''}`;
      if (!str(s?.title)) out.errors.push(`${where}: add a title`);
      for (const k of ['dial_in', 'register_url'] as const) if (str(s?.[k]) && !https(s?.[k])) out.errors.push(`${where}: ${k} must start with https://`);
      if (key === 'online_sessions' && !str(s?.dial_in) && !str(s?.register_url)) out.errors.push(`${where}: add a dial_in or register_url link`);
      if (key === 'in_person_sessions' && !str(s?.venue) && !str(s?.suburb)) out.errors.push(`${where}: add the venue and suburb`);
      return {
        title: str(s?.title), starts_at: normStart(s?.starts_at, where, out) ?? '', host: optStr(s?.host), minutes: num(s?.minutes), cost: optStr(s?.cost),
        summary: optStr(s?.summary), register_url: optStr(s?.register_url), dial_in: optStr(s?.dial_in), recording: bool(s?.recording),
        venue: optStr(s?.venue), suburb: optStr(s?.suburb), state: optStr(s?.state) ?? (key === 'in_person_sessions' ? 'WA' : null),
        region: optStr(s?.region), family_welcome: bool(s?.family_welcome),
      };
    });
  const online = sessions('online_sessions', 'Online session');
  const inPerson = sessions('in_person_sessions', 'R&R session');

  const extra: PackSupport[] = (Array.isArray(p.extra_support) ? p.extra_support : [])
    .map((x: Record<string, unknown>) => ({ name: str(x?.name), phone: optStr(x?.phone), url: optStr(x?.url), summary: optStr(x?.summary) }))
    .filter((x) => x.name);
  extra.forEach((x) => { if (x.url && !https(x.url)) out.errors.push(`Support line "${x.name}": the link must start with https://`); });

  const checked = str(p.checked_on);
  if (!checked) out.warnings.push('checked_on: say when the links were last checked');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(checked)) out.warnings.push('checked_on: use the form 2026-12-28');
  else if ((Date.parse(perthToday()) - Date.parse(checked)) / 864e5 > 14) out.warnings.push(`checked_on: the links were checked more than two weeks ago (${checked})`);

  const pack: WellbeingPackImport = {
    month: month ?? '', title: optStr(p.title), main_topic: main, intro: optStr(p.intro), tips, videos,
    online_sessions: online, in_person_sessions: inPerson, extra_support: extra, checked_on: checked || null,
  };
  styleCheck(JSON.stringify({ ...pack, videos: pack.videos?.map(({ url: _u, ...v }) => v) }), 'Wording', out);
  return out.errors.length ? { ...out, pack: null } : { ...out, pack };
}

/** Rows the pack page shows for an import, before it is published (preview). */
export function previewRows(p: WellbeingPackImport): { pack: WellbeingResource; sessions: WellbeingResource[] } {
  const month = `${p.month}-01`;
  const base = { phone: null, file_path: null, is_crisis: false, sort_order: 100, archived_at: null, created_at: new Date().toISOString(), month, dial_in: null, location: null, starts_at: null, url: null };
  const pack: WellbeingResource = { ...base, id: 'preview', kind: 'pack', title: p.title ?? '', summary: p.intro ?? null,
    content: { main_topic: p.main_topic, intro: p.intro ?? '', tips: p.tips, videos: p.videos, extra_support: p.extra_support, checked_on: p.checked_on } };
  const sessions: WellbeingResource[] = [
    ...(p.online_sessions ?? []).map((s, i): WellbeingResource => ({ ...base, id: `po${i}`, kind: 'session', title: s.title, summary: s.summary ?? null,
      starts_at: s.starts_at, location: 'Online', dial_in: s.dial_in ?? null, url: s.register_url ?? null,
      content: { mode: 'online', host: s.host, minutes: s.minutes, cost: s.cost, recording: s.recording } })),
    ...(p.in_person_sessions ?? []).map((s, i): WellbeingResource => ({ ...base, id: `pi${i}`, kind: 'session', title: s.title, summary: s.summary ?? null,
      starts_at: s.starts_at, url: s.register_url ?? null, location: [s.venue, [s.suburb, s.state].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      content: { mode: 'in_person', host: s.host, minutes: s.minutes, cost: s.cost, family_welcome: s.family_welcome, region: s.region } })),
  ];
  return { pack, sessions };
}

/** The format the agent is asked to produce (shown on the import screen). */
export const PACK_EXAMPLE = `{
  "month": "2027-01",
  "main_topic": "Sleep and shift work",
  "intro": "Two or three sentences on why this matters this month.",
  "tips": ["First tip", "Second tip", "Third tip"],
  "videos": [
    { "title": "…", "source": "Sleep Health Foundation", "url": "https://…", "minutes": 6,
      "topic": "Sleep", "captions": true, "why": "One line on why it is worth watching" }
  ],
  "online_sessions": [
    { "title": "…", "host": "…", "starts_at": "2027-01-14T18:30:00+08:00", "minutes": 60,
      "dial_in": "https://…", "register_url": "https://…", "cost": "Free", "recording": true, "summary": "…" }
  ],
  "in_person_sessions": [
    { "title": "…", "host": "…", "starts_at": "2027-01-20T10:00:00+08:00", "minutes": 90,
      "venue": "…", "suburb": "Joondalup", "state": "WA", "region": "WA metro",
      "register_url": "https://…", "cost": "Free", "family_welcome": true, "summary": "…" }
  ],
  "extra_support": [ { "name": "…", "phone": "…", "url": "https://…" } ],
  "checked_on": "2026-12-28"
}`;
