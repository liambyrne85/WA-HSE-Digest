// Wellbeing check-ins, word for word from the Staff Wellbeing and Fatigue Survey (December 2026):
// the daily fatigue check (D1 to D6) and the monthly wellbeing survey (M1 to M11).
// The database works out the fatigue result itself; fatigueResult() below mirrors it so the app can show it straight away.
import type { BadgeColor, Counts, FatigueResult, Sleep24, Sleep48, WellbeingCheckinInput, WellbeingSurveyResults } from './types';

// ---------------------------------------------------------------------------
// Daily fatigue check
// ---------------------------------------------------------------------------
export const D1 = { q: 'How many hours did you sleep in the last 24 hours?', options: [['lt5', 'Less than 5'], ['5to7', '5 to under 7'], ['7plus', '7 or more']] as [Sleep24, string][] };
export const D2 = { q: 'How many hours did you sleep in the last 48 hours?', options: [['lt12', 'Less than 12'], ['12plus', '12 or more']] as [Sleep48, string][] };
export const D3 = {
  q: 'How alert do you feel right now?',
  scale: [
    'Fully alert, wide awake',
    'Very lively, responsive, but not at peak',
    'Okay, somewhat fresh',
    'A little tired, less than fresh',
    'Moderately tired, let down',
    'Extremely tired, very difficult to concentrate',
    'Completely exhausted, unable to function effectively',
  ],
};
export const D4 = { q: "By the end of today's shift, will you have been awake for longer than the total hours you slept in the last 48 hours?" };
export const D5 = { q: 'Is anything else affecting your ability to work safely today?', hint: 'For example illness, medication, an injury or a personal worry' };
export const D6 = {
  q: 'What is contributing most today?',
  hint: 'Choose up to 3',
  options: [
    ['long_hours', 'Long hours or overtime'],
    ['shift_work', 'Shift, night or on-call work'],
    ['early_start', 'Early start'],
    ['commute', 'Commute or work travel'],
    ['demanding_work', 'Physically or mentally demanding work'],
    ['breaks_recovery', 'Not enough breaks, or not enough recovery time between shifts'],
    ['conditions', 'Heat, cold, noise or other conditions at work'],
    ['family', 'Family or caring responsibilities'],
    ['poor_sleep', 'Poor sleep for other reasons'],
    ['illness', 'Illness or health issues'],
  ] as [string, string][],
};
export const causeLabel = (k: string) => D6.options.find(([key]) => key === k)?.[1] ?? k;

export const RESULT: Record<FatigueResult, { label: string; color: BadgeColor; todo: string }> = {
  green: { label: 'Green', color: 'green', todo: 'Start work as normal and take your scheduled breaks.' },
  amber: {
    label: 'Amber', color: 'amber',
    todo: 'Tell your supervisor before starting safety-critical work such as driving, operating plant, working at heights or working alone. '
      + 'Agree on controls such as extra breaks, task rotation, a buddy check or no long solo drives. Check again halfway through your shift.',
  },
  red: { label: 'Red', color: 'red', todo: "Don't start safety-critical work or drive. Talk to your supervisor now about rest, other duties or a lift home." },
};

/** The result from D1 to D5, or null until all five are answered. The most serious row applies. */
export function fatigueResult(f: Partial<WellbeingCheckinInput>): FatigueResult | null {
  if (!f.sleep_24h || !f.sleep_48h || !f.alertness || f.awake_longer == null || f.other_factor == null) return null;
  if (f.sleep_24h === 'lt5' || f.sleep_48h === 'lt12' || f.alertness >= 6 || f.awake_longer) return 'red';
  if (f.sleep_24h === '5to7' || f.alertness >= 4 || f.other_factor) return 'amber';
  return 'green';
}

// ---------------------------------------------------------------------------
// Monthly wellbeing survey
// ---------------------------------------------------------------------------
export const AGREE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
export const OFTEN = ['Never', 'Rarely', 'Sometimes', 'Often', 'Almost always'];
export const HEALTH = ['Excellent', 'Very good', 'Good', 'Fair', 'Poor'];

