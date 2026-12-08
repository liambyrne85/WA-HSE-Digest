// Linked safety tools (Take 5, Report a Hazard, Report an Incident): shift details,
// which template each one uses, and how answers carry from one form to the next.
import { api } from './api';
import { criticalRiskName, flaggedRisks } from './criticalRisks';
import { perthNowLocal, perthToday } from './labels';
import type { FormTemplate, FormTemplateVersion, Question, TemplateSchema } from './types';

export type SafetyKind = 'take5' | 'hazard' | 'incident';
export const SAFETY_KINDS: SafetyKind[] = ['take5', 'hazard', 'incident'];
export const isSafetyKind = (k: unknown): k is SafetyKind => SAFETY_KINDS.includes(k as SafetyKind);

export const SAFETY_TITLE: Record<SafetyKind, string> = { take5: 'Take 5', hazard: 'Report a hazard', incident: 'Report an incident' };
export const SAFETY_NOUN: Record<SafetyKind, string> = { take5: 'Take 5', hazard: 'hazard report', incident: 'incident report' };
const FALLBACK_NAME: Record<SafetyKind, string> = { take5: 'Take 5 / Step Back Risk Assessment', hazard: 'Hazard Report', incident: 'Incident Report' };

// ---- Shift details: entered once per shift, used to fill in each form ------------------------
export interface Shift {
  /** WA date (YYYY-MM-DD) the details were entered: they lapse the next day */
  date: string;
  projectId: string;
  area: string;
  supervisor: string;
}
const shiftKey = (userId: string) => `bcs-shift:${userId}`;

export function loadShift(userId: string | undefined): Shift | null {
  if (!userId) return null;
  try {
    const s = JSON.parse(localStorage.getItem(shiftKey(userId)) ?? 'null') as Shift | null;
    return s && s.date === perthToday() ? s : null;
  } catch { return null; }
}
export function saveShift(userId: string, s: Omit<Shift, 'date'>) {
  const v: Shift = { ...s, date: perthToday() };
  try { localStorage.setItem(shiftKey(userId), JSON.stringify(v)); } catch { /* private mode: kept for this visit only */ }
  return v;
}

// ---- Templates -------------------------------------------------------------------------------
export function safetyTemplate(templates: FormTemplate[], kind: SafetyKind) {
  const live = templates.filter((t) => t.status === 'published' && t.current_version_id);
  return live.find((t) => t.draft_schema?.settings?.kind === kind) ?? live.find((t) => t.name === FALLBACK_NAME[kind]) ?? null;
}

export async function loadSafetyForm(kind: SafetyKind): Promise<{ template: FormTemplate; version: FormTemplateVersion }> {
  const template = safetyTemplate(await api.listTemplates(), kind);
  if (!template?.current_version_id) throw new Error(`The ${SAFETY_NOUN[kind]} form is not set up yet. Ask the HSE team.`);
  const version = await api.getTemplateVersion(template.current_version_id);
  if (!version) throw new Error(`The ${SAFETY_NOUN[kind]} form is not set up yet. Ask the HSE team.`);
  return { template, version };
}

// ---- Answers ---------------------------------------------------------------------------------
export type Answers = Record<string, unknown>;
const qs = (schema: TemplateSchema) => schema.sections.flatMap((s) => s.questions);
const has = (schema: TemplateSchema, id: string) => qs(schema).some((q) => q.id === id);
/** Only keep answers the form has a question for (older template versions may lack some). */
export const fitAnswers = (schema: TemplateSchema, a: Answers) =>
  Object.fromEntries(Object.entries(a).filter(([k, v]) => has(schema, k) && v !== undefined && v !== ''));

/** Fresh form, filled in from the shift details. */
export function shiftAnswers(kind: SafetyKind, shift: Shift | null): Answers {
  const now = perthNowLocal();
  const area = shift?.area ?? '';
  const sup = shift?.supervisor ?? '';
  if (kind === 'take5') return { 'q-t5-when': now, 'q-t5-area': area, 'q-t5-sup': sup };
  if (kind === 'hazard') return { 'q-hz-date': perthToday(), 'q-hz-loc': area, 'q-hz-sup': sup };
  return { 'q-when': now, 'q-loc': area, 'q-inc-sup': sup };
}

/** Take 5 questions answered No or Unsure, and critical risks whose controls are not in place. */
export function take5Flags(schema: TemplateSchema, a: Answers) {
  const items: string[] = [];
  for (const q of qs(schema)) {
    const v = a[q.id];
    if (q.type === 'yes_no' && q.allowUnsure && (v === 'no' || v === 'unsure')) items.push(`${q.label} ${v === 'no' ? 'No' : 'Unsure'}`);
    if (q.type === 'critical_risks') {
      for (const r of flaggedRisks(v)) items.push(`${r.code} ${criticalRiskName(r.code)}: controls ${r.answer === 'no' ? 'not in place' : 'unsure'}`);
    }
  }
  return items;
}

const datePart = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : perthToday());
const withTime = (d: unknown) => `${datePart(d)}T${perthNowLocal().slice(11)}`;

/** Take 5 to Report a Hazard: who, where, when, the task and what was flagged. */
export function take5ToHazard(schema: TemplateSchema, a: Answers, ref: string | null): Answers {
  const flags = take5Flags(schema, a);
  const firstRisk = flaggedRisks(a['q-t5-cr'])[0];
  const desc = [
    flags.length ? `Flagged on ${ref ? `Take 5 ${ref}` : 'my Take 5'}:\n${flags.map((f) => `- ${f}`).join('\n')}` : '',
    a['q-t5-see'] ? `What I saw: ${String(a['q-t5-see'])}` : '',
  ].filter(Boolean).join('\n\n');
  return {
    'q-hz-date': datePart(a['q-t5-when']), 'q-hz-loc': a['q-t5-area'], 'q-hz-task': a['q-t5-task'], 'q-hz-sup': a['q-t5-sup'],
    'q-hz-desc': desc, ...(firstRisk ? { 'q-hz-crit': criticalRiskName(firstRisk.code) } : {}),
    'q-hz-control': a['q-t5-control'],
  };
}

/** Take 5 to Report an Incident (something already happened on the task). */
export function take5ToIncident(a: Answers, ref: string | null): Answers {
  const firstRisk = flaggedRisks(a['q-t5-cr'])[0];
  return {
    'q-when': a['q-t5-when'], 'q-loc': a['q-t5-area'], 'q-task-at': a['q-t5-task'], 'q-inc-sup': a['q-t5-sup'],
    ...(firstRisk ? { 'q-crit': criticalRiskName(firstRisk.code) } : {}),
    'q-desc': ref ? `Reported from Take 5 ${ref}.\n\n` : '',
  };
}

/** Report a Hazard to Report an Incident ("This is an incident"). */
export function hazardToIncident(a: Answers): Answers {
  return {
    'q-when': withTime(a['q-hz-date']), 'q-desc': a['q-hz-desc'], 'q-loc': a['q-hz-loc'], 'q-crit': a['q-hz-crit'],
    'q-photo': a['q-hz-photo'], 'q-task-at': a['q-hz-task'], 'q-inc-sup': a['q-hz-sup'],
    'q-actions': a['q-hz-control'], 'q-made-safe': a['q-hz-safe'],
  };
}

export const questionById = (schema: TemplateSchema, id: string): Question | undefined => qs(schema).find((q) => q.id === id);
