// People › Development: shared rules for progress, overdue and labels.
// Progress = completed core courses ÷ core courses in the pathway.
// Overdue  = due date before today (WA) and not completed or withdrawn.
import { perthToday } from './labels';
import type { BadgeColor, DevCatalogue, DevCourse, DevEnrolment, DevEnrolmentEvent, DevPathwayCourse, DevStatus, DevTier } from './types';

export const DEV_STATUS: Record<DevStatus, { label: string; color: BadgeColor }> = {
  not_started: { label: 'Not started', color: 'slate' },
  in_progress: { label: 'In progress', color: 'blue' },
  submitted: { label: 'Awaiting verification', color: 'amber' },
  completed: { label: 'Completed', color: 'green' },
  withdrawn: { label: 'Withdrawn', color: 'slate' },
};

export const DEV_EVENT: Record<DevEnrolmentEvent['event'], string> = {
  created: 'Enrolled',
  status_changed: 'Status changed',
  due_date_changed: 'Due date changed',
  cert_submitted: 'Completion submitted',
  verified: 'Verified',
  rejected: 'Sent back',
  withdrawn: 'Withdrawn',
};

export const DEV_SOURCE = { self: 'Enrolled themselves', manager: 'Assigned by their manager', admin: 'Assigned by Admin/HR' } as const;

export const isOpen = (e: Pick<DevEnrolment, 'status'>) => e.status === 'not_started' || e.status === 'in_progress';
export const isLive = (e: Pick<DevEnrolment, 'status'>) => e.status !== 'withdrawn';
export const isOverdue = (e: Pick<DevEnrolment, 'status' | 'due_date'>, today = perthToday()) =>
  !!e.due_date && e.due_date < today && e.status !== 'completed' && e.status !== 'withdrawn';

/** "3–4 hours", "Diploma", or null when the provider doesn't say. */
export function hoursLabel(c: Pick<DevCourse, 'est_hours_min' | 'est_hours_max' | 'is_diploma'>) {
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const h = c.est_hours_min != null && c.est_hours_max != null
    ? `${f(c.est_hours_min)}–${f(c.est_hours_max)} hours`
    : c.est_hours_min != null ? `${f(c.est_hours_min)}+ hours` : c.est_hours_max != null ? `Up to ${f(c.est_hours_max)} hours` : null;
  if (c.is_diploma) return h ? `Diploma · ${h}` : 'Diploma (longer course)';
  return h;
}

export type DurationFilter = 'any' | 'short' | 'medium' | 'long';
export const DURATION: Record<DurationFilter, string> = { any: 'Any length', short: 'Up to 3 hours', medium: '3 to 5 hours', long: 'Over 5 hours or a diploma' };
export function matchesDuration(c: DevCourse, d: DurationFilter) {
  if (d === 'any') return true;
  const max = c.est_hours_max ?? c.est_hours_min;
  if (d === 'long') return c.is_diploma || (max != null && max > 5);
  if (max == null || c.is_diploma) return false;
  return d === 'short' ? max <= 3 : max > 3 && max <= 5;
}

/** Live pathway links for a tier (active courses only), in order. */
export function tierLinks(cat: DevCatalogue, tierId: string, opts: { includeInactive?: boolean } = {}): (DevPathwayCourse & { course: DevCourse })[] {
  return cat.pathway
    .filter((p) => p.tier_id === tierId && !p.archived_at)
    .map((p) => ({ ...p, course: cat.courses.find((c) => c.id === p.course_id)! }))
    .filter((p) => p.course && (opts.includeInactive || p.course.is_active))
    .sort((a, b) => (a.requirement === b.requirement ? a.sort_order - b.sort_order : a.requirement === 'core' ? -1 : 1));
}

/** Core courses from the pathways below this one (shown as "Foundation"). */
export function foundationLinks(cat: DevCatalogue, tier: DevTier) {
  return cat.tiers.filter((t) => t.sort_order < tier.sort_order).sort((a, b) => a.sort_order - b.sort_order)
    .flatMap((t) => tierLinks(cat, t.id).filter((p) => p.requirement === 'core').map((p) => ({ ...p, fromTier: t })));
}

export interface DevProgress {
  done: number;
  total: number;
  pct: number;
  inProgress: number;
  overdue: number;
  awaiting: number;
}

/** A person's progress on a pathway, plus their open work across all their courses. */
export function progressFor(cat: DevCatalogue, mine: DevEnrolment[], tierId: string | null, today = perthToday()): DevProgress {
  const core = tierId ? tierLinks(cat, tierId).filter((p) => p.requirement === 'core').map((p) => p.course_id) : [];
  const done = core.filter((cid) => mine.some((e) => e.course_id === cid && e.status === 'completed')).length;
  return {
    done, total: core.length, pct: core.length ? Math.round((done / core.length) * 100) : 0,
    inProgress: mine.filter((e) => e.status === 'in_progress').length,
    overdue: mine.filter((e) => isOverdue(e, today)).length,
    awaiting: mine.filter((e) => e.status === 'submitted').length,
  };
}

/** The pathway someone is working towards: set on their profile, else the latest one assigned to them. */
export function targetTier(targets: Record<string, string | null>, mine: DevEnrolment[], pid: string): string | null {
  if (targets[pid]) return targets[pid]!;
  const latest = [...mine].filter((e) => e.pathway_tier_id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return latest?.pathway_tier_id ?? null;
}

/** The comment from the latest "sent back", if the course hasn't been resubmitted since. */
export function lastRejection(events: DevEnrolmentEvent[], e: DevEnrolment) {
  const mine = events.filter((x) => x.enrolment_id === e.id);
  const last = mine[mine.length - 1];
  return e.status === 'in_progress' && last?.event === 'rejected' ? last : null;
}
