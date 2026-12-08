import type { Api, DemoAccount, Session } from './types';
import { buildDemoSeed, seedLevel, type DemoDb } from './demoSeed';
import { buildDevSeed } from './devDemoSeed';
import { buildSurveySeed } from './wellbeingDemoSeed';
import { fatigueResult, monthStart } from '../wellbeing';
import { computeSummary, MODULE_PREFIX, SAFETY_REF_PREFIX, nextStatus, recordDateFor, resolveSubmitStatus, ruleRecord } from '../recordsLogic';
import { addDays, formatDate, perthToday } from '../labels';
import { bestScaffoldLicence, checklistItems, failedCount, inspectionProblem, licenceRank, liveStatus, nextDueFor } from '../scaffoldLogic';
import type {
  Action, ActionInput, PublicScaffoldView, TagPrint, FormTemplate, FormTemplateVersion, Investigation, Scaffold, ScaffoldDefect, ScaffoldInspection, ScaffoldInspectionInput, LicenceClass, Profile, ProjectMember, RecordApproval, RecordRow, Vehicle, WorkflowModule, WorkflowRule, WorkflowTrigger,
  AccessLevel, AppRole, ModuleKey, ModuleLevels, WorkerTicket, AppModule, AccessProfile, CustomEntity, CustomField,
  AssetService, WellbeingCheckin, WellbeingResource, DirectoryEntry, DevEnrolment, DevEnrolmentEvent,
} from '../types';

/**
 * Local demo backend. Persists to localStorage and imitates the database RLS
 * policies so each role sees what it would see in production. It is NOT a
 * security boundary — production access control lives in Postgres RLS.
 */
const DB_KEY = 'fieldops-demo-db-v17';
const SESSION_KEY = 'fieldops-demo-session';