export const M1 = { q: 'Which area do you work in?' };
export const M2 = {
  q: 'Which of these are a regular part of your work?', hint: 'Choose all that apply',
  options: [
    ['standard', 'Standard daytime hours'],
    ['early', 'Early starts (before 6 am)'],
    ['shift', 'Shift or night work'],
    ['on_call', 'On-call or after-hours callouts'],
    ['overtime', 'Regular overtime, or days longer than 10 hours'],
    ['driving', 'Long-distance driving or travel for work'],
    ['alone_remote', 'Working alone, or in remote or isolated locations'],
    ['physical', 'Physically demanding work'],
    ['public', 'Dealing with customers or the public'],
  ] as [string, string][],
};
export const M3 = {
  q: 'How much do you agree with each statement?',
  statements: [
    'My workload is manageable within my normal hours.',
    'I have a say in how I do my work.',
    'I can take the breaks I need during my workday.',
    "I'm clear on what is expected of me in my role.",
    'My supervisor supports me when I need it.',
    'Changes that affect my work are explained well.',
    "I'm recognised when I do good work.",
    "I'm treated fairly at work.",
    'My physical work environment (heat, noise, equipment, workspace) is safe and comfortable.',
    'I feel safe to speak up or report a problem without negative consequences.',
  ],
};
export const M4 = {
  q: 'In the past month, have you experienced or witnessed any of these at work?', hint: 'Choose all that apply',
  options: [
    ['bullying', 'Bullying'],
    ['harassment', 'Harassment, including sexual harassment'],
    ['discrimination', 'Discrimination'],
    ['public_aggression', 'Aggression or violence from customers or the public'],
    ['colleague_aggression', 'Aggression or violence from colleagues'],
    ['traumatic', 'A traumatic or distressing incident'],
    ['conflict', 'Ongoing conflict with co-workers or managers'],
    ['none', 'None of these'],
    ['prefer_not', 'Prefer not to say'],
  ] as [string, string][],
  /** these two stand alone */
  exclusive: ['none', 'prefer_not'],
};
export const M5 = { q: 'In the past month, how often have you felt stressed or under pressure because of work?' };
export const M6 = { q: 'How often does work leave you too drained to enjoy life outside work?' };
export const M7 = { q: 'Overall, how would you rate your health and wellbeing at the moment?' };
export const M8 = {
  q: 'Which areas would you most like support with at the moment?', hint: 'Choose up to 3',
  options: [
    ['sleep', 'Sleep and fatigue'],
    ['stress', 'Stress management or mental health'],
    ['activity', 'Physical activity and fitness'],
    ['eating', 'Healthy eating'],
    ['alcohol', 'Reducing alcohol'],
    ['smoking', 'Quitting smoking or vaping'],
    ['balance', 'Work-life balance'],
    ['financial', 'Financial wellbeing'],
    ['health_checks', 'Health checks (for example skin checks, heart health, flu vaccination)'],
    ['none', 'None right now'],
  ] as [string, string][],
  exclusive: ['none'],
};
export const M9 = {
  q: 'Do you know how to get support at work if you need it?', hint: 'For example MATES, your supervisor, HR, or a Safety and Health Representative',
  options: [['yes', 'Yes'], ['not_sure', 'Not sure'], ['no', 'No']] as [string, string][],
};
export const M10 = { q: 'What is one change at work that would most improve your wellbeing or reduce fatigue?' };
export const M11 = { q: 'Is there anything else you would like to tell us?' };

export const SURVEY_PARTS = ['About your work', 'Your work environment', 'Your health and wellbeing', 'Your ideas'];

/** Choose-all lists where "None" or "Prefer not to say" stand alone, with an optional limit. */
export function toggleChoice(list: string[], key: string, exclusive: string[] = [], max?: number): string[] {
  if (list.includes(key)) return list.filter((k) => k !== key);
  if (exclusive.includes(key)) return [key];
  const next = [...list.filter((k) => !exclusive.includes(k)), key];
  return max && next.length > max ? list : next;
}

// ---------------------------------------------------------------------------
// Results: the survey's suggested flags (starting points for review, not validated cut-offs)
// ---------------------------------------------------------------------------
export interface SurveyFlag { key: string; title: string; detail: string; response: string }
const sum = (c: Counts | undefined, keys: string[]) => keys.reduce((n, k) => n + (c?.[k] ?? 0), 0);
export const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export function surveyFlags(r: WellbeingSurveyResults): SurveyFlag[] {
  if (r.hidden) return [];
  const n = r.responses;
  const out: SurveyFlag[] = [];
  (r.m3 ?? []).forEach((c, i) => {
    const p = pct(sum(c, ['1', '2']), n);
    if (p >= 30) {
      out.push({ key: `m3-${i}`, title: `M3${String.fromCharCode(97 + i)}: ${p}% disagree`, detail: M3.statements[i]!,
        response: 'Treat it as a hazard: assess and control it with that team.' });
    }
  });
  const harmful = sum(r.harms, ['bullying', 'harassment', 'discrimination', 'public_aggression', 'colleague_aggression']);
  if (harmful > 0) {
    out.push({ key: 'm4', title: `M4: ${harmful} report${harmful === 1 ? '' : 's'} of violence, harassment, bullying or discrimination`, detail: M4.q,
      response: 'Review controls and reporting pathways; remind staff how to report.' });
  }
  const stress = pct(sum(r.stress, ['4', '5']), n);
  const drained = pct(sum(r.drained, ['4', '5']), n);
  if (stress >= 30 || drained >= 30) {
    out.push({ key: 'm5', title: `Stress or burnout: ${Math.max(stress, drained)}% "Often" or "Almost always"`, detail: `${M5.q} / ${M6.q}`,
      response: 'Check the workload, support and recognition results in M3 for the same group.' });
  }
  const unsure = pct(sum(r.knows_support, ['not_sure', 'no']), n);
  if (unsure >= 20) {
    out.push({ key: 'm9', title: `M9: ${unsure}% "Not sure" or "No"`, detail: M9.q, response: 'Re-promote MATES (1300 642 111) and how to raise concerns.' });
  }
  return out;
}

/** WA-time month key, e.g. 2026-12-01. */
export const monthStart = (ymd: string) => `${ymd.slice(0, 7)}-01`;
export const monthName = (ymd: string) => new Date(`${ymd.slice(0, 10)}T00:00:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
