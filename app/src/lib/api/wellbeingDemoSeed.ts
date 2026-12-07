// Demo data for Wellbeing: a month of fatigue checks across the team, and anonymous
// survey responses for last month and this month. Made up, but repeatable.
import { fatigueResult } from '../wellbeing';
import type { Sleep24, Sleep48, WellbeingCheckin, WellbeingSurveyInput } from '../types';

export interface SurveyDemoDb {
  /** anonymous: no person, no time */
  responses: (WellbeingSurveyInput & { id: string; survey_month: string })[];
  /** who has done which month (never linked to a response) */
  completions: { profile_id: string; survey_month: string }[];
}

const perthDay = (offset: number) =>
  new Date(Date.now() + offset * 864e5).toLocaleDateString('en-CA', { timeZone: 'Australia/Perth' });

/** A small repeatable random sequence, so the demo looks the same every time. */
function rand(seed: number) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

export function buildCheckinSeed(): WellbeingCheckin[] {
  const r = rand(7);
  const people = ['u-sup', 'u-sup2', 'u-emp2', 'u-emp3', 'u-emp4', 'u-emp5', 'u-emp6', 'u-acme1', 'u-bravo1'];
  const out: WellbeingCheckin[] = [];
  for (let d = -28; d <= -1; d += 1) {
    people.forEach((p, i) => {
      if (r() < 0.35) return; // not everyone works every day
      const x = r();
      const sleep_24h: Sleep24 = x < 0.06 ? 'lt5' : x < 0.24 ? '5to7' : '7plus';
      const sleep_48h: Sleep48 = sleep_24h === 'lt5' && r() < 0.5 ? 'lt12' : '12plus';
      const alertness = sleep_24h === '7plus' ? 1 + Math.floor(r() * 3) : 3 + Math.floor(r() * 3);
      const input = { sleep_24h, sleep_48h, alertness, awake_longer: false, other_factor: r() < 0.05, causes: [] as string[] };
      const result = fatigueResult(input)!;
      const causes = result === 'green' ? [] : [['early_start', 'commute'], ['long_hours', 'shift_work'], ['poor_sleep'], ['conditions', 'early_start'], ['family']][(i + d + 30) % 5]!;
      const date = perthDay(d);
      out.push({
        id: `wc-${out.length + 1}`, profile_id: p, checkin_date: date, ...input, causes, result, fit_for_work: result !== 'red',
        note: null, project_id: null, created_at: `${date}T05:${String(10 + (i * 3) % 40).padStart(2, '0')}:00+08:00`,
      });
    });
  }
  return out;
}

export function buildSurveySeed(): SurveyDemoDb {
  const r = rand(42);
  const thisMonth = `${perthDay(0).slice(0, 7)}-01`;
  const last = new Date(`${thisMonth}T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() - 1);
  const lastMonth = last.toISOString().slice(0, 10);
  const areas = ['Field and site crews', 'Field and site crews', 'Field and site crews', 'Workshop and yard', 'Office and support', null];
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
  const ideas = [
    'More notice when rosters change.', 'Shade and cold water at the laydown area.', 'Fewer early starts after a night shift.',
    'A second ute so we are not waiting on lifts.', 'Toolbox talks that finish on time.', 'Someone to talk to on site who is not the boss.',
    'Better swaps on R&R so we get home on time.', '',
  ];
  const responses: SurveyDemoDb['responses'] = [];
  const make = (month: string, n: number) => {
    for (let k = 0; k < n; k += 1) {
      const tough = r() < 0.35;
      const m3 = Array.from({ length: 10 }, (_, i) => {
        const base = tough && (i === 0 || i === 2) ? 2 : 4;
        return Math.min(5, Math.max(1, base + Math.round((r() - 0.5) * 2)));
      });
      const patterns = ['standard'];
      if (r() < 0.5) patterns.push('early');
      if (r() < 0.4) patterns.push('overtime');
      if (r() < 0.3) patterns.push('driving');
      if (r() < 0.6) patterns.push('physical');
      responses.push({
        id: `ws-${responses.length + 1}`, survey_month: month, area: pick(areas), work_patterns: patterns, m3,
        harms: r() < 0.12 ? ['conflict'] : r() < 0.06 ? ['public_aggression'] : r() < 0.05 ? ['prefer_not'] : ['none'],
        stress: tough ? 4 : 2 + Math.floor(r() * 2), drained: tough ? 4 : 2 + Math.floor(r() * 2), health: 2 + Math.floor(r() * 3),
        support_areas: r() < 0.5 ? ['sleep', 'balance'] : r() < 0.5 ? ['stress'] : ['none'],
        knows_support: r() < 0.75 ? 'yes' : 'not_sure',
        one_change: pick(ideas) || null, anything_else: r() < 0.15 ? 'Thanks for asking.' : null,
      });
    }
  };
  make(lastMonth, 14);
  make(thisMonth, 6);
  const done = (month: string, ids: string[]) => ids.map((profile_id) => ({ profile_id, survey_month: month }));
  return {
    responses,
    completions: [
      ...done(lastMonth, ['u-sup', 'u-sup2', 'u-emp', 'u-emp2', 'u-emp3', 'u-emp4', 'u-emp5', 'u-emp6', 'u-pm', 'u-hset', 'u-acme1', 'u-bravo1', 'u-admin', 'u-acme2']),
      ...done(thisMonth, ['u-sup2', 'u-emp2', 'u-emp5', 'u-pm', 'u-acme1', 'u-bravo1']),
    ],
  };
}