// A tiny signature image for the seeded inspections.
const SIGNATURE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80"><path d="M10 60 C 40 10, 60 10, 80 50 S 120 80, 150 30 S 200 20, 230 50" stroke="black" stroke-width="3" fill="none"/></svg>');
const uuid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  `id-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
const nowIso = () => new Date().toISOString();
const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch { /* ignore */ }
  const seed = buildDemoSeed();
  save(seed);
  return seed;
}
function save(db: DemoDb) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* ignore */ }
}

/** Extra condition on any trigger; no field = holds. Mirrors workflow_condition_holds(). */
export function conditionHolds(cfg: WorkflowRule['trigger_config'], record: Record<string, unknown>) {
  if (!cfg?.field) return true;
  const actual = record[cfg.field];
  const op = cfg.operator ?? 'eq';
  if (op === 'empty') return actual === undefined || actual === null || actual === '';
  if (op === 'not_empty') return !(actual === undefined || actual === null || actual === '');
  if (actual === undefined || actual === null) return false;
  const a = String(actual).toLowerCase();
  const v = String(cfg.value ?? '').toLowerCase();
  const num = (x: string) => (/^-?[0-9.]+$/.test(x) ? Number(x) : NaN);
  switch (op) {
    case 'eq': return a === v;
    case 'neq': return a !== v;
    case 'in': return v.split(',').map((x) => x.trim()).includes(a);
    case 'contains': return a.includes(v);
    case 'gt': return num(a) > num(v);
    case 'gte': return num(a) >= num(v);
    case 'lt': return num(a) < num(v);
    case 'lte': return num(a) <= num(v);
    default: return false;
  }
}

/** Mirrors workflow_rule_matches(). */
export function ruleMatches(r: WorkflowRule, event: WorkflowTrigger, record: Record<string, unknown>, old?: Record<string, unknown>) {
  if (r.trigger_event !== event) return false;
  const cfg = r.trigger_config ?? {};
  if (event === 'status_changed') {
    if (cfg.to_status && String(record.status ?? '') !== cfg.to_status) return false;
    if (cfg.from_status && String(old?.status ?? '') !== cfg.from_status) return false;
    return conditionHolds(cfg, record);
  }
  if (event === 'field_condition') {
    if (!cfg.field || !conditionHolds(cfg, record)) return false;
    return !old || !conditionHolds(cfg, old);
  }
  return conditionHolds(cfg, record);
}

/** Built-in levels per role (mirrors role_default_level()). */
export function roleDefaultLevel(role: AppRole, module: ModuleKey): AccessLevel {
  return seedLevel(role, module);
}

export function createDemoApi(): Api {
  let db = load();
  let session: Session | null = null;
  const listeners = new Set<(s: Session | null) => void>();

  try {
    const s = localStorage.getItem(SESSION_KEY);
    if (s) session = JSON.parse(s);
  } catch { /* ignore */ }

  const changeListeners = new Set<() => void>();
  const commit = () => { save(db); changeListeners.forEach((f) => setTimeout(f, 0)); };
  // Other tabs on the same demo: pick up their changes (stands in for Supabase realtime).
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== DB_KEY || !e.newValue) return;
      try { db = JSON.parse(e.newValue) as DemoDb; changeListeners.forEach((f) => setTimeout(f, 0)); } catch { /* ignore */ }
    });
  }
  const eventCategories = () => Object.fromEntries(db.lookupValues.filter((v) => v.list_key === 'event_types' && v.metadata?.category)
    .map((v) => [v.label.toLowerCase(), String(v.metadata!.category)]));
  const perthDay = (d: Date) => perthToday(d);
  const emit = () => listeners.forEach((l) => l(session));

  const me = (): Profile | undefined => db.profiles.find((p) => p.id === session?.userId && p.is_active);
  const requireMe = () => {
    const p = me();
    if (!p) throw new Error('Not signed in or account inactive');
    return p;
  };
  // ---- access rules (mirror supabase/migrations/*_people_access.sql) ---------
  const today = () => perthToday();
  const orgOf = (p?: Profile) => db.organizations.find((o) => o.id === p?.organization_id);
  const isAdmin = () => me()?.role === 'admin';
  // Administrators, and internal people with full Safety access (the HSE Manager), see everything — mirrors is_leader().
  const isLeader = () => ['admin', 'hset'].includes(me()?.role ?? '')
    || (!!me()?.is_active && orgOf(me())?.type === 'internal' && levelFor(me(), 'safety_event') >= 4);
  const isInternal = () => orgOf(me())?.type === 'internal';
  const isProjectLead = () => ['project_manager', 'supervisor'].includes(me()?.role ?? '');
  const requireLeader = () => {
    if (!isLeader()) throw new Error('Permission denied: Admin or HSET only');
  };
  const requireAdmin = () => {
    if (!isAdmin()) throw new Error('Permission denied: Admin only');
  };
  // ---- access levels (mirror module_level() in *_customise.sql) ------------
  const levelFor = (p: Profile | undefined, m: ModuleKey): AccessLevel => {
    if (!p?.is_active) return 0;
    if (p.role === 'admin') return 4;
    if (db.modules.find((x) => x.key === m)?.enabled === false) return 0;
    const prof = db.accessProfiles.find((x) => x.id === p.access_profile_id && !x.archived_at);
    const base = db.accessProfiles.find((x) => x.base_role === p.role);
    const v = p.access_overrides?.[m] ?? prof?.levels[m] ?? base?.levels[m] ?? roleDefaultLevel(p.role, m);
    return Math.max(0, Math.min(4, v)) as AccessLevel;
  };
  const lv = (m: ModuleKey) => levelFor(me(), m);
  const full = (m: ModuleKey) => lv(m) >= 4;
  const manage = (m: ModuleKey) => lv(m) >= 3;
  const validLevels = (l: unknown) => !!l && typeof l === 'object' && !Array.isArray(l)
    && Object.entries(l as Record<string, unknown>).every(([k, v]) => db.modules.some((m) => m.key === k) && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 4);
  const openOn = (mb: ProjectMember, day = today()) => mb.start_date <= day && (!mb.end_date || mb.end_date >= day);
  const projectIdsFor = (p?: Profile) => {
    if (!p?.is_active) return [] as string[];
    return db.members.filter((mb) => mb.profile_id === p.id && openOn(mb)
      && (['project_manager', 'supervisor'].includes(p.role) || (p.role === 'worker' && mb.is_primary))).map((mb) => mb.project_id);
  };
  const myProjectIds = () => projectIdsFor(me());
  const canAccessProject = (pid: string) => isLeader() || myProjectIds().includes(pid);
  // ---- org chart (mirror team_ids() in *_ops_platform.sql) -----------------
  const teamOf = (uid: string | null | undefined): string[] => {
    if (!uid) return [];
    const out: string[] = [];
    let frontier = [uid];
    for (let depth = 0; depth < 25 && frontier.length; depth += 1) {
      frontier = db.profiles.filter((p) => p.manager_id && frontier.includes(p.manager_id) && !out.includes(p.id) && p.id !== uid).map((p) => p.id);
      out.push(...frontier);
    }
    return out;
  };
  const myTeam = () => teamOf(session?.userId);
  const survey = () => (db.wellbeingSurvey ??= buildSurveySeed());
  const inMyTeam = (pid: string | null | undefined) => !!pid && myTeam().includes(pid);
  const lineManagerOf = (pid: string | null | undefined) => {
    const p = db.profiles.find((x) => x.id === pid);
    return db.profiles.find((x) => x.id === p?.manager_id && x.is_active)?.id ?? null;
  };
  const canSeePerson = (pid: string) => {
    const m = me();
    if (!m) return pid === session?.userId;
    if (pid === m.id || isLeader() || inMyTeam(pid)) return true;
    if (!isProjectLead()) return false;
    const mine = myProjectIds();
    const them = db.profiles.find((x) => x.id === pid);
    return db.members.some((mb) => mb.profile_id === pid && mine.includes(mb.project_id) && (!mb.end_date || mb.end_date >= today()))
      && (isInternal() || them?.organization_id === m.organization_id);
  };
  const personSeesProjectRecord = (p: Profile, projectId: string | null, orgId: string | null) => {
    if (!p.is_active) return false;
    if (['admin', 'hset'].includes(p.role)) return true;
    if (!['project_manager', 'supervisor'].includes(p.role) || !projectId) return false;
    return db.members.some((mb) => mb.profile_id === p.id && mb.project_id === projectId && openOn(mb))
      && (orgOf(p)?.type === 'internal' || p.organization_id === orgId);
  };
  const checkRoleOrg = (role: string, orgId: string) => {
    const o = db.organizations.find((x) => x.id === orgId);
    if (!o) throw new Error('Company not found');
    if (['admin', 'hset'].includes(role) && o.type !== 'internal') throw new Error('Admin and HSET users must belong to your own company');
  };
  // ---- development rules (mirror dev_can_manage() / dev_can_see()) ---------
  const dev = () => (db.dev ??= buildDevSeed());
  const devCanManage = (pid: string) => !!me() && (lv('development') >= 4 || (lv('development') >= 3 && inMyTeam(pid)));
  const devCanSee = (pid: string) => (pid === session?.userId && lv('development') >= 1) || devCanManage(pid);
  const devRequire = (level: number) => {
    const m = requireMe();
    if (lv('development') < level) throw new Error("You don't have access to do that in Development");
    return m;
  };
  const devCheckDue = (due: string | null) => {
    if (due && due < today()) throw new Error("The due date can't be in the past");
  };
  const devLive = (pid: string, cid: string) => dev().enrolments.find((e) => e.profile_id === pid && e.course_id === cid && e.status !== 'withdrawn');
  const devGet = (id: string) => {
    const e = dev().enrolments.find((x) => x.id === id);
    if (!e || !devCanSee(e.profile_id)) throw new Error('Enrolment not found');
    return e;
  };
  const devEvent = (e: DevEnrolment, event: DevEnrolmentEvent['event'], from: string | null, to: string | null, comment?: string | null) =>
    dev().events.push({ id: uuid(), enrolment_id: e.id, event, from_value: from, to_value: to, comment: comment?.trim() || null, actor_id: session?.userId ?? null, created_at: nowIso() });
  const devInsert = (row: Partial<DevEnrolment> & Pick<DevEnrolment, 'profile_id' | 'course_id' | 'source'>) => {
    const e: DevEnrolment = { id: uuid(), assigned_by: null, pathway_tier_id: null, pathway_assignment_id: null, due_date: null, note_from_assigner: null,
      status: 'not_started', started_at: null, submitted_at: null, completed_at: null, certificate_url: null, certificate_file: null, evidence_note: null,
      verified_by: null, verified_at: null, withdrawn_at: null, created_at: nowIso(), updated_at: nowIso(), ...row };
    dev().enrolments.push(e);
    devEvent(e, 'created', null, e.status, e.note_from_assigner);
    return e;
  };
  /** Every change writes an event (mirrors dev_enrolment_after_write()). */
  const devUpdate = (e: DevEnrolment, patch: Partial<DevEnrolment>, comment?: string | null) => {
    const old = { ...e };
    Object.assign(e, patch, { updated_at: nowIso() });
    if (e.status !== old.status) {
      const kind = e.status === 'withdrawn' ? 'withdrawn' : e.status === 'submitted' ? 'cert_submitted'
        : old.status === 'submitted' && e.status === 'completed' ? 'verified' : old.status === 'submitted' && e.status === 'in_progress' ? 'rejected' : 'status_changed';
      devEvent(e, kind, old.status, e.status, comment);
    }
    if (e.due_date !== old.due_date) devEvent(e, 'due_date_changed', old.due_date, e.due_date, comment);
    audit('dev_enrolments', e.id, 'update', old, { ...e });
  };
  const devNotify = (uid: string | null, title: string, body: string, link: string) => {
    if (!uid || uid === session?.userId) return;
    db.notifications.unshift({ id: uuid(), user_id: uid, title, body, link, read_at: null, created_at: nowIso() });
  };
  const audit = (table: string, id: string, action: 'insert' | 'update', oldData: object | null, newData: object | null) => {
    let o = oldData as Record<string, unknown> | null;
    let n = newData as Record<string, unknown> | null;
    if (action === 'update' && o && n) {
      const keys = Object.keys(n).filter((k) => k !== 'updated_at' && JSON.stringify(n![k]) !== JSON.stringify(o![k]));
      if (!keys.length) return;
      o = Object.fromEntries(keys.map((k) => [k, o![k]]));
      n = Object.fromEntries(keys.map((k) => [k, n![k]]));
    }
    db.audit.unshift({ id: Date.now() + Math.random(), table_name: table, record_id: id, action, changed_by: session?.userId ?? null,
      changed_at: nowIso(), old_data: o, new_data: n });
  };

  // ---- records engine (mirrors the database triggers) ------------------------
  const pipelines = () => db.pipelines;
  const canSee = (r: RecordRow) => {
    const m = me();
    if (!m) return false;
    return full(r.module) || (r.submitted_by === m.id && lv(r.module) >= 1)
      || (manage(r.module) && inMyTeam(r.submitted_by))
      || db.approvals.some((a) => a.submission_id === r.id && a.approver_id === m.id && a.status !== 'waiting' && a.status !== 'cancelled')
      || (manage(r.module) && !!r.project_id && myProjectIds().includes(r.project_id)
          && (isInternal() || r.organization_id === m.organization_id));
  };
  const logEvent = (submission_id: string, kind: 'created' | 'status' | 'approval_requested' | 'approval' | 'comment',
    extra: { from_status?: string | null; to_status?: string | null; body?: string | null; actor?: string | null } = {}) => {
    db.events.push({ id: uuid(), submission_id, kind, from_status: extra.from_status ?? null, to_status: extra.to_status ?? null,
      body: extra.body ?? null, actor: extra.actor === undefined ? session?.userId ?? null : extra.actor, created_at: nowIso() });
  };
  // ---- workflow rules (mirror *_workflow_everywhere.sql) -------------------
  const fmtMsg = (text: string, rec: Record<string, unknown>) => text.replace(/\{([a-z_]+)\}/g, (_m, k: string) => {
    const v = rec[k];
    if (v === undefined || v === null) return '';
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : String(v);
  });
  const fireRule = (r: WorkflowRule, rec: Record<string, unknown>) => {
    const recId = rec.id as string | undefined;
    if (recId && r.approval_chain.length && db.records.some((x) => x.id === recId)
      && !db.approvals.some((a) => a.submission_id === recId && a.rule_id === r.id && ['waiting', 'pending'].includes(a.status))) {
      const first = Math.min(...r.approval_chain.map((st) => st.step));
      for (const st of r.approval_chain) {
        db.approvals.push({ id: uuid(), submission_id: recId, rule_id: r.id, step: st.step, approver_role: st.role, job_role_id: st.job_role_id ?? null,
          approver_id: st.approver === 'line_manager' ? lineManagerOf(rec.submitted_by as string) : null,
          status: st.step === first ? 'pending' : 'waiting', due_at: st.step === first && st.sla_hours ? new Date(Date.now() + st.sla_hours * 36e5).toISOString() : null,
          decided_by: null, decided_at: null, comment: null, created_at: nowIso() });
      }
      logEvent(recId, 'approval_requested', { body: r.name, actor: null });
    }
    for (const a of r.actions) {
      if (a.type !== 'in_app') continue; // email is sent by the server in production
      let msg = fmtMsg(a.message || r.name, rec);
      if (rec.reference && !msg.includes(String(rec.reference))) msg = `${rec.reference}: ${msg}`;
      const creator = (rec.submitted_by ?? rec._creator) as string | undefined;
      const targets = db.profiles.filter((p) => p.is_active && [...new Set(a.recipients)].some((rc) =>
        (rc.startsWith('role:') && p.role === rc.slice(5) && personSeesProjectRecord(p, (rec.project_id as string) ?? null, (rec.organization_id as string) ?? null)
          && levelFor(p, r.module) >= 1)
        || ((rc === 'submitter' || rc === 'creator') && p.id === creator)
        || (rc === 'assignee' && p.id === rec._assignee)
        || (rc === 'manager' && p.id === lineManagerOf((creator ?? rec._assignee) as string))
        || (rc === 'module_full' && p.role !== 'admin' && levelFor(p, r.module) >= 4)
        || (rc.startsWith('user:') && p.id === rc.slice(5))));
      for (const p of targets) {
        db.notifications.push({ id: uuid(), user_id: p.id, title: r.name, body: msg, link: (rec.link as string) ?? null, read_at: null, created_at: nowIso() });
      }
    }
  };
  const runRules = (module: WorkflowModule, event: WorkflowTrigger, rec: Record<string, unknown>, old?: Record<string, unknown>) => {
    for (const r of [...db.rules].filter((x) => x.module === module && x.trigger_event === event && x.is_enabled
      && !(x as WorkflowRule & { archived_at?: string }).archived_at).sort((a, b) => a.priority - b.priority)) {
      if (ruleMatches(r, event, rec, old)) fireRule(r, rec);
    }
  };
  const workflowRecord = (module: WorkflowModule, row: object): Record<string, unknown> => {
    const r = row as Record<string, unknown>;
    const proj = db.projects.find((p) => p.id === r.project_id);
    const rec: Record<string, unknown> = { ...((r.custom as object) ?? {}), ...r, project_name: proj ? `${proj.code ? `${proj.code} – ` : ''}${proj.name}` : null };
    delete rec.custom;
    switch (module) {
      case 'investigation': return { ...rec, link: `/investigations/${r.id}`, title: r.reference, _assignee: r.lead_id, _creator: r.created_by };
      case 'action': return { ...rec, link: `/actions/${r.id}`, _assignee: r.assignee_id, _creator: r.raised_by };
      case 'vehicle': return { ...rec, link: `/plant/${r.id}`, reference: r.fleet_number, title: [r.fleet_number, r.rego].filter(Boolean).join(' '), _assignee: r.operator_id, _creator: r.created_by };
      case 'scaffold': return { ...rec, link: `/scaffolds/${r.id}`, reference: r.scaffold_number, title: r.location, due_date: r.next_inspection_due, _creator: r.created_by };
      case 'training': return { ...rec, link: `/people/${r.profile_id}`, reference: r.ticket_type, title: r.ticket_type, due_date: r.expires_on,
        person_name: db.profiles.find((p) => p.id === r.profile_id)?.full_name, _assignee: r.profile_id, _creator: r.profile_id };
      default: return rec;
    }
  };
  /** Events from the non-form modules (mirrors workflow_emit()). */
  function emitRules(module: WorkflowModule, row: object, prev: object | null) {
    const rec = workflowRecord(module, row);
    if (!prev) {
      runRules(module, 'record_created', rec);
      runRules(module, 'field_condition', rec);
      return;
    }
    const old = workflowRecord(module, prev);
    if ('status' in row && (row as { status?: unknown }).status !== (prev as { status?: unknown }).status) runRules(module, 'status_changed', rec, old);
    runRules(module, 'field_condition', rec, old);
  }
  /** Due soon / overdue / expiring (mirrors run_scheduled_workflows()). */
  const runScheduled = () => {
    const t = today();
    let fired = 0;
    db.ruleRuns = db.ruleRuns ?? [];
    for (const r of db.rules.filter((x) => x.is_enabled && !(x as WorkflowRule & { archived_at?: string }).archived_at
      && ['record_overdue', 'due_soon', 'ticket_expiring'].includes(x.trigger_event))) {
      const cfg = r.trigger_config ?? {};
      const ev = r.trigger_event;
      const n = cfg.days ?? cfg.days_before ?? (ev === 'due_soon' ? 3 : ev === 'ticket_expiring' ? 30 : 0);
      const inWindow = (d: string | null | undefined) => !!d && (ev === 'record_overdue' ? d <= addDays(t, -n - 1) : d >= t && d <= addDays(t, n));
      let items: { rec: Record<string, unknown>; key: string }[] = [];
      if (r.module === 'action') items = db.actions.filter((a) => a.status === 'open' && inWindow(a.due_date)).map((a) => ({ rec: workflowRecord('action', a), key: `${ev}:${a.due_date}` }));
      else if (r.module === 'investigation') items = db.investigations.filter((i) => i.status !== 'closed' && inWindow(i.due_date)).map((i) => ({ rec: workflowRecord('investigation', i), key: `${ev}:${i.due_date}` }));
      else if (r.module === 'scaffold' && cfg.applies_to === 'defects') items = db.scaffoldDefects.filter((d) => d.status === 'open' && inWindow(d.due_date)).map((d) => {
        const sc = db.scaffolds.find((x) => x.id === d.scaffold_id);
        return { rec: { ...workflowRecord('scaffold', sc ?? {}), id: d.id, reference: d.reference, title: `${d.item_label ?? 'Defect'} – ${sc?.scaffold_number ?? ''}`, due_date: d.due_date, _assignee: d.owner_id, status: d.status }, key: `${ev}:${d.due_date}` };
      });
      else if (r.module === 'vehicle' && cfg.applies_to === 'compliance') items = db.vehicles.filter((v) => v.is_active && !v.archived_at)
        .flatMap((v) => (v.compliance ?? []).filter((c) => inWindow(c.due_date)).map((c) => ({
          rec: { ...workflowRecord('vehicle', v), title: `${c.label} – ${v.fleet_number}`, compliance: c.label, due_date: c.due_date, category: v.category },
          key: `${ev}:${c.kind}:${c.due_date}` })));
      else if (r.module === 'scaffold') items = db.scaffolds.filter((x) => x.status !== 'dismantled' && !x.archived_at && inWindow(x.next_inspection_due)).map((x) => ({ rec: workflowRecord('scaffold', x), key: `${ev}:${x.next_inspection_due}` }));
      else if (r.module === 'training') items = db.tickets.filter((x) => !x.archived_at && inWindow(x.expires_on) && db.profiles.some((p) => p.id === x.profile_id && p.is_active))
        .map((x: WorkerTicket) => ({ rec: workflowRecord('training', x), key: `${ev === 'due_soon' ? 'ticket_expiring' : ev}:${x.expires_on}` }));
      for (const it of items) {
        if (!conditionHolds(cfg, it.rec)) continue;
        const k = `${r.id}|${it.rec.id}|${it.key}`;
        if (db.ruleRuns.includes(k)) continue;
        db.ruleRuns.push(k);
        fireRule(r, it.rec);
        fired += 1;
      }
    }
    return fired;
  };
  const afterWrite = (row: RecordRow, prev: RecordRow | null) => {
    if (!prev) logEvent(row.id, 'created', { to_status: row.status, actor: row.submitted_by });
    else if (prev.status !== row.status) logEvent(row.id, 'status', { from_status: prev.status, to_status: row.status });
    if (row.status === 'draft') return;
    const rec = ruleRecord(row as unknown as RecordRow & Record<string, unknown>);
    const old = prev ? (prev as unknown as Record<string, unknown>) : undefined;
    if (!prev || prev.status === 'draft') {
      runRules(row.module, 'record_created', rec);
      runRules(row.module, 'field_condition', rec);
    }
    if (!prev || prev.status !== row.status) runRules(row.module, 'status_changed', rec, old);
  };
  const recordsApi = {
    async listRecords(module?: WorkflowModule, range?: { from?: string; to?: string }) {
      return delay(db.records.filter((r) => canSee(r) && !r.archived_at && (!module || r.module === module)
        && (!range?.from || (r.record_date ?? '') >= range.from) && (!range?.to || (r.record_date ?? '9999') <= range.to))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)));
    },
    async getRecord(id: string) {
      const record = db.records.find((r) => r.id === id);
      if (!record || !canSee(record)) return delay(null);
      const version = db.versions.find((v) => v.id === record.template_version_id)!;
      return delay({
        record, version,
        approvals: db.approvals.filter((a) => a.submission_id === id).sort((a, b) => a.step - b.step),
        events: db.events.filter((e) => e.submission_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
        links: (db.recordLinks ?? []).filter((l) => (l.from_id === id || l.to_id === id)
          && [l.from_id, l.to_id].every((x) => { const r = db.records.find((y) => y.id === x); return !!r && canSee(r); })),
      });
    },
    async getTemplateVersion(id: string) {
      return delay(db.versions.find((v) => v.id === id) ?? null);
    },
    async saveRecord(input: { id: string; template_version_id: string; project_id: string | null; vehicle_id?: string | null; linked_from_id?: string | null; answers: Record<string, unknown>; status: string; isNew: boolean }) {
      const m = requireMe();
      const version = db.versions.find((v) => v.id === input.template_version_id);
      if (!version) throw new Error('Template version not found');
      if (input.project_id && !canAccessProject(input.project_id)) throw new Error("You don't have access to that project");
      const prev = input.isNew ? null : db.records.find((r) => r.id === input.id) ?? null;
      if (!input.isNew) {
        if (!prev || !canSee(prev)) throw new Error('Record not found');
        if (!full(prev.module) && !(prev.submitted_by === m.id && ['draft', 'rejected', 'returned'].includes(prev.status) && lv(prev.module) >= 2)) {
          throw new Error('This record can no longer be edited');
        }
      }
      const vehicleId = input.vehicle_id ?? prev?.vehicle_id ?? null;
      if (vehicleId && vehicleId !== prev?.vehicle_id && !db.vehicles.some((v) => v.id === vehicleId && v.is_active && !v.archived_at)) {
        throw new Error('That vehicle is not in the active vehicle register');
      }
      const summary = computeSummary(version.schema, input.answers, eventCategories());
      const module = version.category as WorkflowModule;
      if (input.isNew && lv(module) < 2) throw new Error("You don't have access to add records here");
      if (!full(module) && !['draft', 'submitted'].includes(input.status)) throw new Error(`Only Admin or HSET can move a record to "${input.status}"`);
      let status: string = input.status;
      let submitted_at = prev?.submitted_at ?? null;
      if (input.status === 'submitted' && (!prev || prev.status !== 'submitted')) {
        status = resolveSubmitStatus(pipelines(), module, version.schema, Number(summary.critical_failures) || 0);
        submitted_at = submitted_at ?? nowIso();
      }
      let row: RecordRow;
      if (prev) {
        row = { ...prev, project_id: input.project_id, vehicle_id: vehicleId, answers: input.answers, summary, status, submitted_at, updated_at: nowIso(),
          last_status_change_at: prev.status !== status ? nowIso() : prev.last_status_change_at,
          record_date: recordDateFor(summary, submitted_at, prev.created_at, perthDay) };
        db.records = db.records.map((r) => (r.id === row.id ? row : r));
      } else {
        const prefix = SAFETY_REF_PREFIX[String(version.schema.settings?.kind ?? '')];
        let reference: string;
        if (prefix) {
          const key = `${prefix}-${perthDay(new Date()).replace(/-/g, '')}`;
          const dn = (db.dailyCounters?.[key] ?? 0) + 1;
          db.dailyCounters = { ...(db.dailyCounters ?? {}), [key]: dn };
          reference = `${key}-${String(dn).padStart(3, '0')}`;
        } else {
          const n = (db.counters[module] ?? 0) + 1;
          db.counters[module] = n;
          reference = `${MODULE_PREFIX[module]}-${String(n).padStart(5, '0')}`;
        }
        // A link to the record this was raised from: only one this person can see, and never itself.
        const from = input.linked_from_id ? db.records.find((r) => r.id === input.linked_from_id && r.id !== input.id && canSee(r)) : undefined;
        row = { id: input.id, template_version_id: version.id, module, reference,
          linked_from_id: from?.id ?? null, linked_from_reference: from?.reference ?? null,
          title: version.name, project_id: input.project_id, organization_id: m.organization_id, submitted_by: m.id, status,
          answers: input.answers, summary, submitted_at, created_at: nowIso(), updated_at: nowIso(), last_status_change_at: nowIso(),
          vehicle_id: vehicleId, record_date: recordDateFor(summary, submitted_at, nowIso(), perthDay) };
        db.records.push(row);
        if (from) db.recordLinks = [...(db.recordLinks ?? []), { from_id: from.id, to_id: row.id, from_reference: from.reference, to_reference: row.reference, created_at: nowIso() }];
      }
      afterWrite(row, prev);
      // A submitted pre-start with a failed critical item tags its vehicle out of service.
      if (row.module === 'plant_prestart' && row.vehicle_id && row.status !== 'draft' && Number(row.summary.critical_failures) > 0
        && (!prev || prev.status === 'draft' || prev.status !== row.status)) {
        const v = db.vehicles.find((x) => x.id === row.vehicle_id);
        if (v && v.status !== 'out_of_service') {
          Object.assign(v, { status: 'out_of_service', out_of_service_reason: `Critical item failed on pre-start ${row.reference}`,
            out_of_service_at: nowIso(), out_of_service_record_id: row.id });
        }
      }
      commit();
      return delay(row);
    },
    async setRecordStatus(id: string, status: string) {
      const prev = db.records.find((r) => r.id === id)!;
      if (!full(prev.module)) throw new Error('Permission denied: Admin or HSET only');
      const row = { ...prev, status, last_status_change_at: nowIso(), updated_at: nowIso() };
      db.records = db.records.map((r) => (r.id === id ? row : r));
      afterWrite(row, prev);
      commit();
      await delay(null);
    },
    async archiveRecord(id: string) {
      const m = requireMe();
      const r = db.records.find((x) => x.id === id);
      if (!r) return;
      if (!(isLeader() || (r.submitted_by === m.id && r.status === 'draft'))) throw new Error('Only drafts can be archived');
      db.records = db.records.filter((x) => x.id !== id);
      commit();
      await delay(null);
    },
    async decideApproval(approvalId: string, decision: 'approved' | 'rejected', comment?: string) {
      const m = requireMe();
      const a = db.approvals.find((x) => x.id === approvalId);
      if (!a || a.status !== 'pending') throw new Error('This approval step is no longer waiting for a decision');
      const rec = db.records.find((x) => x.id === a.submission_id);
      if (lv('approvals') < 2) throw new Error("You don't have access to approvals");
      if (!((!!rec && full(rec.module)) || (!!a.approver_id && a.approver_id === m.id)
        || (!a.approver_id && m.role === a.approver_role && !!rec && canSee(rec) && (!a.job_role_id || m.job_role_id === a.job_role_id)))) {
        throw new Error('You are not an approver for this step');
      }
      if (decision === 'rejected' && !comment?.trim()) throw new Error('Add a comment explaining what needs to change');
      Object.assign(a, { status: decision, decided_by: m.id, decided_at: nowIso(), comment: comment?.trim() || null });
      const prev = db.records.find((r) => r.id === a.submission_id)!;
      logEvent(prev.id, 'approval', { body: `${decision === 'approved' ? 'Approved' : 'Rejected'}${comment?.trim() ? `: ${comment.trim()}` : ''}` });
      let target: string | null = null;
      if (decision === 'approved') {
        const nxt = db.approvals.filter((x) => x.submission_id === prev.id && x.rule_id === a.rule_id && x.status === 'waiting').sort((x, y) => x.step - y.step)[0];
        if (nxt) nxt.status = 'pending';
        else if (!db.approvals.some((x) => x.submission_id === prev.id && ['waiting', 'pending'].includes(x.status))) {
          target = nextStatus(pipelines(), prev.module, prev.status);
        }
      } else {
        db.approvals.filter((x) => x.submission_id === prev.id && ['waiting', 'pending'].includes(x.status)).forEach((x) => { x.status = 'cancelled'; });
        const keys = pipelines().find((p) => p.module === prev.module)?.statuses.map((s) => s.key) ?? [];
        target = keys.includes('rejected') ? 'rejected' : keys.includes('returned') ? 'returned' : 'draft';
      }
      if (target) {
        const row = { ...prev, status: target, last_status_change_at: nowIso() };
        db.records = db.records.map((r) => (r.id === row.id ? row : r));
        afterWrite(row, prev);
      }
      commit();
      await delay(null);
    },
    async addComment(recordId: string, body: string) {
      const r = db.records.find((x) => x.id === recordId);
      if (!r || !canSee(r)) throw new Error('Record not found');
      logEvent(recordId, 'comment', { body });
      commit();
      await delay(null);
    },
    async listMyPendingApprovals() {
      const m = me();
      if (!m) return delay([]);
      return delay(db.approvals
        .map((a) => ({ ...a, record: db.records.find((r) => r.id === a.submission_id)! }))
        .filter((a) => a.status === 'pending' && a.record && lv('approvals') >= 2
          && (full(a.record.module) || a.approver_id === m.id || (!a.approver_id && a.approver_role === m.role && canSee(a.record))))
        .sort((x, y) => (x.due_at ?? '9').localeCompare(y.due_at ?? '9')) as (RecordApproval & { record: RecordRow })[]);
    },
    async fileUrl(ref: string) { return ref; },
    async listDirectory() {
      const m = me();
      if (!m) return delay([]);
      const myOpen = db.members.filter((mb) => mb.profile_id === m.id && (!mb.end_date || mb.end_date >= today())).map((mb) => mb.project_id);
      return delay(db.profiles.filter((p) => isLeader() || canSeePerson(p.id) || p.id === m.manager_id
        || (p.is_active && isInternal() && orgOf(p)?.type === 'internal')
        || (p.is_active && db.members.some((mb) => mb.profile_id === p.id && myOpen.includes(mb.project_id) && (!mb.end_date || mb.end_date >= today()))
            && (isInternal() || p.organization_id === m.organization_id)))
        .map(({ id, full_name, role, organization_id, job_role_id, is_active, manager_id }): DirectoryEntry => ({ id, full_name, role, organization_id, job_role_id, is_active, manager_id: manager_id ?? null }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name)));
    },
    async getSettings() { return delay(db.settings); },
    // ---- customisation -------------------------------------------------------
    async listModules() {
      return delay([...db.modules].sort((a, b) => a.sort_order - b.sort_order));
    },
    async saveModule(mod: Pick<AppModule, 'key'> & Partial<AppModule>) {
      requireAdmin();
      const ex = db.modules.find((x) => x.key === mod.key);
      if (!ex) throw new Error('Module not found');
      const next = { ...ex, ...mod, key: ex.key };
      if (!next.label?.trim() || next.label.trim().length > 40) throw new Error('Give the module a name (up to 40 characters)');
      next.label = next.label.trim();
      audit('app_modules', ex.key, 'update', { ...ex }, next);
      Object.assign(ex, next);
      commit();
      return delay(ex);
    },
    async myModuleLevels() {
      const m = me();
      return delay(Object.fromEntries(db.modules.map((x) => [x.key, levelFor(m, x.key)])) as ModuleLevels);
    },
    async listAccessProfiles() {
      if (!me()) return delay([]);
      return delay([...db.accessProfiles].sort((a, b) => Number(!a.base_role) - Number(!b.base_role) || a.name.localeCompare(b.name)));
    },
    async saveAccessProfile(ap: Partial<AccessProfile>) {
      requireAdmin();
      if (ap.levels && !validLevels(ap.levels)) throw new Error('Access levels must be 0 to 4 for known modules');
      const name = ap.name?.trim();
      if (ap.id) {
        const ex = db.accessProfiles.find((x) => x.id === ap.id);
        if (!ex) throw new Error('Profile not found');
        if (ex.base_role && ap.archived_at) throw new Error('The default profile for a role can\'t be archived');
        const next = { ...ex, ...ap, base_role: ex.base_role, name: name ?? ex.name };
        if (db.accessProfiles.some((x) => x.id !== ex.id && !x.archived_at && x.name.toLowerCase() === next.name.toLowerCase())) throw new Error('A profile with that name already exists');
        audit('access_profiles', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      if (!name) throw new Error('Give the profile a name');
      if (db.accessProfiles.some((x) => !x.archived_at && x.name.toLowerCase() === name.toLowerCase())) throw new Error('A profile with that name already exists');
      const row = { id: uuid(), name, description: ap.description ?? null, base_role: null, levels: ap.levels ?? {}, archived_at: null };
      db.accessProfiles.push(row);
      audit('access_profiles', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async listCustomFields(entity?: CustomEntity) {
      if (!me()) return delay([]);
      return delay(db.customFields.filter((f) => !entity || f.entity === entity).sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)));
    },
    async saveCustomField(f: Partial<CustomField>) {
      requireLeader();
      if (f.id) {
        const ex = db.customFields.find((x) => x.id === f.id);
        if (!ex) throw new Error('Field not found');
        const next = { ...ex, ...f, entity: ex.entity, key: ex.key };
        if (!next.label?.trim()) throw new Error('Give the field a name');
        audit('custom_fields', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      if (!f.entity || !f.key || !/^[a-z][a-z0-9_]{0,39}$/.test(f.key)) throw new Error('Field codes are lower-case letters, numbers and _');
      if (!f.label?.trim()) throw new Error('Give the field a name');
      if (db.customFields.some((x) => x.entity === f.entity && x.key === f.key)) throw new Error('That field code is already used');
      const row = { id: uuid(), entity: f.entity, key: f.key, label: f.label.trim(), field_type: f.field_type ?? 'text', options: f.options ?? [],
        lookup_list_key: f.lookup_list_key ?? null, required: !!f.required, help_text: f.help_text ?? null, self_editable: !!f.self_editable,
        sort_order: f.sort_order ?? 100, archived_at: null };
      db.customFields.push(row);
      audit('custom_fields', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async runScheduledWorkflows() {
      requireLeader();
      const n = runScheduled();
      commit();
      return delay(n);
    },
    async saveSettings(patch: Partial<DemoDb['settings']>) {
      requireAdmin();
      db.settings = { ...db.settings, ...patch };
      commit();
      return delay(db.settings);
    },
    async uploadLogo(file: File) {
      requireAdmin();
      return new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error('Could not read the file'));
        r.readAsDataURL(file);
      });
    },
  };

  // Seed a realistic week of records the first time so lists and the dashboard aren't empty.
  if (!db.records.length && !(db as Partial<DemoDb>).counters?.safety_event) {
    const ver = (name: string) => db.versions.find((v) => v.name === name)!;
    const asUser = (uid: string, fn: () => void) => { const s = session; session = { userId: uid, email: '' }; try { fn(); } finally { session = s; } };
    const mk = (uid: string, form: string, project: string | null, answers: Record<string, unknown>, opts: { daysAgo?: number; vehicle?: string } = {}) => {
      const id = uuid();
      asUser(uid, () => {
        void recordsApi.saveRecord({ id, template_version_id: ver(form).id, project_id: project, vehicle_id: opts.vehicle ?? null, answers, status: 'submitted', isNew: true });
      });
      const rec = db.records.find((x) => x.id === id)!;
      if (opts.daysAgo) {
        const at = new Date(Date.now() - opts.daysAgo * 864e5).toISOString();
        Object.assign(rec, { created_at: at, submitted_at: at, updated_at: at, last_status_change_at: at });
        if (!rec.summary.record_date) rec.record_date = perthToday(new Date(at));
        db.events.filter((e) => e.submission_id === id).forEach((e) => { e.created_at = at; });
      }
      return rec;
    };
    const day = (n: number) => addDays(perthToday(), -n);
    const at = (n: number, hhmm: string) => `${day(n)}T${hhmm}`;
    const pass = (ids: string[]) => Object.fromEntries(ids.map((k) => [k, 'pass']));
    const vps = ['q-v-tyres', 'q-v-lights', 'q-v-fluids', 'q-v-body', 'q-v-load', 'q-v-brakes', 'q-v-belts', 'q-v-horn', 'q-v-kit', 'q-v-hiab'];

    // Vehicle pre-starts: UTE-01 and TRK-04 done today; HIAB-03 failed today (tagged out); UTE-02 last done 3 days ago; UTE-05 never.
    mk('u-emp', 'Vehicle Pre-Start', 'p-1', { 'q-v-odo': '48210', ...pass(vps), 'q-v-fit': 'yes' }, { vehicle: 'v-1' });
    mk('u-emp2', 'Vehicle Pre-Start', 'p-2', { 'q-v-odo': '120455', ...pass(vps), 'q-v-fit': 'yes' }, { vehicle: 'v-4' });
    mk('u-sup', 'Vehicle Pre-Start', 'p-1', { 'q-v-odo': '90880', ...pass(vps), 'q-v-hiab': 'fail', 'q-v-load': 'fail', 'q-v-fit': 'yes' }, { vehicle: 'v-3' });
    mk('u-acme2', 'Vehicle Pre-Start', 'p-1', { 'q-v-odo': '33120', ...pass(vps), 'q-v-lights': 'fail', 'q-v-fit': 'yes' }, { vehicle: 'v-2', daysAgo: 3 });
    mk('u-emp', 'Vehicle Pre-Start', 'p-1', { 'q-v-odo': '48001', ...pass(vps), 'q-v-fit': 'yes' }, { vehicle: 'v-1', daysAgo: 1 });

    // Incidents: this week (every category) and earlier.
    const se = (who: string, proj: string, n: number, type: string, sev: string, desc: string) =>
      mk(who, 'Incident Report', proj, { 'q-when': at(n, '10:15'), 'q-type': type, 'q-sev': sev, 'q-desc': desc, 'q-made-safe': 'yes', 'q-actions': 'Area made safe and supervisor notified.' }, { daysAgo: n });
    const today = perthToday();
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const intoWeek = dow === 0 ? 6 : dow - 1; // days since Monday
    const w = (n: number) => Math.min(n, intoWeek);
    se('u-emp', 'p-1', w(0), 'Near Miss', 'High', 'Scaffold tube dropped from lift 4 into the exclusion zone below the wharf deck. Nobody in the drop zone.');
    const fai = se('u-acme2', 'p-1', w(1), 'First Aid Injury', 'Low', 'Pinched finger between coupler and tube while adjusting a transom.');
    se('u-emp2', 'p-2', w(2), 'Property / Plant Damage', 'Medium', 'Mobile scaffold castor wheel collapsed while being moved; no one on the platform.');
    se('u-sup', 'p-1', w(1), 'Vehicle / Plant Incident', 'Medium', 'HIAB boom contacted the wharf handrail while unloading tube.');
    se('u-emp2', 'p-2', w(3), 'Environmental Incident', 'Low', 'Small hydraulic oil leak from the HIAB onto the laydown pad; spill kit used.');
    const lti = se('u-acme2', 'p-1', 20, 'Lost Time Injury', 'High', 'Rolled ankle stepping off the bottom lift; off work two days.');
    const older = se('u-emp', 'p-1', 9, 'Near Miss', 'Medium', 'Unsecured ladder slipped at the base on the access tower.');

    // Investigations: one open, one overdue, one closed.
    const inv = (incident: RecordRow, lead: string, due: string, status: Investigation['status'], extra: Partial<Investigation> = {}) => {
      db.invCounter += 1;
      db.investigations.push({ id: uuid(), reference: `INV-${String(db.invCounter).padStart(5, '0')}`, incident_id: incident.id,
        project_id: incident.project_id, organization_id: incident.organization_id, lead_id: lead, status, due_date: due,
        findings: null, root_cause: null, corrective_actions: null, opened_at: incident.submitted_at ?? nowIso(),
        closed_at: status === 'closed' ? nowIso() : null, created_at: incident.submitted_at ?? nowIso(), ...extra });
      if (status !== 'closed') incident.status = 'under_investigation';
    };
    inv(fai, 'u-sup', addDays(fai.record_date!, 14), 'open');
    inv(lti, 'u-pm', addDays(lti.record_date!, 14), 'in_progress', { findings: 'Bottom lift step-off height was 600 mm with no intermediate step.' });
    inv(older, 'u-hset', addDays(older.record_date!, 14), 'closed', { findings: 'Ladder not tied off.', root_cause: 'Tie-off not on the handover checklist.',
      corrective_actions: 'Ladder ties checked at every handover inspection.', no_actions_reason: 'Checklist updated on the day by HSET.',
      submitted_for_review_by: 'u-hset', submitted_for_review_at: nowIso(), actions_confirmed: true, review_comment: 'Checklist change covers the root cause.',
      reviewed_by: 'u-admin', reviewed_at: nowIso() });

    // Field leadership this week and last.
    const fl = (who: string, proj: string, n: number, type: string, obs: string) =>
      mk(who, 'Field Leadership', proj, { 'q-fl-date': day(n), 'q-fl-type': type, 'q-fl-obs': obs }, { daysAgo: n });
    fl('u-sup', 'p-1', w(0), 'Toolbox talk', 'Dropped objects: tool tethering and toeboards before work at lift 4.');
    fl('u-sup', 'p-1', w(1), 'Site safety walk', 'Exclusion zone barriers at berth 3 in good order.');
    fl('u-pm', 'p-2', w(2), 'Critical risk control verification', 'Checked tie spacing on tank 2 scaffold against the design.');
    fl('u-acme1', 'p-1', w(0), 'Safety interaction / conversation', 'Discussed harness checks with the Acme crew.');
    fl('u-acme1', 'p-1', w(1), 'Scaffold inspection observation', 'Observed the handover inspection on bays 12–16.');
    fl('u-hset', 'p-1', w(2), 'Audit', 'Monthly HSET audit of the wharf scaffolds.');
    fl('u-hset', 'p-2', w(1), 'Site safety walk', 'Karratha shutdown laydown walk.');
    fl('u-sup', 'p-1', 8, 'Pre-start meeting', 'Last week pre-start.');

    mk('u-acme1', 'Daily Work Log', 'p-1', { 'q-shift': 'Day', 'q-weather': 'Hot (over 35°C)',
      'q-crew': [{ name: 'Alice Nguyen', role: 'Supervisor', hours: '10' }, { name: 'Ravi Patel', role: 'Scaffolder', hours: '10' }],
      'q-plant': [{ plant: 'HIAB-03 truck', plant_hours: '3' }], 'q-work': 'Erected hung scaffold bays 12–16 under berth 3. Handover inspection booked.', 'q-incidents': 'no' });
    db.notifications = db.notifications.filter((n) => !n.body?.match(/^(SE|DFR|PS|FL)-/) || ['u-admin', 'u-hset'].includes(n.user_id));
    commit();
  }

  // ---- scaffolds (mirror supabase/migrations/*_scaffolds.sql) ---------------
  const minLicence = () => db.settings.scaffold_min_licence ?? 'Basic';
  const canInspect = (pid: string) => {
    const p = db.profiles.find((x) => x.id === pid && x.is_active);
    return !!p?.is_scaffold_inspector && licenceRank(bestScaffoldLicence(db.tickets, pid)) >= licenceRank(minLicence());
  };
  const canSeeScaffold = (sc: Scaffold) => full('scaffold') || (lv('scaffold') >= 1 && myProjectIds().includes(sc.project_id));
  const canManageScaffold = (projectId: string) => full('scaffold') || (manage('scaffold') && myProjectIds().includes(projectId));
  const token = () => (uuid() + uuid()).replace(/-/g, '');
  const createScaffold = (row: Partial<Scaffold>): Scaffold => {
    const n = (db.scaffoldCounters[row.project_id!] ?? 0) + 1;
    db.scaffoldCounters[row.project_id!] = n;
    const code = (db.projects.find((p) => p.id === row.project_id)?.code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'GEN';
    const sc: Scaffold = {
      id: row.id ?? uuid(), scaffold_number: `SCF-${code}-${String(n).padStart(4, '0')}`, project_id: row.project_id!, location: row.location ?? '',
      latitude: row.latitude ?? null, longitude: row.longitude ?? null, scaffold_type: row.scaffold_type ?? 'independent',
      scaffold_type_other: row.scaffold_type_other ?? null, duty_class: row.duty_class ?? 'light', max_load_kg: row.max_load_kg ?? null,
      height_m: row.height_m ?? null, lifts: row.lifts ?? null, bays: row.bays ?? null, erected_by_id: row.erected_by_id ?? null,
      erected_by_name: row.erected_by_name ?? null, erected_on: row.erected_on ?? null, photos: row.photos ?? [],
      status: 'unsafe', restriction: null, status_reason: 'Awaiting handover inspection', last_inspection_id: null, last_inspected_at: null,
      next_inspection_due: null, dismantled_on: null, qr_token: token(), notes: row.notes ?? null, archived_at: null, created_at: nowIso(),
      custom: row.custom ?? {},
    };
    db.scaffolds.push(sc);
    emitRules('scaffold', sc, null);
    audit('scaffolds', sc.id, 'insert', null, sc);
    return sc;
  };
  const insertInspection = (input: ScaffoldInspectionInput, inspectorId: string): ScaffoldInspection => {
    const sc = db.scaffolds.find((x) => x.id === input.scaffold_id && !x.archived_at);
    if (!sc) throw new Error('Scaffold not found');
    const cl = db.scaffoldChecklists.find((c) => c.id === input.checklist_id);
    if (!cl) throw new Error('Checklist not found');
    const problem = inspectionProblem(cl, input);
    if (problem) throw new Error(problem);
    if (Date.parse(input.signed_at) > Date.now() + 600000) throw new Error('The signed time is in the future');
    db.siCounter += 1;
    const days = db.projects.find((p) => p.id === sc.project_id)?.scaffold_inspection_days ?? 30;
    const ins: ScaffoldInspection = {
      ...input, reference: `SI-${String(db.siCounter).padStart(5, '0')}`, project_id: sc.project_id,
      restriction: input.outcome === 'restricted' ? input.restriction : null, inspector_id: inspectorId,
      inspector_name: db.profiles.find((p) => p.id === inspectorId)?.full_name ?? null,
      inspector_licence_class: bestScaffoldLicence(db.tickets, inspectorId), failed_count: failedCount(cl, input.items),
      next_due: nextDueFor(input.outcome, input.signed_at, days), created_at: nowIso(),
    };
    db.scaffoldInspections.push(ins);
    audit('scaffold_inspections', ins.id, 'insert', null, ins);
    if (!sc.last_inspected_at || ins.signed_at >= sc.last_inspected_at) {
      const before = { ...sc };
      Object.assign(sc, { status: ins.outcome, restriction: ins.restriction, status_reason: ins.outcome === 'unsafe' ? `Failed inspection ${ins.reference}` : null,
        last_inspection_id: ins.id, last_inspected_at: ins.signed_at, next_inspection_due: ins.next_due, dismantled_on: null });
      audit('scaffolds', sc.id, 'update', before, sc);
      emitRules('scaffold', sc, before);
    }
    for (const it of checklistItems(cl.sections)) {
      const a = ins.items[it.id];
      if (a?.result !== 'fail') continue;
      db.sdCounter += 1;
      const d: ScaffoldDefect = {
        id: uuid(), reference: `SD-${String(db.sdCounter).padStart(5, '0')}`, scaffold_id: sc.id, inspection_id: ins.id, project_id: sc.project_id,
        item_id: it.id, item_label: it.label, section_title: it.section.title, description: a.comment?.trim() || null, photos: a.photos ?? [],
        owner_id: a.defect_owner_id || inspectorId, due_date: a.defect_due || addDays(perthToday(new Date(ins.signed_at)), db.settings.defect_due_days ?? 7), status: 'open',
        close_photos: [], close_comment: null, closed_by: null, closed_at: null, created_at: nowIso(),
      };
      db.scaffoldDefects.push(d);
      audit('scaffold_defects', d.id, 'insert', null, d);
    }
    return ins;
  };

  if (!db.scaffolds?.length && !db.siCounter) {
    Object.assign(db, { scaffolds: db.scaffolds ?? [], scaffoldInspections: db.scaffoldInspections ?? [], scaffoldDefects: db.scaffoldDefects ?? [], scaffoldCounters: db.scaffoldCounters ?? {} });
    const cl = db.scaffoldChecklists[0]!;
    const allPass = () => Object.fromEntries(checklistItems(cl.sections).map((i) => [i.id, { result: 'pass' as const }]));
    const ago = (days: number, hhmm = '07:30') => new Date(Date.parse(`${addDays(perthToday(), -days)}T${hhmm}:00+08:00`)).toISOString();
    const insp = (sc: Scaffold, days: number, type: ScaffoldInspection['inspection_type'], outcome: ScaffoldInspection['outcome'],
      extra: Record<string, ScaffoldInspection['items'][string]> = {}, restriction: string | null = null, who = 'u-emp') =>
      insertInspection({ id: uuid(), scaffold_id: sc.id, inspection_type: type, checklist_id: cl.id, items: { ...allPass(), ...extra }, photos: [],
        outcome, restriction, notes: null, signature: SIGNATURE, signed_at: ago(days), latitude: -20.3106, longitude: 118.5753, gps_accuracy_m: 8 }, who);
    const base = { erected_by_name: 'BCS crew', photos: [] as string[] };
    const s1 = createScaffold({ ...base, project_id: 'p-1', location: 'Berth 3 – hung scaffold under conveyor, bays 12–16', scaffold_type: 'hung', duty_class: 'medium', max_load_kg: 450, height_m: 6, lifts: 3, bays: 5, erected_on: addDays(perthToday(), -12), erected_by_id: 'u-emp' });
    insp(s1, 12, 'handover', 'safe'); insp(s1, 5, 'periodic', 'safe');
    const s2 = createScaffold({ ...base, project_id: 'p-1', location: 'Ship loader SL-2 access tower', scaffold_type: 'independent', duty_class: 'heavy', max_load_kg: 675, height_m: 18, lifts: 9, bays: 2, erected_on: addDays(perthToday(), -20) });
    insp(s2, 20, 'handover', 'safe');
    insp(s2, 2, 'alteration', 'restricted', { 'edg-toe': { result: 'fail', comment: 'Toeboards missing on lift 6, bay 2', defect_owner_id: 'u-sup' } }, 'Light duty only, max 2 persons, lifts 1–5 only');
    const s3 = createScaffold({ ...base, project_id: 'p-1', location: 'Conveyor CV-07 transfer tower', scaffold_type: 'independent', duty_class: 'medium', max_load_kg: 450, height_m: 9, lifts: 4, bays: 3, erected_on: addDays(perthToday(), -40) });
    insp(s3, 38, 'handover', 'safe');
    const s4 = createScaffold({ ...base, project_id: 'p-1', location: 'Wharf deck – mobile tower near bollard 14', scaffold_type: 'mobile', duty_class: 'light', max_load_kg: 225, height_m: 4, lifts: 2, bays: 1, erected_on: addDays(perthToday(), -15) });
    insp(s4, 15, 'handover', 'safe');
    insp(s4, 9, 'incident_weather', 'unsafe', {
      'tie-secure': { result: 'fail', comment: 'Outrigger bent after strong winds', defect_owner_id: 'u-pm', defect_due: addDays(perthToday(), -2) },
      'fnd-ground': { result: 'fail', comment: 'Castor locks not holding' } });
    const s5 = createScaffold({ ...base, project_id: 'p-2', location: 'Tank 2 internal birdcage', scaffold_type: 'birdcage', duty_class: 'medium', max_load_kg: 450, height_m: 12, lifts: 6, bays: 16, erected_on: addDays(perthToday(), -11) });
    insp(s5, 11, 'handover', 'safe'); insp(s5, 4, 'periodic', 'safe');
    createScaffold({ ...base, project_id: 'p-2', location: 'Pipe rack PR-4, grid lines 7–9', scaffold_type: 'cantilever', duty_class: 'light', max_load_kg: 225, height_m: 7, lifts: 3, bays: 4, erected_on: perthToday() });
    const s7 = createScaffold({ ...base, project_id: 'p-1', location: 'Old stacker access stair', scaffold_type: 'independent', duty_class: 'light', max_load_kg: 225, height_m: 5, lifts: 2, bays: 2, erected_on: addDays(perthToday(), -60) });
    insp(s7, 50, 'handover', 'safe'); insp(s7, 6, 'pre_dismantle', 'safe');
    Object.assign(s7, { status: 'dismantled', dismantled_on: addDays(perthToday(), -5), restriction: null });
    commit();
  }

  // ---- actions (mirror supabase/migrations/*_actions.sql) --------------------
  const canSeeAction = (a: Action) => {
    const m = me();
    if (!m) return false;
    if (full('action') || a.assignee_id === m.id || a.raised_by === m.id) return true;
    if (manage('action') && (inMyTeam(a.assignee_id) || (!a.submission_id && !a.investigation_id && !!a.project_id && myProjectIds().includes(a.project_id)))) return true;
    if (lv('action') < 1) return false;
    const rec = a.submission_id ? db.records.find((x) => x.id === a.submission_id) : undefined;
    if (rec && canSee(rec)) return true;
    const inv = a.investigation_id ? db.investigations.find((x) => x.id === a.investigation_id) : undefined;
    const inc = inv && db.records.find((x) => x.id === inv.incident_id);
    return !!inv && (inv.lead_id === m.id || (!!inc && canSee(inc)));
  };
  const managesAction = (a: Action) => full('action') || a.raised_by === session?.userId
    || (manage('action') && inMyTeam(a.assignee_id))
    || (manage('action') && !!a.project_id && myProjectIds().includes(a.project_id));
  const notifyAction = (userId: string | null, title: string, body: string, link: string) => {
    if (!userId || userId === session?.userId) return;
    db.notifications.unshift({ id: uuid(), user_id: userId, title, body, link, read_at: null, created_at: nowIso() });
  };
  const fmt = (d: string) => d.split('-').reverse().join('/');
  /** anyone on the record's project, Admin/HSET, or people you can already see */
  const canAssign = (pid: string, projectId: string | null) => {
    const p = db.profiles.find((x) => x.id === pid && x.is_active);
    if (!p) return false;
    return full('action') || pid === session?.userId || inMyTeam(pid) || pid === lineManagerOf(session?.userId)
      || canSeePerson(pid) || p.role === 'admin' || levelFor(p, 'action') >= 4
      || (!!projectId && db.members.some((mb) => mb.profile_id === pid && mb.project_id === projectId && openOn(mb)));
  };
  const createAction = (input: ActionInput, raisedBy: string): Action => {
    const rec = input.submission_id ? db.records.find((x) => x.id === input.submission_id) : undefined;
    const inv = !rec && input.investigation_id ? db.investigations.find((x) => x.id === input.investigation_id) : undefined;
    if (input.submission_id && !rec) throw new Error('Record not found');
    if (input.investigation_id && !rec && !inv) throw new Error('Investigation not found');
    if (inv?.status === 'closed') throw new Error('This investigation is closed');
    const veh = !rec && !inv && input.vehicle_id ? db.vehicles.find((x) => x.id === input.vehicle_id) : undefined;
    const sc = !rec && !inv && !veh && input.scaffold_id ? db.scaffolds.find((x) => x.id === input.scaffold_id) : undefined;
    if (input.vehicle_id && !rec && !inv && !veh) throw new Error('Plant item not found');
    if (input.scaffold_id && !rec && !inv && !veh && !sc) throw new Error('Scaffold not found');
    const raiser = db.profiles.find((p) => p.id === raisedBy);
    if (!input.title?.trim()) throw new Error('Give the action a title');
    if (!input.due_date) throw new Error('Set a due date');
    if (!db.profiles.some((p) => p.id === input.assignee_id && p.is_active)) throw new Error('Assign the action to an active person');
    db.actCounter = (db.actCounter ?? 0) + 1;
    const a: Action = {
      id: input.id ?? uuid(), reference: `ACT-${String(db.actCounter).padStart(5, '0')}`, submission_id: rec?.id ?? null, investigation_id: inv?.id ?? null,
      vehicle_id: veh?.id ?? null, scaffold_id: sc?.id ?? null,
      source_module: rec ? rec.module : inv ? 'investigation' : veh ? 'vehicle' : sc ? 'scaffold' : 'general',
      source_reference: rec?.reference ?? inv?.reference ?? veh?.fleet_number ?? sc?.scaffold_number ?? null,
      project_id: rec?.project_id ?? inv?.project_id ?? veh?.project_id ?? sc?.project_id ?? input.project_id ?? null,
      organization_id: rec?.organization_id ?? inv?.organization_id ?? raiser?.organization_id ?? null,
      title: input.title.trim(), description: input.description ?? null, priority: input.priority ?? 'medium', assignee_id: input.assignee_id,
      due_date: input.due_date, status: 'open', close_comment: null, close_evidence: [], closed_by: null, closed_at: null, status_note: null,
      raised_by: raisedBy, created_at: nowIso(), updated_at: nowIso(), custom: input.custom ?? {},
    };
    db.actions.push(a);
    emitRules('action', a, null);
    audit('actions', a.id, 'insert', null, a);
    notifyAction(a.assignee_id, `Action assigned to you: ${a.title}`, `${a.reference}${a.source_reference ? ` (from ${a.source_reference})` : ''} is due ${fmt(a.due_date)}.`, `/actions/${a.id}`);
    return a;
  };

  if (!db.actions?.length && !db.actCounter) {
    db.actions = db.actions ?? [];
    const se = (desc: string) => db.records.find((x) => x.module === 'safety_event' && String(x.answers?.['q-desc'] ?? '').startsWith(desc));
    const fl = db.records.find((x) => x.module === 'field_leadership' && x.submitted_by === 'u-sup');
    const lti = db.investigations.find((i) => i.status === 'in_progress');
    const drop = se('Scaffold tube dropped');
    const pinch = se('Pinched finger');
    const as = (uid: string, fn: () => void) => { const s0 = session; session = { userId: uid, email: '' }; try { fn(); } finally { session = s0; } };
    as('u-pm', () => {
      if (drop) {
        createAction({ submission_id: drop.id, title: 'Tether tools and fit kick plates on lift 4', description: 'Check every bay on berth 3 has toeboards and kick plates before work resumes.', priority: 'high', assignee_id: 'u-emp', due_date: addDays(perthToday(), 2) }, 'u-pm');
        createAction({ submission_id: drop.id, title: 'Re-brief exclusion zone set-up at toolbox', description: null, priority: 'medium', assignee_id: 'u-sup', due_date: addDays(perthToday(), -1) }, 'u-pm');
      }
      if (lti) createAction({ investigation_id: lti.id, title: 'Add an intermediate step to bottom lifts on all access towers', description: 'From the investigation findings: step-off height was 600 mm.', priority: 'high', assignee_id: 'u-pm', due_date: addDays(perthToday(), -3) }, 'u-hset');
    });
    if (pinch) {
      const done = createAction({ submission_id: pinch.id, title: 'Issue cut-resistant gloves to the Acme crew', description: null, priority: 'low', assignee_id: 'u-acme1', due_date: addDays(perthToday(), -2) }, 'u-pm');
      Object.assign(done, { status: 'closed', close_comment: 'Gloves issued to all six crew at Tuesday pre-start; register signed.', close_evidence: [SIGNATURE], closed_by: 'u-acme1', closed_at: nowIso() });
    }
    if (fl) createAction({ submission_id: fl.id, title: 'Replace damaged toeboards at lift 4 bay 2', description: 'Noted during the toolbox talk walk-through.', priority: 'medium', assignee_id: 'u-emp', due_date: addDays(perthToday(), 5) }, 'u-sup');
    commit();
  }

  const accounts: DemoAccount[] = [
    { id: 'u-admin', label: 'Sam Carter', role: 'admin', description: 'Administrator · Director, sees everything' },
    { id: 'u-pm', label: 'Daniel Kerr', role: 'project_manager', description: 'Manager · Project Manager, Port Hedland and Karratha' },
    { id: 'u-hset', label: 'Priya Shah', role: 'project_manager', description: 'Manager · HSE Manager, full Safety access' },
    { id: 'u-sup', label: 'Mia Thompson', role: 'project_manager', description: 'Manager · Supervisor, Port Hedland crew' },
    { id: 'u-emp', label: 'Jordan Reid', role: 'worker', description: 'User · Scaffolder, Port Hedland' },
    { id: 'u-acme1', label: 'Alice Nguyen', role: 'project_manager', description: 'Manager · Acme Scaffolding (subcontractor)' },
    { id: 'u-pending', label: 'Casey Morgan', role: 'worker', description: 'Signed up, waiting for an Administrator to activate' },
  ];

  const api: Api = {
    mode: 'demo',

    async getSession() { return session; },
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    async signInWithPassword(email) {
      const p = db.profiles.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!p) throw new Error('Demo mode: use one of the demo accounts below, or any seeded email (any password).');
      return api.demoSignIn!(p.id);
    },
    async signInWithMagicLink() {
      throw new Error('Magic links need Supabase — demo mode uses the account picker.');
    },
    async sendPasswordReset() {
      throw new Error('Password reset needs Supabase — not available in demo mode.');
    },
    async signUp() {
      throw new Error('Creating accounts needs Supabase — in demo mode, pick one of the demo accounts.');
    },
    async updatePassword() {
      throw new Error('Passwords need Supabase — not available in demo mode.');
    },
    async signOut() {
      session = null;
      try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
      emit();
    },
    demoAccounts: () => accounts,
    async demoSignIn(userId) {
      const p = db.profiles.find((x) => x.id === userId);
      if (!p) throw new Error('Unknown demo user');
      session = { userId: p.id, email: p.email };
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* ignore */ }
      emit();
    },
    demoReset() {
      db = buildDemoSeed();
      commit();
    },

    // ---- profiles / orgs -------------------------------------------------
    async getMyProfile() {
      return delay(db.profiles.find((p) => p.id === session?.userId) ?? null);
    },
    async listProfiles() {
      const m = me();
      if (!m) return delay(db.profiles.filter((p) => p.id === session?.userId));
      return delay(db.profiles.filter((p) => canSeePerson(p.id)).sort((a, b) => a.full_name.localeCompare(b.full_name)));
    },
    async updateProfile(id, patch) {
      const m = requireMe();
      const p = db.profiles.find((x) => x.id === id);
      if (!p) throw new Error('Profile not found');
      if (!isAdmin()) {
        const mgr = id !== m.id && lv('people') >= 3 && inMyTeam(id);
        if (id !== m.id && !mgr) throw new Error('Permission denied');
        const locked: (keyof Profile)[] = ['role', 'organization_id', 'is_scaffold_inspector', 'is_active', 'email', 'access_profile_id'];
        for (const k of locked) if (k in patch && patch[k] !== p[k]) throw new Error('Only admins can change role, company, inspector status, access or account status');
        const mgrOnly: (keyof Profile)[] = ['job_role_id', 'employee_number', 'start_date', 'manager_id'];
        if (!mgr) for (const k of mgrOnly) if (k in patch && (patch[k] ?? null) !== (p[k] ?? null)) throw new Error("Only admins or the person's manager can change position, employee ID, start date or reporting manager");
        if (mgr && 'manager_id' in patch && patch.manager_id && patch.manager_id !== p.manager_id && patch.manager_id !== m.id && !inMyTeam(patch.manager_id)) throw new Error('Pick a manager from your own team');
        if ('access_overrides' in patch && JSON.stringify(patch.access_overrides ?? {}) !== JSON.stringify(p.access_overrides ?? {})) throw new Error('Only admins can change access');
        if (patch.custom && !mgr) {
          const before = p.custom ?? {};
          const keys = new Set([...Object.keys(patch.custom), ...Object.keys(before)]);
          for (const k of keys) {
            if (JSON.stringify(patch.custom[k]) === JSON.stringify(before[k])) continue;
            if (!db.customFields.some((f) => f.entity === 'person' && f.key === k && f.self_editable && !f.archived_at)) throw new Error('Only admins can change those details');
          }
        }
      }
      if (patch.access_overrides && !validLevels(patch.access_overrides)) throw new Error('Access levels must be 0 to 4 for known modules');
      if (patch.manager_id && patch.manager_id !== p.manager_id) {
        if (patch.manager_id === p.id || teamOf(p.id).includes(patch.manager_id)) throw new Error('That manager reports to this person. Pick someone higher in the reporting line.');
        if (!db.profiles.some((x) => x.id === patch.manager_id && x.is_active)) throw new Error('Pick an active person as the manager');
      }
      const next = { ...p, ...patch };
      checkRoleOrg(next.role, next.organization_id);
      if (p.role === 'admin' && p.is_active && (next.role !== 'admin' || !next.is_active)
        && !db.profiles.some((x) => x.id !== p.id && x.role === 'admin' && x.is_active)) {
        throw new Error('Cannot remove the last active admin');
      }
      audit('profiles', p.id, 'update', { ...p }, next);
      Object.assign(p, next);
      commit();
      return delay(p);
    },
    async listOrganizations() {
      const m = me();
      if (!m) return delay([]);
      return delay(db.organizations.filter((o) => isLeader() || isInternal() || o.id === m.organization_id));
    },
    async saveOrganization(o) {
      requireAdmin();
      if (o.id) {
        const ex = db.organizations.find((x) => x.id === o.id)!;
        if (o.type && o.type !== ex.type && db.profiles.some((p) => p.organization_id === ex.id)) {
          throw new Error('Cannot change company type while it has users');
        }
        Object.assign(ex, o);
        commit();
        return delay(ex);
      }
      if (o.type === 'internal' && db.organizations.some((x) => x.type === 'internal')) {
        throw new Error('There is already an internal company');
      }
      const row = {
        id: uuid(), name: o.name ?? 'New company', type: o.type ?? 'contractor', abn: o.abn ?? null,
        contact_name: o.contact_name ?? null, contact_email: o.contact_email ?? null, contact_phone: o.contact_phone ?? null,
        is_active: o.is_active ?? true, notes: o.notes ?? null, created_at: nowIso(),
      };
      db.organizations.push(row);
      commit();
      return delay(row);
    },

    // ---- people (admin) ----------------------------------------------------
    async listInvitations() {
      if (!isAdmin()) return delay([]);
      return delay([...db.invitations].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    },
    async createPerson(input, _sendInvite) {
      const m = requireMe();
      if (!isAdmin()) {
        if (lv('people') < 3) throw new Error('Only Administrators and Managers can add people');
        if (input.role !== 'worker') throw new Error('Managers can add Users only. Ask an Administrator to add a Manager or Administrator.');
        if (input.is_scaffold_inspector) throw new Error('Ask an Administrator to mark someone as a scaffold inspector.');
        input = { ...input, manager_id: input.manager_id || m.id };
        if (input.manager_id !== m.id && !inMyTeam(input.manager_id)) throw new Error('Pick yourself or someone in your team as the manager.');
      }
      const email = input.email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Valid email required');
      if (!input.full_name?.trim()) throw new Error('Full name required');
      if (db.profiles.some((p) => p.email.toLowerCase() === email)) throw new Error('A person with this email already exists');
      checkRoleOrg(input.role, input.organization_id);
      const id = uuid();
      const row: Profile = {
        id, email, full_name: input.full_name.trim(), role: input.role, organization_id: input.organization_id,
        job_role_id: input.job_role_id ?? null, phone: input.phone ?? null, employee_number: input.employee_number ?? null,
        start_date: input.start_date ?? null, is_scaffold_inspector: !!input.is_scaffold_inspector, manager_id: input.manager_id ?? null,
        emergency_contact_name: null, emergency_contact_phone: null, is_active: true, last_seen_at: null, created_at: nowIso(),
      };
      db.profiles.push(row);
      audit('profiles', id, 'insert', null, row);
      if (input.primary_project_id) {
        const mb: ProjectMember = { id: uuid(), profile_id: id, project_id: input.primary_project_id, is_primary: true,
          start_date: input.start_date ?? today(), end_date: null, created_at: nowIso() };
        db.members.push(mb);
        audit('project_members', mb.id, 'insert', null, mb);
      }
      commit();
      return delay({ profile_id: id, invited: false });
    },
    async importPeople(rows, sendInvites) {
      requireMe();
      const results = [];
      for (const [i, row] of rows.entries()) {
        try {
          const r = await api.createPerson(row, sendInvites);
          results.push({ row: i + 1, email: row.email, ok: true, profile_id: r.profile_id, invited: false });
        } catch (e) {
          results.push({ row: i + 1, email: row.email, ok: false, error: e instanceof Error ? e.message : String(e) });
        }
      }
      return results;
    },
    async sendInvite() {
      requireAdmin();
      await delay(null); // demo: no email is sent
    },
    async setPersonActive(profileId, active) {
      requireAdmin();
      if (profileId === session?.userId && !active) throw new Error("You can't deactivate yourself");
      await api.updateProfile(profileId, { is_active: active });
    },
    async touchLastSeen() {
      const p = db.profiles.find((x) => x.id === session?.userId);
      if (p) { p.last_seen_at = nowIso(); commit(); }
    },
    async listProjectMembers(filter) {
      if (!me()) return delay([]);
      return delay(db.members.filter((mb) => (mb.profile_id === session?.userId || canSeePerson(mb.profile_id))
        && (!filter?.profileId || mb.profile_id === filter.profileId)
        && (!filter?.projectId || mb.project_id === filter.projectId))
        .sort((a, b) => b.start_date.localeCompare(a.start_date)));
    },
    async saveProjectMember(m) {
      requireMe();
      const pid = m.project_id ?? db.members.find((x) => x.id === m.id)?.project_id;
      if (!(isAdmin() || full('projects') || (manage('projects') && !!pid && myProjectIds().includes(pid)))) throw new Error('Only Administrators and the project\'s Managers can change the team');
      if (m.id) {
        const ex = db.members.find((x) => x.id === m.id);
        if (!ex) throw new Error('Assignment not found');
        const next = { ...ex, ...m, project_id: ex.project_id, profile_id: ex.profile_id };
        if (next.end_date && next.end_date < next.start_date) throw new Error('End date is before the start date');
        audit('project_members', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        if (ex.is_primary && !ex.end_date) db.members.forEach((x) => { if (x.profile_id === ex.profile_id && x.id !== ex.id && !x.end_date) x.is_primary = false; });
        commit();
        return delay(ex);
      }
      if (!m.project_id || !m.profile_id) throw new Error('Project and person are required');
      if (db.members.some((x) => x.profile_id === m.profile_id && x.project_id === m.project_id && !x.end_date)) {
        throw new Error('This person is already assigned to that project');
      }
      const row: ProjectMember = { id: uuid(), project_id: m.project_id, profile_id: m.profile_id, is_primary: !!m.is_primary,
        start_date: m.start_date ?? today(), end_date: m.end_date ?? null, created_at: nowIso() };
      if (row.is_primary) db.members.forEach((x) => { if (x.profile_id === row.profile_id && !x.end_date) x.is_primary = false; });
      db.members.push(row);
      audit('project_members', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async listAudit(table, recordId) {
      const m = me();
      if (!m) return delay([]);
      const visible = isLeader() || (table === 'profiles' && recordId === m.id)
        || (table === 'vehicles' && (await this.listVehicles()).some((v) => v.id === recordId))
        || (table === 'investigations' && (await this.listInvestigations()).some((i) => i.id === recordId))
        || (table === 'scaffolds' && db.scaffolds.some((x) => x.id === recordId && canSeeScaffold(x)))
        || (table === 'actions' && (db.actions ?? []).some((x) => x.id === recordId && canSeeAction(x)))
        || (table === 'scaffold_defects' && db.scaffoldDefects.some((d) => d.id === recordId && db.scaffolds.some((x) => x.id === d.scaffold_id && canSeeScaffold(x))));
      if (!visible) return delay([]);
      return delay(db.audit.filter((a) => a.table_name === table && a.record_id === recordId));
    },
    async uploadPersonFile(profileId, file) {
      const m = requireMe();
      if (!(isLeader() || profileId === m.id)) throw new Error('Permission denied');
      return new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error('Could not read the file'));
        r.readAsDataURL(file);
      });
    },

    // ---- job roles -------------------------------------------------------
    async listJobRoles() {
      if (!me()) return delay([]);
      return delay([...db.jobRoles].sort((a, b) => a.name.localeCompare(b.name)));
    },
    async saveJobRole(r) {
      requireAdmin();
      if (r.id) {
        const ex = db.jobRoles.find((x) => x.id === r.id)!;
        Object.assign(ex, r);
        commit();
        return delay(ex);
      }
      if (db.jobRoles.some((x) => x.name.toLowerCase() === (r.name ?? '').toLowerCase())) throw new Error('Job role already exists');
      const row = { id: uuid(), name: r.name ?? '', classification: r.classification ?? null, description: r.description ?? null,
        applies_to: r.applies_to ?? ['internal', 'contractor'], is_active: r.is_active ?? true };
      db.jobRoles.push(row);
      commit();
      return delay(row);
    },
    async listJobRoleRates() {
      return delay(isAdmin() ? db.rates : []);
    },
    async saveJobRoleRate(rate) {
      requireAdmin();
      const ex = db.rates.find((x) => x.job_role_id === rate.job_role_id);
      if (ex) Object.assign(ex, rate); else db.rates.push(rate);
      commit();
      await delay(null);
    },

    // ---- projects --------------------------------------------------------
    async listProjects() {
      if (!me()) return delay([]);
      return delay(db.projects.filter((p) => canAccessProject(p.id)).sort((a, b) => a.name.localeCompare(b.name)));
    },
    async saveProject(p) {
      requireMe();
      if (p.id) {
        const ex = db.projects.find((x) => x.id === p.id)!;
        if (!(full('projects') || (manage('projects') && myProjectIds().includes(ex.id)))) throw new Error('You can only change your own projects');
        Object.assign(ex, p);
        commit();
        return delay(ex);
      }
      if (!full('projects')) throw new Error('Only Administrators and Managers can set up projects');
      if (p.code && db.projects.some((x) => x.code === p.code)) throw new Error('Project code already in use');
      const row = {
        id: uuid(), code: p.code ?? null, name: p.name ?? 'New project', client_name: p.client_name ?? null,
        site_location: p.site_location ?? null, status: p.status ?? 'active', is_active: p.is_active ?? true,
        start_date: p.start_date ?? null, end_date: p.end_date ?? null, description: p.description ?? null,
        created_at: nowIso(), organization_ids: p.organization_ids ?? [],
      };
      db.projects.push(row);
      if (!isLeader() && !db.members.some((x) => x.project_id === row.id && x.profile_id === session?.userId)) {
        db.members.push({ id: uuid(), project_id: row.id, profile_id: session!.userId, is_primary: false, start_date: today(), end_date: null, created_at: nowIso() });
      }
      commit();
      return delay(row);
    },

    // ---- lookups ---------------------------------------------------------
    async listLookupLists() {
      if (!me()) return delay([]);
      return delay(db.lookupLists.filter((l) => isInternal() || l.visible_to_contractors));
    },
    async saveLookupList(l) {
      requireLeader();
      const ex = db.lookupLists.find((x) => x.key === l.key);
      if (ex) Object.assign(ex, l);
      else {
        if (!l.key || !/^[a-z][a-z0-9_]*$/.test(l.key)) throw new Error('Key must be lower_snake_case');
        db.lookupLists.push({ key: l.key, name: l.name ?? l.key, description: l.description ?? null,
          visible_to_contractors: l.visible_to_contractors ?? true, is_system: false });
      }
      commit();
      return delay(db.lookupLists.find((x) => x.key === l.key)!);
    },
    async listLookupValues(listKey) {
      if (!me()) return delay([]);
      const visible = new Set(db.lookupLists.filter((l) => isInternal() || l.visible_to_contractors).map((l) => l.key));
      return delay(db.lookupValues
        .filter((v) => visible.has(v.list_key) && (!listKey || v.list_key === listKey))
        .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)));
    },
    async saveLookupValue(v) {
      requireLeader();
      if (v.id) {
        const ex = db.lookupValues.find((x) => x.id === v.id)!;
        Object.assign(ex, v);
        commit();
        return delay(ex);
      }
      if (db.lookupValues.some((x) => x.list_key === v.list_key && x.label.toLowerCase() === (v.label ?? '').toLowerCase())) {
        throw new Error('That value already exists in this list');
      }
      const row = { id: uuid(), list_key: v.list_key!, label: v.label ?? '', code: v.code ?? null,
        sort_order: v.sort_order ?? db.lookupValues.filter((x) => x.list_key === v.list_key).length + 1, is_active: v.is_active ?? true };
      db.lookupValues.push(row);
      commit();
      return delay(row);
    },
    // ---- templates -------------------------------------------------------
    async listTemplates() {
      const m = me();
      if (!m) return delay([]);
      return delay(db.templates
        .filter((t) => isLeader() || (t.status === 'published' && (isInternal() || t.available_to_contractors)))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
    },
    async getTemplate(id) {
      const list = await api.listTemplates();
      return list.find((t) => t.id === id) ?? null;
    },
    async createTemplate(input) {
      requireLeader();
      const t: FormTemplate = {
        id: uuid(), name: input.name, description: input.description ?? null, category: input.category, status: 'draft',
        draft_schema: { settings: { requireProject: true, requireSignOff: true }, sections: [] },
        has_unpublished_changes: true, current_version: 0, current_version_id: null, available_to_contractors: true,
        created_at: nowIso(), updated_at: nowIso(),
      };
      db.templates.push(t);
      commit();
      return delay(t);
    },
    async saveTemplateDraft(id, patch) {
      requireLeader();
      const t = db.templates.find((x) => x.id === id);
      if (!t) throw new Error('Template not found');
      const dirty = (patch.draft_schema && JSON.stringify(patch.draft_schema) !== JSON.stringify(t.draft_schema))
        || (patch.name !== undefined && patch.name !== t.name);
      Object.assign(t, patch, { updated_at: nowIso() });
      if (dirty) t.has_unpublished_changes = true;
      commit();
      return delay(t);
    },
    async publishTemplate(id, changeNote) {
      requireLeader();
      const t = db.templates.find((x) => x.id === id);
      if (!t) throw new Error('Template not found');
      if (!t.draft_schema.sections.length) throw new Error('Add at least one section before publishing');
      const v: FormTemplateVersion = {
        id: uuid(), template_id: t.id, version: t.current_version + 1, name: t.name, category: t.category,
        schema: structuredClone(t.draft_schema), change_note: changeNote ?? null, published_by: session!.userId, published_at: nowIso(),
      };
      db.versions.push(v);
      Object.assign(t, { current_version: v.version, current_version_id: v.id, status: 'published', has_unpublished_changes: false, updated_at: nowIso() });
      commit();
      return delay(v);
    },
    async listTemplateVersions(templateId) {
      if (!me()) return delay([]);
      return delay(db.versions.filter((v) => v.template_id === templateId).sort((a, b) => b.version - a.version));
    },
    async duplicateTemplate(id) {
      requireLeader();
      const t = db.templates.find((x) => x.id === id)!;
      const copy: FormTemplate = {
        ...structuredClone(t), id: uuid(), name: `${t.name} (copy)`, status: 'draft', current_version: 0,
        current_version_id: null, has_unpublished_changes: true, created_at: nowIso(), updated_at: nowIso(),
      };
      db.templates.push(copy);
      commit();
      return delay(copy);
    },

    // ---- workflow --------------------------------------------------------
    async listPipelines() {
      return delay(me() ? db.pipelines : []);
    },
    async savePipeline(p) {
      requireLeader();
      const ex = db.pipelines.find((x) => x.module === p.module);
      if (ex?.locked && JSON.stringify(ex.statuses.map((x) => x.key).sort()) !== JSON.stringify(p.statuses.map((x) => x.key).sort())) {
        throw new Error('These statuses are built in: you can rename and recolour them, but not add or remove them');
      }
      if (ex) ex.statuses = p.statuses; else db.pipelines.push(p);
      commit();
      await delay(null);
    },
    async listRules() {
      return delay(isLeader() ? [...db.rules].filter((x) => !(x as WorkflowRule & { archived_at?: string }).archived_at).sort((a, b) => a.module.localeCompare(b.module) || a.priority - b.priority) : []);
    },
    async saveRule(r) {
      requireLeader();
      if (r.id) {
        const ex = db.rules.find((x) => x.id === r.id)!;
        Object.assign(ex, r, { updated_at: nowIso() });
        commit();
        return delay(ex);
      }
      const row: WorkflowRule = {
        id: uuid(), name: r.name ?? 'New rule', description: r.description ?? null, module: r.module ?? 'safety_event',
        trigger_event: r.trigger_event ?? 'record_created', trigger_config: r.trigger_config ?? {},
        approval_chain: r.approval_chain ?? [], actions: r.actions ?? [], is_enabled: r.is_enabled ?? true,
        priority: r.priority ?? 100, updated_at: nowIso(),
      };
      db.rules.push(row);
      commit();
      return delay(row);
    },
    async archiveRule(id) {
      requireLeader();
      const ex = db.rules.find((x) => x.id === id);
      if (ex) Object.assign(ex, { is_enabled: false, archived_at: nowIso() });
      commit();
      await delay(null);
    },
    async testRules(module: WorkflowModule, event, record, old) {
      requireLeader();
      return delay(db.rules
        .filter((r) => r.module === module && r.is_enabled && ruleMatches(r, event, record, old))
        .sort((a, b) => a.priority - b.priority));
    },

    // ---- tickets ---------------------------------------------------------
    async listTickets() {
      if (!me()) return delay([]);
      return delay(db.tickets.filter((t) => !t.archived_at && (full('training')
        || (t.profile_id === session?.userId && lv('training') >= 1) || (manage('training') && canSeePerson(t.profile_id)))));
    },
    async saveTicket(t) {
      const m = requireMe();
      const worker = db.profiles.find((p) => p.id === t.profile_id);
      if (!worker) throw new Error('Person not found');
      if (!((worker.id === m.id && lv('training') >= 2) || full('training'))) throw new Error('Only the person themselves, Admin or HSET can change licences');
      if (t.id) {
        const ex = db.tickets.find((x) => x.id === t.id)!;
        const next = { ...ex, ...t, organization_id: worker.organization_id };
        if (!full('training')) { next.verified_at = ex.verified_at; }
        audit('worker_tickets', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      const row = {
        id: uuid(), profile_id: worker.id, organization_id: worker.organization_id, ticket_type: t.ticket_type ?? '',
        licence_class: t.licence_class ?? null, ticket_number: t.ticket_number ?? null, issuer: t.issuer ?? null,
        issued_on: t.issued_on ?? null, expires_on: t.expires_on ?? null, file_path: t.file_path ?? null,
        verified_at: full('training') ? nowIso() : null, archived_at: null, created_at: nowIso(),
      };
      db.tickets.push(row);
      emitRules('training', row, null);
      audit('worker_tickets', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async archiveTicket(id) {
      const m = requireMe();
      const t = db.tickets.find((x) => x.id === id);
      if (!t) return;
      if (!((t.profile_id === m.id && lv('training') >= 2) || full('training'))) throw new Error('Permission denied');
      t.archived_at = nowIso();
      audit('worker_tickets', t.id, 'update', { archived_at: null }, { archived_at: t.archived_at });
      commit();
      await delay(null);
    },

    ...recordsApi,

    // ---- vehicles / investigations / targets -------------------------------
    async listVehicles() {
      if (!me()) return delay([]);
      return delay(db.vehicles.filter((v) => !v.archived_at && (full('vehicle') || v.operator_id === session?.userId
        || (lv('vehicle') >= 1 && !!v.project_id && canAccessProject(v.project_id) && (isInternal() || (!!v.operator_id && canSeePerson(v.operator_id)))))).sort((a, b) => a.fleet_number.localeCompare(b.fleet_number)));
    },
    async saveVehicle(v) {
      requireMe();
      const canEdit = (x: Partial<Vehicle>) => full('vehicle') || (manage('vehicle') && !!x.project_id && myProjectIds().includes(x.project_id)
        && (isInternal() || (!!x.operator_id && canSeePerson(x.operator_id))));
      if (v.id) {
        const ex = db.vehicles.find((x) => x.id === v.id);
        if (!ex || !canEdit(ex)) throw new Error('You can only change vehicles on your projects');
        if (v.project_id !== undefined && v.project_id !== ex.project_id && !full('vehicle')) throw new Error('Only people with full plant access can move an item to another project');
        const next = { ...ex, ...v };
        audit('vehicles', ex.id, 'update', { ...ex }, next);
        const before = { ...ex };
        Object.assign(ex, next);
        emitRules('vehicle', ex, before);
        commit();
        return delay(ex);
      }
      if (!full('vehicle')) throw new Error('Only Administrators and Managers can add plant and equipment');
      if (!v.fleet_number?.trim()) throw new Error('Asset number is required');
      if (db.vehicles.some((x) => !x.archived_at && x.fleet_number.toLowerCase() === v.fleet_number!.trim().toLowerCase())) throw new Error('That fleet number is already in the register');
      const row: Vehicle = { id: uuid(), category: v.category ?? 'mobile_plant', make_model: v.make_model ?? null, serial_number: v.serial_number ?? null,
        compliance: v.compliance ?? [], fleet_number: v.fleet_number.trim(), rego: v.rego ?? null, vehicle_type: v.vehicle_type ?? null,
        project_id: v.project_id ?? null, operator_id: v.operator_id ?? null, is_active: v.is_active ?? true,
        daily_prestart_required: v.daily_prestart_required ?? true, status: v.status ?? 'in_service', out_of_service_reason: v.out_of_service_reason ?? null,
        out_of_service_at: null, out_of_service_record_id: null, notes: v.notes ?? null, archived_at: null, created_at: nowIso(), custom: v.custom ?? {} };
      db.vehicles.push(row);
      emitRules('vehicle', row, null);
      audit('vehicles', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async listInvestigations() {
      if (!me()) return delay([]);
      return delay(db.investigations.filter((i) => {
        const inc = db.records.find((r) => r.id === i.incident_id);
        return full('investigation') || i.lead_id === session?.userId || (lv('investigation') >= 1 && !!inc && canSee(inc));
      }).sort((a, b) => b.opened_at.localeCompare(a.opened_at)));
    },
    async saveInvestigation(i) {
      const m = requireMe();
      if (i.id) {
        const ex = db.investigations.find((x) => x.id === i.id);
        const inc = ex && db.records.find((r) => r.id === ex.incident_id);
        if (!ex || !(full('investigation') || ex.lead_id === m.id || (manage('investigation') && !!inc && canSee(inc)))) throw new Error('Permission denied');
        const next: Investigation = { ...ex, ...i, incident_id: ex.incident_id, reference: ex.reference, project_id: ex.project_id };
        const reviewer = full('investigation') || (manage('investigation') && !!inc && canSee(inc));
        const link = `/investigations/${ex.id}`;
        if (next.status !== ex.status) {
          if (next.status === 'review') {
            if (!['open', 'in_progress'].includes(ex.status)) throw new Error('Only an open investigation can be submitted for review');
            if (!next.findings?.trim() || !next.root_cause?.trim()) throw new Error('Record the findings and root cause before submitting for review');
            const live = (db.actions ?? []).filter((a) => a.investigation_id === ex.id && a.status !== 'cancelled').length;
            if (!live && !next.no_actions_reason?.trim()) throw new Error('Raise the actions that address the gaps found (or say why no actions are needed)');
            Object.assign(next, { submitted_for_review_at: nowIso(), submitted_for_review_by: m.id, actions_confirmed: false, reviewed_by: null, reviewed_at: null });
          } else if (next.status === 'closed') {
            if (ex.status !== 'review') throw new Error('Submit the investigation for review before closing it');
            if (!reviewer) throw new Error('Only Admin, HSET or a project lead can review and close an investigation');
            if (ex.lead_id === m.id) throw new Error('The review must be done by someone other than the investigation lead');
            if (!next.actions_confirmed) throw new Error('Confirm the actions address the gaps and root causes found');
            if (!next.review_comment?.trim()) throw new Error('Add a review comment');
            Object.assign(next, { reviewed_by: m.id, reviewed_at: nowIso() });
          } else if (ex.status === 'review') {
            if (!reviewer) throw new Error('Only Admin, HSET or a project lead can send an investigation back');
            if (!next.review_comment?.trim() || next.review_comment === ex.review_comment) throw new Error('Say what needs more work');
            next.actions_confirmed = false;
          } else if (ex.status === 'closed') {
            if (!full('investigation')) throw new Error('Only Admin or HSET can reopen a closed investigation');
            Object.assign(next, { actions_confirmed: false, reviewed_by: null, reviewed_at: null });
          }
        }
        next.closed_at = next.status === 'closed' ? (ex.status === 'closed' ? ex.closed_at : nowIso()) : null;
        audit('investigations', ex.id, 'update', { ...ex }, next);
        const before = { ...ex };
        Object.assign(ex, next);
        emitRules('investigation', ex, before);
        if (ex.status !== before.status) {
          if (ex.status === 'review') {
            db.profiles.filter((p) => p.is_active && p.id !== ex.lead_id && (['admin', 'hset'].includes(p.role)
              || (p.role === 'project_manager' && db.members.some((mb) => mb.profile_id === p.id && mb.project_id === ex.project_id && !mb.end_date))))
              .forEach((p) => notifyAction(p.id, `Investigation ready for review: ${ex.reference}`, `${ex.reference} has findings and actions ready for review.`, link));
          } else if (before.status === 'review' && ex.status !== 'closed') notifyAction(ex.lead_id, `Investigation sent back: ${ex.reference}`, ex.review_comment ?? '', link);
          else if (ex.status === 'closed') notifyAction(ex.lead_id, `Investigation closed: ${ex.reference}`, ex.review_comment ?? '', link);
        }
        commit();
        return delay(ex);
      }
      const inc = db.records.find((r) => r.id === i.incident_id);
      if (!inc || inc.module !== 'safety_event') throw new Error('Investigations must be linked to a safety event');
      if (!(full('investigation') || (manage('investigation') && canSee(inc)))) throw new Error('Only Admin, HSET or a project lead can open an investigation');
      if (db.investigations.some((x) => x.incident_id === inc.id)) throw new Error('This incident already has an investigation');
      db.invCounter += 1;
      const row: Investigation = { id: uuid(), reference: `INV-${String(db.invCounter).padStart(5, '0')}`, incident_id: inc.id,
        project_id: inc.project_id, organization_id: inc.organization_id, lead_id: i.lead_id ?? null, status: i.status ?? 'open',
        due_date: i.due_date ?? addDays(inc.record_date ?? perthToday(), db.settings.investigation_due_days ?? 14), findings: null, root_cause: null, corrective_actions: null,
        opened_at: nowIso(), closed_at: null, created_at: nowIso(), custom: i.custom ?? {} };
      db.investigations.push(row);
      emitRules('investigation', row, null);
      if (['submitted', 'draft'].includes(inc.status)) {
        const prevInc = { ...inc };
        inc.status = 'under_investigation';
        logEvent(inc.id, 'status', { from_status: prevInc.status, to_status: inc.status });
      }
      logEvent(inc.id, 'comment', { body: `Investigation ${row.reference} opened` });
      audit('investigations', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async listTargets() {
      if (!me()) return delay([]);
      return delay(db.targets.filter((t) => canSeePerson(t.profile_id)));
    },
    async saveTarget(t) {
      requireAdmin();
      const ex = db.targets.find((x) => x.profile_id === t.profile_id);
      audit('leadership_targets', t.profile_id, ex ? 'update' : 'insert', ex ? { ...ex } : null, t);
      if (ex) Object.assign(ex, t); else db.targets.push({ ...t });
      commit();
      await delay(null);
    },
    // ---- QR page and tags -----------------------------------------------------
    async getPublicScaffold(token) {
      if (db.settings.qr_requires_login && !me()) return delay({ status: 'login_required' as const });
      const sc = db.scaffolds.find((x) => x.qr_token === token && !x.archived_at);
      if (!sc || token.length < 32) return delay({ status: 'not_found' as const });
      const p = db.projects.find((x) => x.id === sc.project_id);
      const live = liveStatus(sc);
      const last = db.scaffoldInspections.find((i) => i.id === sc.last_inspection_id);
      const cl = last && db.scaffoldChecklists.find((c) => c.id === last.checklist_id);
      const view: PublicScaffoldView = {
        as_of: nowIso(),
        company: { name: db.settings.company_name, logo_url: db.settings.logo_url },
        scaffold: {
          scaffold_number: sc.scaffold_number ?? '', project_name: p?.name ?? '', project_code: p?.code ?? null, location: sc.location,
          scaffold_type: sc.scaffold_type, scaffold_type_other: sc.scaffold_type_other, duty_class: sc.duty_class, max_load_kg: sc.max_load_kg,
          height_m: sc.height_m, lifts: sc.lifts, bays: sc.bays, erected_on: sc.erected_on, status: sc.status,
          live_status: live === 'safe' || live === 'restricted' || live === 'unsafe' || live === 'overdue' || live === 'awaiting' || live === 'dismantled' ? live : 'unsafe',
          restriction: sc.restriction, status_reason: sc.status_reason, next_inspection_due: sc.next_inspection_due, last_inspected_at: sc.last_inspected_at,
          dismantled_on: sc.dismantled_on, photos: sc.photos.filter((x) => !x.startsWith('storage:')),
          open_defects: db.scaffoldDefects.filter((d) => d.scaffold_id === sc.id && d.status === 'open').length,
        },
        latest: last && cl ? {
          reference: last.reference ?? '', inspection_type: last.inspection_type, inspector_name: last.inspector_name, inspector_licence_class: last.inspector_licence_class,
          signed_at: last.signed_at, next_due: last.next_due, outcome: last.outcome, restriction: last.restriction, notes: last.notes, failed_count: last.failed_count,
          photos: last.photos, checklist_version: cl.version, sections: cl.sections,
          items: Object.fromEntries(Object.entries(last.items).map(([k, v]) => [k, { result: v.result, comment: v.comment, photos: v.photos }])),
        } : null,
        history: db.scaffoldInspections.filter((i) => i.scaffold_id === sc.id).sort((a, b) => b.signed_at.localeCompare(a.signed_at)).slice(0, 30)
          .map((i) => ({ reference: i.reference ?? '', inspection_type: i.inspection_type, signed_at: i.signed_at, outcome: i.outcome, inspector_name: i.inspector_name, failed_count: i.failed_count })),
      };
      return delay({ status: 'ok' as const, view });
    },
    async listTagPrints(scaffoldId) {
      const sc = db.scaffolds.find((x) => x.id === scaffoldId);
      if (!sc || !canSeeScaffold(sc)) return delay([]);
      return delay((db.tagPrints ?? []).filter((t) => t.scaffold_id === scaffoldId).sort((a, b) => b.printed_at.localeCompare(a.printed_at)));
    },
    async recordTagPrint(p) {
      const m = requireMe();
      const sc = db.scaffolds.find((x) => x.id === p.scaffold_id);
      if (!sc || !canSeeScaffold(sc)) throw new Error('Scaffold not found');
      if (p.inspection_id && !db.scaffoldInspections.some((i) => i.id === p.inspection_id && i.scaffold_id === sc.id)) throw new Error('That inspection is for a different scaffold');
      const row: TagPrint = { id: uuid(), ...p, printed_by: m.id, printed_at: nowIso() };
      db.tagPrints = [...(db.tagPrints ?? []), row];
      audit('scaffold_tag_prints', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },

    // ---- actions -------------------------------------------------------------
    async listActions(filter) {
      if (!me()) return delay([]);
      return delay((db.actions ?? []).filter((a) => canSeeAction(a)
        && (!filter?.submissionId || a.submission_id === filter.submissionId)
        && (!filter?.investigationId || a.investigation_id === filter.investigationId)).sort((a, b) => a.due_date.localeCompare(b.due_date)));
    },
    async getAction(id) {
      const a = (db.actions ?? []).find((x) => x.id === id);
      return delay(a && canSeeAction(a) ? a : null);
    },
    async listAssignable(projectId) {
      if (!me()) return delay([]);
      return delay(db.profiles.filter((p) => p.is_active && canAssign(p.id, projectId))
        .map((p) => ({ id: p.id, full_name: p.full_name, role: p.role, organization_id: p.organization_id }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name)));
    },
    async raiseAction(input) {
      const m = requireMe();
      const already = input.id ? (db.actions ?? []).find((x) => x.id === input.id) : undefined;
      if (already) return delay(already);
      const rec = input.submission_id ? db.records.find((x) => x.id === input.submission_id) : undefined;
      const inv = input.investigation_id ? db.investigations.find((x) => x.id === input.investigation_id) : undefined;
      if (lv('action') < 2) throw new Error("You don't have access to raise actions");
      const standalone = !input.submission_id && !input.investigation_id;
      const veh = standalone && input.vehicle_id ? (await api.listVehicles()).find((v) => v.id === input.vehicle_id) : undefined;
      const sc = standalone && input.scaffold_id ? db.scaffolds.find((x) => x.id === input.scaffold_id && canSeeScaffold(x)) : undefined;
      const allowed = full('action') || (!!rec && canSee(rec)) || (!!inv && (inv.lead_id === m.id || (() => { const inc = db.records.find((x) => x.id === inv.incident_id); return !!inc && canSee(inc); })()))
        || (standalone && (!!veh || !!sc || !input.project_id || canAccessProject(input.project_id)));
      if (!allowed) throw new Error('You can only raise actions on records you can see');
      const proj = rec?.project_id ?? inv?.project_id ?? veh?.project_id ?? sc?.project_id ?? input.project_id ?? null;
      if (!canAssign(input.assignee_id, proj)) throw new Error('You can only assign actions to people on this project, Admin or HSET');
      const a = createAction(input, m.id);
      commit();
      return delay(a);
    },
    async updateAction(id, patch) {
      requireMe();
      const a = (db.actions ?? []).find((x) => x.id === id);
      if (!a || !canSeeAction(a)) throw new Error('Action not found');
      const next: Action = { ...a };
      const editing = (['title', 'description', 'priority', 'assignee_id', 'due_date'] as const).some((k) => patch[k] !== undefined && patch[k] !== a[k]);
      if ((editing || patch.status) && !managesAction(a)) throw new Error('Only the person who raised it, Admin/HSET or a project lead can change an action');
      if (patch.status && patch.status !== a.status) {
        if (!patch.status_note?.trim()) throw new Error(patch.status === 'open' ? 'Say why the action is being reopened' : 'Say why the action is being cancelled');
        if (patch.status === 'open' && a.status === 'closed') Object.assign(next, { status: 'open', status_note: patch.status_note, close_comment: null, close_evidence: [], closed_by: null, closed_at: null });
        else if (patch.status === 'cancelled' && a.status === 'open') Object.assign(next, { status: 'cancelled', status_note: patch.status_note });
        else throw new Error(`An action can't go from ${a.status} to ${patch.status}`);
      }
      if (editing) {
        if (next.status !== 'open') throw new Error('Reopen the action before changing it');
        if (patch.assignee_id && patch.assignee_id !== a.assignee_id && !canAssign(patch.assignee_id, a.project_id)) throw new Error('You can only assign actions to people on this project, Admin or HSET');
        for (const k of ['title', 'description', 'priority', 'assignee_id', 'due_date'] as const) if (patch[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = patch[k];
      }
      if (patch.custom !== undefined) next.custom = patch.custom;
      next.updated_at = nowIso();
      audit('actions', a.id, 'update', { ...a }, next);
      const before = { ...a };
      Object.assign(a, next);
      emitRules('action', a, before);
      const link = `/actions/${a.id}`;
      if (a.assignee_id !== before.assignee_id) notifyAction(a.assignee_id, `Action assigned to you: ${a.title}`, `${a.reference} (from ${a.source_reference}) is due ${fmt(a.due_date)}.`, link);
      if (a.status !== before.status && a.status === 'open') notifyAction(a.assignee_id, `Action reopened: ${a.title}`, `${a.reference} was reopened: ${a.status_note}`, link);
      if (a.status !== before.status && a.status === 'cancelled') notifyAction(a.assignee_id, `Action cancelled: ${a.title}`, `${a.reference} was cancelled: ${a.status_note}`, link);

      commit();
      return delay(a);
    },
    async closeAction(input) {
      const m = requireMe();
      const a = (db.actions ?? []).find((x) => x.id === input.id);
      if (!a || !canSeeAction(a)) throw new Error('Action not found');
      if (a.status === 'closed') return delay(a);
      if (a.status !== 'open') throw new Error('This action is not open');
      if (a.assignee_id !== m.id) throw new Error('Only the person the action is assigned to can close it out');
      if (!input.close_comment.trim()) throw new Error('Add a close-out comment');
      if (!input.close_evidence.length) throw new Error('Attach evidence (a photo or file) to close the action');
      const next = { ...a, status: 'closed' as const, close_comment: input.close_comment.trim(), close_evidence: input.close_evidence, closed_by: m.id, closed_at: nowIso(), updated_at: nowIso() };
      audit('actions', a.id, 'update', { ...a }, next);
      const before = { ...a };
      Object.assign(a, next);
      emitRules('action', a, before);
      notifyAction(a.raised_by, `Action closed: ${a.title}`, `${a.reference} was closed out: ${a.close_comment!.slice(0, 200)}`, `/actions/${a.id}`);
      commit();
      return delay(a);
    },

    // ---- scaffolds -----------------------------------------------------------
    async listScaffolds() {
      if (!me()) return delay([]);
      return delay(db.scaffolds.filter((x) => !x.archived_at && canSeeScaffold(x)).sort((a, b) => (a.scaffold_number ?? '').localeCompare(b.scaffold_number ?? '')));
    },
    async saveScaffold(input) {
      requireMe();
      const ex = input.id ? db.scaffolds.find((x) => x.id === input.id) : undefined;
      if (!ex) {
        if (!input.project_id || !canManageScaffold(input.project_id)) throw new Error('Only Admin, HSET or a PM / Supervisor on the project can register scaffolds');
        if (!input.location?.trim()) throw new Error('Location is required');
        const sc = createScaffold(input);
        commit();
        return delay(sc);
      }
      if (!canSeeScaffold(ex) || !canManageScaffold(ex.project_id)) throw new Error('Permission denied');
      if (input.project_id && input.project_id !== ex.project_id && !full('scaffold')) throw new Error('Only Admin or HSET can move a scaffold to another project');
      const next: Scaffold = { ...ex, ...input, id: ex.id, scaffold_number: ex.scaffold_number, qr_token: ex.qr_token, created_at: ex.created_at,
        last_inspection_id: ex.last_inspection_id, last_inspected_at: ex.last_inspected_at, next_inspection_due: ex.next_inspection_due };
      if (next.status !== ex.status) {
        if (next.status === 'unsafe') {
          if (!next.status_reason?.trim() || next.status_reason === ex.status_reason) throw new Error('Give a reason when tagging a scaffold Unsafe');
          next.restriction = null;
        } else if (next.status === 'dismantled') {
          next.dismantled_on = next.dismantled_on ?? perthToday();
          next.restriction = null;
        } else throw new Error('A scaffold can only be made Safe or Restricted by an inspection');
      } else {
        next.restriction = ex.restriction;
        if (next.status !== 'unsafe') next.status_reason = ex.status_reason;
      }
      audit('scaffolds', ex.id, 'update', { ...ex }, next);
      const before = { ...ex };
      Object.assign(ex, next);
      emitRules('scaffold', ex, before);
      commit();
      return delay(ex);
    },
    async listScaffoldInspections(scaffoldId) {
      if (!me()) return delay([]);
      return delay(db.scaffoldInspections.filter((i) => (!scaffoldId || i.scaffold_id === scaffoldId)
        && db.scaffolds.some((x) => x.id === i.scaffold_id && canSeeScaffold(x))).sort((a, b) => b.signed_at.localeCompare(a.signed_at)));
    },
    async getScaffoldInspection(id) {
      const i = db.scaffoldInspections.find((x) => x.id === id);
      return delay(i && db.scaffolds.some((x) => x.id === i.scaffold_id && canSeeScaffold(x)) ? i : null);
    },
    async submitScaffoldInspection(input) {
      const m = requireMe();
      const existing = db.scaffoldInspections.find((x) => x.id === input.id);
      if (existing) return delay(existing);
      if (lv('scaffold') < 2) throw new Error("You don't have access to scaffolds");
      if (!canInspect(m.id)) throw new Error('Only a competent scaffold inspector with a current scaffolding licence can sign off an inspection');
      const sc = db.scaffolds.find((x) => x.id === input.scaffold_id);
      if (!sc || !canSeeScaffold(sc)) throw new Error('Scaffold not found');
      const ins = insertInspection(input, m.id);
      commit();
      return delay(ins);
    },
    async listScaffoldDefects(scaffoldId) {
      if (!me()) return delay([]);
      return delay(db.scaffoldDefects.filter((d) => (!scaffoldId || d.scaffold_id === scaffoldId)
        && db.scaffolds.some((x) => x.id === d.scaffold_id && canSeeScaffold(x))).sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')));
    },
    async saveScaffoldDefect(d) {
      const m = requireMe();
      const ex = db.scaffoldDefects.find((x) => x.id === d.id);
      if (!ex || !(full('scaffold') || ex.owner_id === m.id || (manage('scaffold') && !!ex.project_id && myProjectIds().includes(ex.project_id)))) throw new Error('Permission denied');
      const next: ScaffoldDefect = { ...ex };
      if (d.owner_id !== undefined) next.owner_id = d.owner_id;
      if (d.due_date !== undefined) next.due_date = d.due_date;
      if (d.close_comment !== undefined) next.close_comment = d.close_comment;
      if (d.close_photos !== undefined) next.close_photos = d.close_photos;
      if (d.status === 'closed' && ex.status !== 'closed') {
        if (!next.close_photos.length) throw new Error('Add a photo of the fix to close the defect');
        Object.assign(next, { status: 'closed', closed_by: m.id, closed_at: nowIso() });
      } else if (d.status === 'open') Object.assign(next, { status: 'open', closed_by: null, closed_at: null });
      audit('scaffold_defects', ex.id, 'update', { ...ex }, next);
      Object.assign(ex, next);
      commit();
      return delay(ex);
    },
    async getScaffoldChecklist(id) {
      const list = [...db.scaffoldChecklists].sort((a, b) => b.version - a.version);
      return delay((id ? list.find((c) => c.id === id) : list[0]) ?? null);
    },
    async listScaffoldChecklists() {
      return delay([...db.scaffoldChecklists].sort((a, b) => b.version - a.version));
    },
    async publishScaffoldChecklist(sections, changeNote) {
      requireAdmin();
      if (!sections.length) throw new Error('The checklist needs at least one section');
      if (sections.some((x) => !x.items.length)) throw new Error('Every checklist section needs at least one item');
      const c = { id: uuid(), version: Math.max(0, ...db.scaffoldChecklists.map((x) => x.version)) + 1, sections, change_note: changeNote ?? null, created_at: nowIso() };
      db.scaffoldChecklists.push(c);
      audit('scaffold_checklists', c.id, 'insert', null, c);
      commit();
      return delay(c);
    },
    async myInspectorStatus() {
      const m = me();
      if (!m) return delay({ ok: false, licenceClass: null, reason: 'Not signed in' });
      const licenceClass = bestScaffoldLicence(db.tickets, m.id) as LicenceClass | null;
      if (canInspect(m.id)) return delay({ ok: true, licenceClass });
      const reason = !m.is_scaffold_inspector ? 'You are not marked as a competent scaffold inspector on your profile.'
        : !licenceClass ? 'You need a current scaffolding licence (HRW) on your profile.'
        : `Your ${licenceClass} licence is below the minimum (${minLicence()}) for signing off inspections.`;
      return delay({ ok: false, licenceClass, reason });
    },
    subscribeChanges(cb) {
      changeListeners.add(cb);
      return () => { changeListeners.delete(cb); };
    },

    // ---- plant & equipment ---------------------------------------------------
    async listAssetServices(vehicleId) {
      const visible = new Set((await api.listVehicles()).map((v) => v.id));
      return delay((db.assetServices ?? []).filter((x) => visible.has(x.vehicle_id) && (!vehicleId || x.vehicle_id === vehicleId))
        .sort((a, b) => b.service_date.localeCompare(a.service_date)));
    },
    async saveAssetService(input) {
      const m = requireMe();
      if (lv('vehicle') < 3) throw new Error('Only Managers and Administrators can log services');
      const veh = (await api.listVehicles()).find((v) => v.id === input.vehicle_id);
      if (!veh) throw new Error('Plant item not found');
      db.assetServices = db.assetServices ?? [];
      const ex = input.id ? db.assetServices.find((x) => x.id === input.id) : undefined;
      if (ex) {
        const next = { ...ex, ...input, vehicle_id: ex.vehicle_id };
        audit('asset_services', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      const row: AssetService = { id: input.id ?? uuid(), vehicle_id: veh.id, kind: input.kind ?? 'service', service_date: input.service_date ?? today(),
        next_due: input.next_due ?? null, result: input.result ?? null, provider: input.provider ?? null, reference: input.reference ?? null,
        notes: input.notes ?? null, files: input.files ?? [], created_by: m.id, created_at: nowIso() };
      db.assetServices.push(row);
      audit('asset_services', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },

    // ---- wellbeing (fatigue checks are private: only the person sees their own; the survey is anonymous) ----
    async listMyCheckins() {
      return delay((db.checkins ?? []).filter((c) => c.profile_id === session?.userId).sort((a, b) => b.created_at.localeCompare(a.created_at)));
    },
    async submitCheckin(input) {
      const m = requireMe();
      if (lv('wellbeing') < 2) throw new Error("You don't have access to the fatigue check");
      const result = fatigueResult(input);
      if (!result) throw new Error('Answer every question first');
      if (input.causes.length > 3) throw new Error('Choose up to 3');
      const row: WellbeingCheckin = { id: uuid(), profile_id: m.id, checkin_date: today(), sleep_24h: input.sleep_24h, sleep_48h: input.sleep_48h,
        alertness: input.alertness, awake_longer: input.awake_longer, other_factor: input.other_factor, causes: result === 'green' ? [] : input.causes,
        result, fit_for_work: result !== 'red', note: null, project_id: null, created_at: nowIso() };
      db.checkins = db.checkins ?? [];
      db.checkins.push(row);
      if (result !== 'green') {
        const day = fmt(row.checkin_date);
        const lm = lineManagerOf(m.id);
        const safety = db.profiles.filter((p) => p.is_active && levelFor(p, 'safety_event') >= 4).map((p) => p.id);
        const who = new Set<string>(result === 'red' ? [...(lm ? [lm] : []), ...safety] : lm ? [lm] : safety);
        who.delete(m.id);
        const title = result === 'red' ? 'Not fit for work' : 'Fatigue check: amber';
        const msg = result === 'red'
          ? `${m.full_name}'s fatigue check is red today (${day}). They should not start safety-critical work or drive. Talk to them now about rest, other duties or a lift home.`
          : `${m.full_name}'s fatigue check is amber today (${day}). Agree controls before they start safety-critical work, such as extra breaks, task rotation, a buddy check or no long solo drives, and check again halfway through the shift.`;
        who.forEach((uid) => db.notifications.unshift({ id: uuid(), user_id: uid, title, body: msg, link: `/people/${m.id}`, read_at: null, created_at: nowIso() }));
      }
      commit();
      return delay(row);
    },
    async teamWellbeingSummary() {
      if (lv('wellbeing') < 3) throw new Error("You don't have access to team wellbeing figures");
      const team = myTeam().filter((id) => db.profiles.some((p) => p.id === id && p.is_active));
      const n = team.length;
      if (n < 5) return delay({ team_size: n, checked_in_today: null, checked_in_7_days: null, not_fit_7_days: null });
      const rows = (db.checkins ?? []).filter((c) => team.includes(c.profile_id));
      const since = addDays(today(), -6);
      const month = rows.filter((c) => c.checkin_date > addDays(today(), -30));
      const causes = new Map<string, number>();
      month.forEach((c) => c.causes.forEach((k) => causes.set(k, (causes.get(k) ?? 0) + 1)));
      return delay({
        team_size: n,
        checked_in_today: new Set(rows.filter((c) => c.checkin_date === today()).map((c) => c.profile_id)).size,
        checked_in_7_days: new Set(rows.filter((c) => c.checkin_date >= since).map((c) => c.profile_id)).size,
        not_fit_7_days: rows.filter((c) => c.checkin_date >= since && c.result === 'red').length,
        checks_30_days: month.length,
        amber_30_days: month.filter((c) => c.result === 'amber').length,
        red_30_days: month.filter((c) => c.result === 'red').length,
        top_causes: [...causes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([k]) => k),
      });
    },
    async wellbeingSurveyDone() {
      const m = requireMe();
      return delay(survey().completions.some((c) => c.profile_id === m.id && c.survey_month === monthStart(today())));
    },
    async submitWellbeingSurvey(input) {
      const m = requireMe();
      if (lv('wellbeing') < 2) throw new Error("You don't have access to the wellbeing survey");
      const month = monthStart(today());
      const sv = survey();
      if (sv.completions.some((c) => c.profile_id === m.id && c.survey_month === month)) throw new Error("You've already done this month's survey. Thank you.");
      if (input.area && !db.lookupValues.some((v) => v.list_key === 'wellbeing_areas' && v.label === input.area && v.is_active)) throw new Error('Choose a work area from the list');
      if (input.m3.length !== 10 || input.m3.some((x) => !(x >= 1 && x <= 5))) throw new Error('Answer every statement in question 3');
      if (!input.work_patterns.length || !input.harms.length || !input.support_areas.length || input.support_areas.length > 3) throw new Error('Answer every question');
      if (![input.stress, input.drained, input.health].every((x) => x >= 1 && x <= 5)) throw new Error('Answer every question');
      sv.completions.push({ profile_id: m.id, survey_month: month });
      // No person and no time is kept with the answers.
      sv.responses.push({ ...input, one_change: input.one_change?.trim() || null, anything_else: input.anything_else?.trim() || null, id: uuid(), survey_month: month });
      commit();
      return delay(undefined);
    },
    async wellbeingSurveyResults(monthIn, areaIn) {
      if (lv('wellbeing') < 4) throw new Error('Only Admin can see the survey results');
      const month = monthStart(monthIn || today());
      const all = survey().responses.filter((x) => x.survey_month === month);
      const areaOf = (x: { area: string | null }) => x.area ?? 'Prefer not to say';
      const byArea = new Map<string, number>();
      all.forEach((x) => byArea.set(areaOf(x), (byArea.get(areaOf(x)) ?? 0) + 1));
      const areas = [...byArea.entries()].filter(([, c]) => c >= 5).map(([area, responses]) => ({ area, responses })).sort((a, b) => a.area.localeCompare(b.area));
      const area = areaIn && areas.some((x) => x.area === areaIn) ? areaIn : null;
      const set = area ? all.filter((x) => areaOf(x) === area) : all;
      const months = new Map<string, number>();
      survey().responses.forEach((x) => months.set(x.survey_month, (months.get(x.survey_month) ?? 0) + 1));
      const base = {
        month, total: all.length, areas, merged: all.length - areas.reduce((n, a) => n + a.responses, 0), group: area ?? 'Everyone', responses: set.length,
        months: [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([m, responses]) => ({ month: m, responses })),
      };
      if (set.length < 5) return delay({ ...base, hidden: true });
      const count = (vals: (string | number)[]) => vals.reduce<Record<string, number>>((o, v) => ({ ...o, [String(v)]: (o[String(v)] ?? 0) + 1 }), {});
      return delay({
        ...base, hidden: false,
        work_patterns: count(set.flatMap((x) => x.work_patterns)),
        m3: Array.from({ length: 10 }, (_, i) => count(set.map((x) => x.m3[i]!))),
        harms: count(set.flatMap((x) => x.harms)),
        stress: count(set.map((x) => x.stress)), drained: count(set.map((x) => x.drained)), health: count(set.map((x) => x.health)),
        support_areas: count(set.flatMap((x) => x.support_areas)), knows_support: count(set.map((x) => x.knows_support)),
        comments: set.map((x) => x.one_change).filter((x): x is string => !!x).sort(),
        other: set.map((x) => x.anything_else).filter((x): x is string => !!x).sort(),
      });
    },
    async wellbeingPublic() {
      // Same rules as the database: no dial-in links, files or people; archived items left out.
      const live = (db.wellbeingResources ?? []).filter((r) => !r.archived_at);
      const thisMonth = monthStart(today());
      const packs = live.filter((r) => r.kind === 'pack' && r.month)
        .sort((a, b) => Number(b.month! <= thisMonth) - Number(a.month! <= thisMonth)
          || (a.month! <= thisMonth ? b.month!.localeCompare(a.month!) : a.month!.localeCompare(b.month!)));
      const p = packs[0];
      const now = Date.now();
      return delay({
        support: live.filter((r) => r.kind === 'support').sort((a, b) => Number(b.is_crisis) - Number(a.is_crisis) || a.sort_order - b.sort_order)
          .map((r) => ({ title: r.title, summary: r.summary, phone: r.phone, url: r.url, is_crisis: r.is_crisis })),
        pack: p ? { month: p.month!, title: p.title, summary: p.summary, url: p.url, content: { ...(p.content ?? {}), checked_on: undefined } } : null,
        sessions: live.filter((r) => r.kind === 'session' && r.starts_at && Date.parse(r.starts_at) >= now && Date.parse(r.starts_at) < now + 60 * 864e5)
          .sort((a, b) => a.starts_at!.localeCompare(b.starts_at!))
          .map((r) => ({ title: r.title, summary: r.summary, starts_at: r.starts_at!, location: r.location, url: r.url,
            mode: r.content?.mode ?? null, host: r.content?.host ?? null, minutes: r.content?.minutes ?? null, cost: r.content?.cost ?? null,
            region: r.content?.region ?? null, family_welcome: r.content?.family_welcome ?? null })),
      });
    },
    async listWellbeingResources() {
      if (!me()) return delay([]);
      return delay((db.wellbeingResources ?? []).filter((r) => !r.archived_at || full('wellbeing'))
        .sort((a, b) => a.sort_order - b.sort_order || (a.starts_at ?? a.month ?? '').localeCompare(b.starts_at ?? b.month ?? '')));
    },
    async saveWellbeingResource(r) {
      requireMe();
      if (!full('wellbeing')) throw new Error('Only Administrators add wellbeing resources');
      if (r.url && !/^https?:\/\//i.test(r.url)) throw new Error('Links must start with https://');
      if (r.dial_in && !/^https?:\/\//i.test(r.dial_in)) throw new Error('Dial-in links must start with https://');
      db.wellbeingResources = db.wellbeingResources ?? [];
      const ex = r.id ? db.wellbeingResources.find((x) => x.id === r.id) : undefined;
      if (ex) {
        const next = { ...ex, ...r };
        audit('wellbeing_resources', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      if (!r.title?.trim()) throw new Error('Give it a title');
      const row: WellbeingResource = { id: r.id ?? uuid(), kind: r.kind ?? 'pack', title: r.title.trim(), summary: r.summary ?? null, phone: r.phone ?? null,
        url: r.url ?? null, file_path: r.file_path ?? null, month: r.month ?? null, starts_at: r.starts_at ?? null, location: r.location ?? null,
        dial_in: r.dial_in ?? null, is_crisis: !!r.is_crisis, sort_order: r.sort_order ?? 100, archived_at: null, created_at: nowIso() };
      db.wellbeingResources.push(row);
      audit('wellbeing_resources', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async importWellbeingPack(p) {
      requireMe();
      if (!full('wellbeing')) throw new Error('Only people with full Wellbeing access can publish a pack');
      if (!/^\d{4}-\d{2}(-01)?$/.test(p.month ?? '')) throw new Error('month must look like 2027-01');
      if (!p.main_topic?.trim()) throw new Error('main_topic is required');
      for (const v of p.videos ?? []) if (!/^https:\/\//i.test(v.url ?? '')) throw new Error(`Video "${v.title}" needs an https:// link`);
      const month = `${p.month.slice(0, 7)}-01`;
      const stamp = nowIso();
      db.wellbeingResources = db.wellbeingResources ?? [];
      for (const r of db.wellbeingResources) {
        if (!r.archived_at && r.month === month && (r.kind === 'pack' || (r.kind === 'session' && r.content?.mode))) {
          audit('wellbeing_resources', r.id, 'update', { ...r }, { ...r, archived_at: stamp });
          r.archived_at = stamp;
        }
      }
      const base = { phone: null, file_path: null, is_crisis: false, sort_order: 100, archived_at: null, created_at: stamp, month, dial_in: null, location: null, starts_at: null, url: null };
      const name = new Date(`${month}T00:00:00Z`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const pack: WellbeingResource = { ...base, id: uuid(), kind: 'pack', title: p.title?.trim() || `Wellbeing pack – ${name}`, summary: p.intro?.trim() || null,
        content: { main_topic: p.main_topic.trim(), intro: p.intro ?? '', tips: p.tips ?? [], videos: p.videos ?? [], extra_support: p.extra_support ?? [], checked_on: p.checked_on ?? null } };
      const rows: WellbeingResource[] = [pack];
      for (const s of p.online_sessions ?? []) rows.push({ ...base, id: uuid(), kind: 'session', title: s.title.trim(), summary: s.summary ?? null,
        starts_at: new Date(s.starts_at).toISOString(), location: 'Online', dial_in: s.dial_in ?? null, url: s.register_url ?? null,
        content: { mode: 'online', host: s.host ?? null, minutes: s.minutes ?? null, cost: s.cost ?? null, recording: s.recording ?? null } });
      for (const s of p.in_person_sessions ?? []) rows.push({ ...base, id: uuid(), kind: 'session', title: s.title.trim(), summary: s.summary ?? null,
        starts_at: new Date(s.starts_at).toISOString(), url: s.register_url ?? null,
        location: [s.venue?.trim(), [s.suburb, s.state].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null,
        content: { mode: 'in_person', host: s.host ?? null, minutes: s.minutes ?? null, cost: s.cost ?? null, family_welcome: s.family_welcome ?? null, region: s.region ?? null } });
      for (const r of rows) { db.wellbeingResources.push(r); audit('wellbeing_resources', r.id, 'insert', null, r); }
      commit();
      return delay(pack.id);
    },
    async uploadWellbeingFile(_resourceId, file) {
      if (!full('wellbeing')) throw new Error('Only Administrators add wellbeing resources');
      return new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error('Could not read the file'));
        r.readAsDataURL(file);
      });
    },

    // ---- development (mirrors *_people_development.sql) ------------------
    async getDevCatalogue() {
      if (lv('development') < 1) throw new Error("You don't have access to Development");
      const d = dev();
      return delay({ tiers: d.tiers, focusAreas: d.focusAreas, courses: [...d.courses].sort((a, b) => a.title.localeCompare(b.title)), pathway: d.pathway });
    },
    async listDevEnrolments() {
      return delay(dev().enrolments.filter((e) => devCanSee(e.profile_id)));
    },
    async listDevEvents(ids) {
      const d = dev();
      return delay(d.events.filter((x) => ids.includes(x.enrolment_id) && devCanSee(d.enrolments.find((e) => e.id === x.enrolment_id)?.profile_id ?? ''))
        .sort((a, b) => a.created_at.localeCompare(b.created_at)));
    },
    async listDevPathwayAssignments() {
      return delay(dev().assignments.filter((a) => devCanSee(a.profile_id)));
    },
    async listDevTargets() {
      return delay(Object.fromEntries(db.profiles.filter((p) => p.id === session?.userId || canSeePerson(p.id) || devCanManage(p.id))
        .map((p) => [p.id, dev().targets[p.id] ?? null])));
    },
    async devEnrolSelf(courseId) {
      const m = devRequire(2);
      const d = dev();
      if (!d.courses.some((c) => c.id === courseId && c.is_active)) throw new Error("That course isn't available");
      const ex = devLive(m.id, courseId);
      if (ex) return delay(ex.id);
      const e = devInsert({ profile_id: m.id, course_id: courseId, source: 'self' });
      commit();
      return delay(e.id);
    },
    async devAssignCourses(profileIds, courseIds, due, note) {
      const m = devRequire(3);
      devCheckDue(due);
      if (!profileIds.length || !courseIds.length) throw new Error('Pick at least one person and one course');
      for (const pid of profileIds) {
        if (!devCanManage(pid)) throw new Error('You can only assign courses to people in your reporting line');
        if (!db.profiles.some((p) => p.id === pid && p.is_active)) throw new Error("That person's account is not active");
      }
      const d = dev();
      if (courseIds.some((c) => !d.courses.some((x) => x.id === c && x.is_active))) throw new Error("One of those courses isn't available");
      let created = 0; let skipped = 0;
      for (const pid of profileIds) {
        const titles: string[] = [];
        for (const cid of courseIds) {
          if (devLive(pid, cid)) { skipped += 1; continue; }
          devInsert({ profile_id: pid, course_id: cid, source: inMyTeam(pid) ? 'manager' : 'admin', assigned_by: m.id, due_date: due, note_from_assigner: note?.trim() || null });
          created += 1;
          titles.push(d.courses.find((c) => c.id === cid)!.title);
        }
        if (titles.length) devNotify(pid, titles.length === 1 ? `Course assigned: ${titles[0]}` : `${titles.length} courses assigned to you`,
          `${m.full_name} assigned ${titles.join(', ')}${due ? `. Due ${formatDate(due)}` : ''}.${note?.trim() ? ` Note: ${note.trim()}` : ''}`, '/development');
      }
      commit();
      return delay({ created, skipped });
    },
    async devAssignPathway(profileIds, tierId, due, note) {
      const m = devRequire(3);
      devCheckDue(due);
      const d = dev();
      const tier = d.tiers.find((t) => t.id === tierId);
      if (!tier) throw new Error('Pathway not found');
      if (!profileIds.length) throw new Error('Pick at least one person');
      for (const pid of profileIds) if (!devCanManage(pid)) throw new Error('You can only assign a pathway to people in your reporting line');
      const core = d.pathway.filter((p) => p.tier_id === tierId && p.requirement === 'core' && !p.archived_at && d.courses.some((c) => c.id === p.course_id && c.is_active))
        .sort((a, b) => a.sort_order - b.sort_order);
      let created = 0; let skipped = 0;
      for (const pid of profileIds) {
        const a = { id: uuid(), profile_id: pid, tier_id: tierId, assigned_by: m.id, due_date: due, note: note?.trim() || null, courses_added: 0, created_at: nowIso() };
        d.assignments.push(a);
        for (const pc of core) {
          if (devLive(pid, pc.course_id)) { skipped += 1; continue; }
          devInsert({ profile_id: pid, course_id: pc.course_id, source: inMyTeam(pid) ? 'manager' : 'admin', assigned_by: m.id, pathway_tier_id: tierId,
            pathway_assignment_id: a.id, due_date: due, note_from_assigner: a.note });
          a.courses_added += 1;
        }
        created += a.courses_added;
        if (pid !== m.id && !d.targets[pid]) d.targets[pid] = tierId;
        if (a.courses_added) devNotify(pid, `Pathway assigned: ${tier.name}`,
          `${m.full_name} assigned you the ${tier.name} pathway (${a.courses_added} ${a.courses_added === 1 ? 'course' : 'courses'})${due ? `. Due ${formatDate(due)}` : ''}.${a.note ? ` Note: ${a.note}` : ''}`, '/development');
      }
      commit();
      return delay({ created, skipped });
    },
    async devStart(id) {
      const m = devRequire(2);
      const e = devGet(id);
      if (e.profile_id !== m.id) throw new Error('Only the person doing the course can mark it as started');
      if (e.status === 'not_started') { devUpdate(e, { status: 'in_progress', started_at: nowIso() }); commit(); }
      await delay(null);
    },
    async devUploadCertificate(_enrolmentId, file) {
      devRequire(2);
      return new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = () => rej(new Error('Could not read the file'));
        r.readAsDataURL(file);
      });
    },
    async devSubmit(id, evid) {
      const m = devRequire(2);
      const e = devGet(id);
      if (e.profile_id !== m.id && lv('development') < 4) throw new Error('You can only submit your own completions');
      if (!['not_started', 'in_progress'].includes(e.status)) throw new Error(`This course can't be submitted (it is ${e.status.replace('_', ' ')})`);
      const url = evid.url?.trim() || null;
      const file = evid.file?.trim() || null;
      if (!url && !file) throw new Error('Add the link to your proof of completion, or upload it');
      if (url && !/^https:\/\/\S+$/i.test(url)) throw new Error('The link must start with https://');
      devUpdate(e, { status: 'submitted', submitted_at: nowIso(), started_at: e.started_at ?? nowIso(), certificate_url: url, certificate_file: file,
        evidence_note: evid.note?.trim() || null }, evid.note);
      const title = dev().courses.find((c) => c.id === e.course_id)!.title;
      const who = db.profiles.find((p) => p.id === e.profile_id)?.full_name ?? 'Someone';
      const mgr = lineManagerOf(e.profile_id);
      const recips = mgr ? [mgr] : db.profiles.filter((p) => p.is_active && p.id !== e.profile_id && levelFor(p, 'development') >= 4).map((p) => p.id);
      recips.forEach((r) => devNotify(r, `${who} finished a course`, `${who} sent proof of completion for ${title}. Check it and verify it.`, mgr ? '/development/team' : '/development/all'));
      commit();
      await delay(null);
    },
    async devVerify(id, approve, comment) {
      const m = requireMe();
      const e = devGet(id);
      if (e.profile_id === m.id) throw new Error("You can't verify your own completion");
      if (!devCanManage(e.profile_id)) throw new Error('You can only verify completions for people in your reporting line');
      if (e.status !== 'submitted') throw new Error('Only submitted completions can be verified');
      if (!approve && !comment?.trim()) throw new Error("Say why it wasn't accepted");
      const title = dev().courses.find((c) => c.id === e.course_id)!.title;
      if (approve) {
        devUpdate(e, { status: 'completed', completed_at: nowIso(), verified_by: m.id, verified_at: nowIso() }, comment);
        devNotify(e.profile_id, `Course completed: ${title}`, `${m.full_name} verified your completion of ${title}.${comment?.trim() ? ` ${comment.trim()}` : ''}`, '/development');
      } else {
        devUpdate(e, { status: 'in_progress', submitted_at: null }, comment);
        devNotify(e.profile_id, `Completion not accepted: ${title}`, `${m.full_name} sent back ${title}: ${comment!.trim()}`, '/development');
      }
      commit();
      await delay(null);
    },
    async devSetDueDate(id, due, comment) {
      const m = requireMe();
      const e = devGet(id);
      if (!((e.profile_id === m.id && e.source === 'self' && lv('development') >= 2) || devCanManage(e.profile_id))) {
        throw new Error('Only your manager can change the due date on a course they assigned');
      }
      if (['completed', 'withdrawn'].includes(e.status)) throw new Error('This course is already closed');
      if (due !== e.due_date) devCheckDue(due);
      devUpdate(e, { due_date: due }, comment);
      const title = dev().courses.find((c) => c.id === e.course_id)!.title;
      devNotify(e.profile_id, `New due date: ${title}`, `${m.full_name} changed the due date to ${due ? formatDate(due) : 'no due date'}.`, '/development');
      commit();
      await delay(null);
    },
    async devWithdraw(id, comment) {
      const m = requireMe();
      const e = devGet(id);
      if (!((e.profile_id === m.id && e.source === 'self' && lv('development') >= 2) || devCanManage(e.profile_id))) {
        throw new Error('Only your manager can withdraw a course they assigned');
      }
      if (['completed', 'withdrawn'].includes(e.status)) throw new Error('This course is already closed');
      devUpdate(e, { status: 'withdrawn', withdrawn_at: nowIso() }, comment);
      const title = dev().courses.find((c) => c.id === e.course_id)!.title;
      devNotify(e.profile_id, `Course withdrawn: ${title}`, `${m.full_name} withdrew ${title}.${comment?.trim() ? ` ${comment.trim()}` : ''}`, '/development');
      commit();
      await delay(null);
    },
    async devSetTier(profileId, tierId) {
      const m = requireMe();
      if ((profileId === m.id && !isAdmin()) || !devCanManage(profileId)) {
        throw new Error("Only an Administrator or the person's manager can set their leadership pathway");
      }
      const d = dev();
      audit('profiles', profileId, 'update', { leadership_tier_id: d.targets[profileId] ?? null }, { leadership_tier_id: tierId });
      d.targets[profileId] = tierId;
      commit();
      await delay(null);
    },
    async saveDevCourse(c) {
      requireMe();
      if (lv('development') < 4) throw new Error('Only Admin/HR can change the catalogue');
      const d = dev();
      if (c.external_url !== undefined && !/^https:\/\/\S+$/i.test(c.external_url.trim())) throw new Error('The course link must start with https://');
      if (c.title !== undefined && !c.title.trim()) throw new Error('Add the course title');
      const dupe = c.external_url && d.courses.find((x) => x.external_url === c.external_url!.trim() && x.id !== c.id);
      if (dupe) throw new Error(`That link is already used by "${dupe.title}"`);
      const ex = c.id ? d.courses.find((x) => x.id === c.id) : undefined;
      if (ex) {
        const next = { ...ex, ...c, title: (c.title ?? ex.title).trim(), external_url: (c.external_url ?? ex.external_url).trim(), updated_at: nowIso() };
        audit('dev_courses', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      if (!c.title?.trim() || !c.external_url?.trim()) throw new Error('Add the course title and link');
      const row = { id: uuid(), title: c.title.trim(), provider: c.provider?.trim() || 'Alison', external_url: c.external_url.trim(), focus_area_id: c.focus_area_id ?? null,
        level: c.level ?? null, est_hours_min: c.est_hours_min ?? null, est_hours_max: c.est_hours_max ?? null, is_diploma: !!c.is_diploma,
        description: c.description ?? null, is_active: c.is_active ?? true, created_at: nowIso(), updated_at: nowIso() };
      d.courses.push(row);
      audit('dev_courses', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },
    async saveDevFocusArea(name) {
      requireMe();
      if (lv('development') < 4) throw new Error('Only Admin/HR can change the catalogue');
      const d = dev();
      if (d.focusAreas.some((f) => f.name.toLowerCase() === name.trim().toLowerCase())) throw new Error('That focus area already exists');
      const row = { id: uuid(), name: name.trim(), sort_order: 1000 };
      d.focusAreas.push(row);
      commit();
      return delay(row);
    },
    async saveDevPathwayCourse(pc) {
      requireMe();
      if (lv('development') < 4) throw new Error('Only Admin/HR can change the catalogue');
      const d = dev();
      const ex = d.pathway.find((x) => x.tier_id === pc.tier_id && x.course_id === pc.course_id);
      if (ex) {
        const next = { ...ex, ...pc, id: ex.id };
        audit('dev_pathway_courses', ex.id, 'update', { ...ex }, next);
        Object.assign(ex, next);
        commit();
        return delay(ex);
      }
      const row = { id: uuid(), tier_id: pc.tier_id, course_id: pc.course_id, requirement: pc.requirement ?? 'elective', sort_order: pc.sort_order ?? 1000, archived_at: pc.archived_at ?? null };
      d.pathway.push(row);
      audit('dev_pathway_courses', row.id, 'insert', null, row);
      commit();
      return delay(row);
    },

    // ---- notifications ---------------------------------------------------
    async listNotifications() {
      return delay(db.notifications.filter((n) => n.user_id === session?.userId));
    },
    async markNotificationRead(id) {
      const n = db.notifications.find((x) => x.id === id && x.user_id === session?.userId);
      if (n) { n.read_at = nowIso(); commit(); }
      await delay(null);
    },
  };
  return api;
}
