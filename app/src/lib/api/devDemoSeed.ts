// Demo data for People › Development: the real catalogue (from supabase/seed/alison-courses-seed.json,
// via scripts/gen-dev-catalogue.mjs) plus a few people part-way through their pathways.
import type {
  DevCourse, DevEnrolment, DevEnrolmentEvent, DevFocusArea, DevLevel, DevPathwayAssignment, DevPathwayCourse, DevStatus, DevTier,
} from '../types';
import CATALOGUE from './devCatalogue.json';

export interface DevDemoDb {
  tiers: DevTier[];
  focusAreas: DevFocusArea[];
  courses: DevCourse[];
  pathway: DevPathwayCourse[];
  enrolments: DevEnrolment[];
  events: DevEnrolmentEvent[];
  assignments: DevPathwayAssignment[];
  /** profile id → target pathway */
  targets: Record<string, string | null>;
}

const ts = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const day = (n: number) => ts(n).slice(0, 10);

export function buildDevSeed(): DevDemoDb {
  const created = ts(-120);
  const tiers: DevTier[] = CATALOGUE.tiers.map((t) => ({ id: `dt-${t.code}`, code: t.code, name: t.name, description: t.description, sort_order: t.sort_order }));
  const focusAreas: DevFocusArea[] = CATALOGUE.focus_areas.map((f, i) => ({ id: `df-${i + 1}`, name: f.name, sort_order: f.sort_order }));
  const focusId = (name: string) => focusAreas.find((f) => f.name === name)?.id ?? null;
  const courses: DevCourse[] = CATALOGUE.courses.map((c, i) => ({
    id: `dc-${i + 1}`, title: c.title, provider: c.provider ?? 'Alison', external_url: c.external_url, focus_area_id: focusId(c.focus_area),
    level: (c.level as DevLevel | null) ?? null, est_hours_min: c.est_hours_min, est_hours_max: c.est_hours_max, is_diploma: c.is_diploma,
    description: null, is_active: true, created_at: created, updated_at: created,
  }));
  const pathway: DevPathwayCourse[] = CATALOGUE.courses.map((c, i) => ({
    id: `dp-${i + 1}`, tier_id: `dt-${c.tier}`, course_id: `dc-${i + 1}`, requirement: c.requirement.toLowerCase() as DevPathwayCourse['requirement'],
    sort_order: c.sort_order, archived_at: null,
  }));
  const course = (title: string) => courses.find((c) => c.title === title)!.id;
  const coreOf = (code: string) => pathway.filter((p) => p.tier_id === `dt-${code}` && p.requirement === 'core').map((p) => p.course_id);

  const enrolments: DevEnrolment[] = [];
  const events: DevEnrolmentEvent[] = [];
  const assignments: DevPathwayAssignment[] = [];
  let n = 0;
  const ev = (e: DevEnrolment, event: DevEnrolmentEvent['event'], at: number, from: string | null, to: string | null, actor: string | null, comment: string | null = null) =>
    events.push({ id: `dev-ev-${events.length + 1}`, enrolment_id: e.id, event, from_value: from, to_value: to, comment, actor_id: actor, created_at: ts(at) });

  /** One enrolment with a consistent history. Day offsets are from today (negative = past). */
  const enrol = (o: {
    who: string; courseId: string; by?: string | null; tier?: string; assignment?: string; due?: number | null; note?: string;
    status: DevStatus; createdAt: number; startedAt?: number; submittedAt?: number; completedAt?: number; verifier?: string; cert?: string; evidence?: string;
  }) => {
    n += 1;
    const source = !o.by ? 'self' : o.by === 'u-admin' ? 'admin' : 'manager';
    const e: DevEnrolment = {
      id: `dev-en-${n}`, profile_id: o.who, course_id: o.courseId, source, assigned_by: o.by ?? null,
      pathway_tier_id: o.tier ? `dt-${o.tier}` : null, pathway_assignment_id: o.assignment ?? null,
      due_date: o.due == null ? null : day(o.due), note_from_assigner: o.note ?? null, status: o.status,
      started_at: o.startedAt != null ? ts(o.startedAt) : null,
      submitted_at: o.submittedAt != null && o.status !== 'in_progress' ? ts(o.submittedAt) : null,
      completed_at: o.completedAt != null ? ts(o.completedAt) : null,
      certificate_url: o.submittedAt != null ? (o.cert ?? 'https://alison.com/certification/check/sample') : null, certificate_file: null,
      evidence_note: o.evidence ?? null, verified_by: o.completedAt != null ? (o.verifier ?? null) : null, verified_at: o.completedAt != null ? ts(o.completedAt) : null,
      withdrawn_at: null, created_at: ts(o.createdAt), updated_at: ts(o.completedAt ?? o.submittedAt ?? o.startedAt ?? o.createdAt),
    };
    enrolments.push(e);
    ev(e, 'created', o.createdAt, null, 'not_started', o.by ?? o.who, o.note ?? null);
    if (o.startedAt != null) ev(e, 'status_changed', o.startedAt, 'not_started', 'in_progress', o.who);
    if (o.submittedAt != null) ev(e, 'cert_submitted', o.submittedAt, 'in_progress', 'submitted', o.who, o.evidence ?? null);
    if (o.completedAt != null) ev(e, 'verified', o.completedAt, 'submitted', 'completed', o.verifier ?? null);
    return e;
  };
  const assignPathway = (who: string, code: string, by: string, at: number, due: number | null, note: string | null) => {
    const a: DevPathwayAssignment = { id: `dev-pa-${assignments.length + 1}`, profile_id: who, tier_id: `dt-${code}`, assigned_by: by,
      due_date: due == null ? null : day(due), note, courses_added: 0, created_at: ts(at) };
    assignments.push(a);
    return a;
  };

  // Mia Thompson (Supervisor): Leading Hand done, now on the Supervisor pathway.
  coreOf('LEADING_HAND').forEach((cid, i) => enrol({ who: 'u-sup', courseId: cid, by: 'u-pm', tier: 'LEADING_HAND', status: 'completed',
    createdAt: -110, startedAt: -105 + i * 5, submittedAt: -100 + i * 6, completedAt: -98 + i * 6, verifier: 'u-pm' }));
  const miaSup = assignPathway('u-sup', 'SUPERVISOR', 'u-pm', -30, 120, 'Work through these before the next shutdown. Start with the diploma.');
  coreOf('SUPERVISOR').forEach((cid) => {
    const title = courses.find((c) => c.id === cid)!.title;
    if (title === 'Diploma in Supervision') enrol({ who: 'u-sup', courseId: cid, by: 'u-pm', tier: 'SUPERVISOR', assignment: miaSup.id, due: 120, note: miaSup.note!, status: 'in_progress', createdAt: -30, startedAt: -26 });
    else if (title === 'Emotional Intelligence for Effective Leadership') enrol({ who: 'u-sup', courseId: cid, by: 'u-pm', tier: 'SUPERVISOR', assignment: miaSup.id, due: 120, note: miaSup.note!, status: 'completed', createdAt: -30, startedAt: -25, submittedAt: -12, completedAt: -10, verifier: 'u-pm', evidence: 'Did this on R&R' });
    else enrol({ who: 'u-sup', courseId: cid, by: 'u-pm', tier: 'SUPERVISOR', assignment: miaSup.id, due: 120, note: miaSup.note!, status: 'not_started', createdAt: -30 });
  });
  miaSup.courses_added = coreOf('SUPERVISOR').length;

  // Jordan Reid (User, reports to Mia): part-way through Leading Hand.
  const jordan = assignPathway('u-emp', 'LEADING_HAND', 'u-sup', -40, 35, 'First step towards Leading Hand. One a swing is plenty.');
  const plan: [DevStatus, number?, number?, number?][] = [
    ['completed', -36, -30, -28], ['completed', -29, -22, -20], ['completed', -21, -15, -14], ['submitted', -12, -2],
    ['in_progress', -6], ['not_started'], ['not_started'],
  ];
  coreOf('LEADING_HAND').forEach((cid, i) => {
    const [status, s, sub, done] = plan[i] ?? ['not_started'];
    enrol({ who: 'u-emp', courseId: cid, by: 'u-sup', tier: 'LEADING_HAND', assignment: jordan.id, due: 35, note: jordan.note!, status,
      createdAt: -40, startedAt: s, submittedAt: sub, completedAt: done, verifier: 'u-sup', evidence: status === 'submitted' ? 'Certificate from Alison attached as a link' : undefined });
  });
  jordan.courses_added = coreOf('LEADING_HAND').length;
  enrol({ who: 'u-emp', courseId: course('Writing Better E-Mails'), status: 'in_progress', createdAt: -9, startedAt: -8 });

  // Ella Martin (User, reports to Mia): one overdue, one waiting to start.
  enrol({ who: 'u-emp3', courseId: course('Hazard Management in the Workplace'), by: 'u-sup', status: 'in_progress', due: -5, createdAt: -45, startedAt: -30, note: 'Before you step up on the next job.' });
  enrol({ who: 'u-emp3', courseId: course('Communication Essentials'), by: 'u-sup', status: 'not_started', due: 21, createdAt: -45 });

  // Tom Walsh (User, reports to Luke): enrolled himself.
  enrol({ who: 'u-emp2', courseId: course('Introduction to Soft Skills'), status: 'not_started', createdAt: -3 });

  // Luke Byrne (Supervisor): sent in a certificate for Daniel to check.
  enrol({ who: 'u-sup2', courseId: course('Introduction to Coaching and Mentoring Techniques'), by: 'u-pm', tier: 'SUPERVISOR', due: 14, status: 'submitted',
    createdAt: -50, startedAt: -40, submittedAt: -1, evidence: 'Passed with 86%' });

  return {
    tiers, focusAreas, courses, pathway, enrolments, events, assignments,
    targets: { 'u-sup': 'dt-SUPERVISOR', 'u-emp': 'dt-LEADING_HAND', 'u-emp3': 'dt-LEADING_HAND', 'u-sup2': 'dt-SUPERVISOR', 'u-pm': 'dt-SUPERINTENDENT' },
  };
}
