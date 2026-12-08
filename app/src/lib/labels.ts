import type {
  AppRole, BadgeColor, ProjectStatus, QuestionType, TemplateCategory, TemplateStatus,
  WorkflowModule, WorkflowTrigger, ModuleKey, AccessLevel, FormModule,
} from './types';

/** The three roles people can be given. */
export const ROLES: AppRole[] = ['worker', 'project_manager', 'admin'];
export const ROLE_LABEL: Record<AppRole, string> = {
  admin: 'Administrator',
  hset: 'Manager',
  project_manager: 'Manager',
  supervisor: 'Manager',
  worker: 'User',
};
/** hset / supervisor are older roles: treat them as Manager everywhere in the app. */
export const roleTier = (r: AppRole | null | undefined): 'admin' | 'manager' | 'user' | null =>
  !r ? null : r === 'admin' ? 'admin' : r === 'worker' ? 'user' : 'manager';
export const ROLE_COLOR: Record<AppRole, BadgeColor> = {
  admin: 'purple',
  hset: 'blue',
  project_manager: 'blue',
  supervisor: 'blue',
  worker: 'slate',
};
export const ROLE_DESCRIPTION: Record<AppRole, string> = {
  admin: 'Sees everything. Sets up people, access, projects, assets, forms and settings.',
  hset: 'Runs their team and projects: sees team actions and records, approves, adds plant and projects.',
  project_manager: 'Runs their team and projects: sees team actions and records, approves, adds plant and projects.',
  supervisor: 'Runs their team and projects: sees team actions and records, approves, adds plant and projects.',
  worker: 'Completes pre-starts, logs safety forms and works their own actions.',
};

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; color: BadgeColor }> = {
  planning: { label: 'Planning', color: 'slate' },
  active: { label: 'Active', color: 'green' },
  on_hold: { label: 'On Hold', color: 'amber' },
  completed: { label: 'Completed', color: 'blue' },
  closed: { label: 'Closed', color: 'slate' },
};

export const TEMPLATE_CATEGORY: Record<TemplateCategory, { label: string; color: BadgeColor }> = {
  audit: { label: 'Audit', color: 'blue' },
  plant_prestart: { label: 'Plant Pre-Start', color: 'orange' },
  risk_assessment: { label: 'Risk Assessment', color: 'purple' },
  safety_event: { label: 'Safety Event', color: 'red' },
  daily_field_report: { label: 'Daily Field Report', color: 'blue' },
  timesheet: { label: 'Timesheet', color: 'green' },
  training: { label: 'Training Record', color: 'slate' },
  field_leadership: { label: 'Field Leadership', color: 'purple' },
};

export const TEMPLATE_STATUS: Record<TemplateStatus, { label: string; color: BadgeColor }> = {
  draft: { label: 'Draft', color: 'slate' },
  published: { label: 'Published', color: 'green' },
  archived: { label: 'Archived', color: 'slate' },
};

export const QUESTION_TYPE: Record<QuestionType, { label: string; hint: string }> = {
  pass_fail_na: { label: 'Pass / Fail / N/A', hint: 'Inspection item' },
  person: { label: 'Person', hint: 'Pick people from the directory' },
  asset: { label: 'Plant or equipment', hint: 'Pick from the plant register' },
  yes_no: { label: 'Yes / No', hint: 'Simple confirmation' },
  text: { label: 'Text', hint: 'Free-text answer' },
  number: { label: 'Number', hint: 'Readings, quantities, scores' },
  dropdown: { label: 'Dropdown', hint: 'Pick one from a list' },
  photo: { label: 'Photo Upload', hint: 'Camera / photo required' },
  signature: { label: 'Digital Signature', hint: 'Sign on screen' },
  table: { label: 'Table (rows)', hint: 'Crew, plant, hours' },
  date: { label: 'Date', hint: 'Pick a day' },
  datetime: { label: 'Date & time', hint: 'Day and time' },
  critical_risks: { label: 'Critical risks', hint: 'Tick BCS-CR-01 to 08, then check controls' },
};

export const MODULE_LABEL: Record<WorkflowModule, string> = {
  safety_event: 'Safety Events',
  daily_field_report: 'Daily Work Log',
  plant_prestart: 'Pre-Starts',
  audit: 'Inspections',
  risk_assessment: 'Risk Assessments',
  timesheet: 'Timesheets / Hours',
  training: 'Training & Competency',
  field_leadership: 'Field Leadership',
  investigation: 'Investigations',
  action: 'Actions',
  vehicle: 'Plant & Equipment',
  scaffold: 'Scaffolding',
};

/** Built-in names for every switchable module (Admin can rename them). */
export const MODULE_KEY_LABEL: Record<ModuleKey, string> = {
  ...MODULE_LABEL,
  people: 'People',
  projects: 'Projects & Sites',
  approvals: 'Approvals',
  wellbeing: 'Wellbeing',
  development: 'Development',
};

export const ACCESS_LEVEL: Record<AccessLevel, { label: string; short: string; hint: string; color: BadgeColor }> = {
  0: { label: 'No access', short: 'None', hint: 'Hidden from the menu; can’t open records', color: 'slate' },
  1: { label: 'View', short: 'View', hint: 'Sees records they’re involved in, can’t add', color: 'blue' },
  2: { label: 'Contribute', short: 'Add', hint: 'Adds records and works on their own', color: 'green' },
  3: { label: 'Manage', short: 'Manage', hint: 'Manages everyone’s records on their projects', color: 'amber' },
  4: { label: 'Full', short: 'Full', hint: 'Everything on every project', color: 'red' },
};

/** What each level means in a module where it differs from the general wording. */
export const LEVEL_NOTE: Partial<Record<ModuleKey, Partial<Record<AccessLevel, string>>>> = {
  investigation: { 1: 'Sees investigations of records they can see', 3: 'Opens, runs and reviews investigations on their projects' },
  action: { 1: 'Sees actions on records they can see (and their own)', 3: 'Edits, reassigns, reopens and cancels actions on their projects' },
  vehicle: { 1: 'Sees vehicles on their projects', 2: 'Picks vehicles for pre-starts', 3: 'Edits vehicles on their projects', 4: 'Adds and edits every vehicle' },
  scaffold: { 2: 'Inspects (if licensed) and prints tags', 3: 'Registers and tags scaffolds on their projects' },
  training: { 2: 'Manages their own licences', 3: 'Also sees their team’s licences', 4: 'Everyone’s licences, and verifies them' },
  approvals: { 2: 'Decides approval steps for their role' },
  people: { 3: 'Sees their team', 4: 'Sees everyone' },
};

export const TRIGGER_LABEL: Record<WorkflowTrigger, string> = {
  record_created: 'Record is created',
  status_changed: 'Status changes',
  field_condition: 'Field matches a condition',
  record_overdue: 'Record is overdue',
  due_soon: 'Due date is coming up',
  ticket_expiring: 'Ticket / licence expiring',
};

export const OPERATOR_LABEL = {
  eq: 'equals',
  neq: 'does not equal',
  in: 'is one of',
  contains: 'contains',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  empty: 'is empty',
  not_empty: 'is not empty',
} as const;

/** Fields each module exposes for rule conditions (Phase 2 modules will extend). */
/**
 * Named fields each module exposes to rule conditions. A dropdown linked to a
 * lookup list fills its field automatically (severity_levels -> severity); any
 * question can also be given a field name in the template builder. Rules can
 * additionally test any individual form question.
 */
export const MODULE_FIELDS: Record<WorkflowModule, { key: string; label: string; lookup?: string }[]> = {
  safety_event: [
    { key: 'severity', label: 'Severity', lookup: 'severity_levels' },
    { key: 'event_type', label: 'Event Type', lookup: 'event_types' },
    { key: 'critical_failures', label: 'Critical items failed (count)' },
  ],
  daily_field_report: [
    { key: 'total_hours', label: 'Total crew hours' },
    { key: 'cost_code', label: 'Cost code', lookup: 'cost_codes' },
    { key: 'critical_failures', label: 'Critical items failed (count)' },
  ],
  plant_prestart: [
    { key: 'plant_category', label: 'Plant category', lookup: 'plant_categories' },
    { key: 'critical_failures', label: 'Critical items failed (count)' },
  ],
  audit: [{ key: 'score', label: 'Score %' }, { key: 'critical_failures', label: 'Critical items failed (count)' }],
  risk_assessment: [
    { key: 'residual_risk', label: 'Residual risk score' },
    { key: 'hazard_category', label: 'Hazard category', lookup: 'hazard_categories' },
    { key: 'critical_failures', label: 'Critical items failed (count)' },
  ],
  timesheet: [{ key: 'total_hours', label: 'Total hours' }, { key: 'cost_code', label: 'Cost code', lookup: 'cost_codes' }],
  training: [{ key: 'ticket_type', label: 'Ticket type', lookup: 'ticket_types' }, { key: 'licence_class', label: 'Licence class' }],
  field_leadership: [{ key: 'activity_type', label: 'Activity type', lookup: 'leadership_activities' }],
  investigation: [{ key: 'status', label: 'Status' }, { key: 'project_name', label: 'Project' }],
  action: [{ key: 'priority', label: 'Priority (low, medium, high)' }, { key: 'source_module', label: 'Raised from (module)' }, { key: 'project_name', label: 'Project' }],
  vehicle: [{ key: 'vehicle_type', label: 'Vehicle type' }, { key: 'status', label: 'Status' }, { key: 'project_name', label: 'Project' }],
  scaffold: [{ key: 'duty_class', label: 'Duty class (light, medium, heavy, special)' }, { key: 'scaffold_type', label: 'Scaffold type' },
    { key: 'height_m', label: 'Height (m)' }, { key: 'project_name', label: 'Project' }],
};

/** Triggers that make sense for each module. */
export const MODULE_TRIGGERS: Record<WorkflowModule, WorkflowTrigger[]> = {
  safety_event: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  daily_field_report: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  plant_prestart: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  audit: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  risk_assessment: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  timesheet: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  field_leadership: ['record_created', 'field_condition'],
  training: ['record_created', 'field_condition', 'ticket_expiring', 'record_overdue'],
  investigation: ['record_created', 'status_changed', 'field_condition', 'due_soon', 'record_overdue'],
  action: ['record_created', 'status_changed', 'field_condition', 'due_soon', 'record_overdue'],
  vehicle: ['record_created', 'status_changed', 'field_condition', 'record_overdue'],
  scaffold: ['record_created', 'status_changed', 'field_condition', 'due_soon', 'record_overdue'],
};

/** Who a rule can tell, per module (besides roles, named people and email addresses). */
export const MODULE_RECIPIENTS: Record<WorkflowModule, { key: string; label: string }[]> = {
  safety_event: [{ key: 'submitter', label: 'Person who submitted it' }],
  daily_field_report: [{ key: 'submitter', label: 'Person who submitted it' }],
  plant_prestart: [{ key: 'submitter', label: 'Person who submitted it' }],
  audit: [{ key: 'submitter', label: 'Person who submitted it' }],
  risk_assessment: [{ key: 'submitter', label: 'Person who submitted it' }],
  timesheet: [{ key: 'submitter', label: 'Person who submitted it' }],
  field_leadership: [{ key: 'submitter', label: 'Person who submitted it' }],
  training: [{ key: 'assignee', label: 'Licence holder' }],
  investigation: [{ key: 'assignee', label: 'Investigation lead' }, { key: 'creator', label: 'Person who opened it' }],
  action: [{ key: 'assignee', label: 'Person assigned' }, { key: 'creator', label: 'Person who raised it' }],
  vehicle: [{ key: 'assignee', label: 'Operator' }, { key: 'creator', label: 'Person who added it' }],
  scaffold: [{ key: 'assignee', label: 'Defect owner (defect rules)' }, { key: 'creator', label: 'Person who registered it' }],
};
/** Recipients every module offers. */
export const COMMON_RECIPIENTS: { key: string; label: string }[] = [
  { key: 'manager', label: 'Their direct manager' },
  { key: 'module_full', label: 'Everyone with full access to this module (e.g. the safety team)' },
];

export const FORM_MODULES: FormModule[] = ['safety_event', 'daily_field_report', 'plant_prestart', 'audit', 'risk_assessment', 'timesheet', 'field_leadership'];
export const isFormModule = (m: string): m is FormModule => (FORM_MODULES as string[]).includes(m);

/** Incident categories for the dashboard; each event type maps to one (lookup metadata.category). */
export const INCIDENT_CATEGORY: Record<string, { label: string; color: BadgeColor }> = {
  injury: { label: 'Injury', color: 'red' },
  near_miss: { label: 'Near miss', color: 'amber' },
  property_damage: { label: 'Property damage', color: 'blue' },
  vehicle_plant: { label: 'Vehicle / plant', color: 'blue' },
  environmental: { label: 'Environmental', color: 'slate' },
};

export const INVESTIGATION_STATUS: Record<string, { label: string; color: BadgeColor }> = {
  open: { label: 'Open', color: 'red' },
  in_progress: { label: 'In progress', color: 'amber' },
  review: { label: 'In review', color: 'blue' },
  closed: { label: 'Closed', color: 'green' },
};

export const LOOKUP_FIELD: Record<string, string> = {
  event_types: 'event_type', severity_levels: 'severity', plant_categories: 'plant_category',
  hazard_categories: 'hazard_category', cost_codes: 'cost_code', ticket_types: 'ticket_type',
};

/** Field-module routes. Template category == module. */
export const MODULE_ROUTE: Partial<Record<WorkflowModule, string>> = {
  safety_event: '/safety',
  daily_field_report: '/dfr',
  timesheet: '/timesheets',
  plant_prestart: '/prestart',
  risk_assessment: '/risk',
  audit: '/audits',
  field_leadership: '/leadership',
  investigation: '/investigations',
  action: '/actions',
  vehicle: '/plant',
  scaffold: '/scaffolds',
  training: '/training',
};

// ---- Dates: DD/MM/YYYY, Australia/Perth, weeks Monday–Sunday ---------------
export const TZ = 'Australia/Perth';
const isDateOnly = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Today's date in Perth as YYYY-MM-DD. */
export function perthToday(at: Date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Add days to a YYYY-MM-DD date. */
export function addDays(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + n));
  return t.toISOString().slice(0, 10);
}

/** Monday of the week containing ymd (Perth calendar). */
export function weekStart(ymd: string = perthToday()) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, dow === 0 ? -6 : 1 - dow);
}

/** DD/MM/YYYY. Accepts a YYYY-MM-DD date or a timestamp (shown in Perth time). */
export function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  if (isDateOnly(d)) {
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y}`;
  }
  return new Intl.DateTimeFormat('en-AU', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

/** DD/MM/YYYY HH:mm (24-hour, Perth time). */
export function formatDateTime(d: string | null | undefined) {
  if (!d) return '—';
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

/** Current Perth wall-clock time as YYYY-MM-DDTHH:mm (the value of a datetime-local input). */
export function perthNowLocal(at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** A form answer: YYYY-MM-DD → DD/MM/YYYY, YYYY-MM-DDTHH:mm (Perth wall clock) → DD/MM/YYYY HH:mm. */
export function formatAnswerDate(v: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(v);
  if (!m) return v;
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

/** Whole days from today (Perth) to a date; negative = in the past. */
export function daysUntil(d: string | null | undefined) {
  if (!d) return null;
  const target = isDateOnly(d) ? d : perthToday(new Date(d));
  const a = Date.parse(`${target}T00:00:00Z`);
  const b = Date.parse(`${perthToday()}T00:00:00Z`);
  return Math.round((a - b) / 864e5);
}

export function ticketState(expires: string | null): { label: string; color: BadgeColor } {
  const d = daysUntil(expires);
  if (d === null) return { label: 'No expiry', color: 'slate' };
  if (d < 0) return { label: 'Expired', color: 'red' };
  if (d <= 30) return { label: `Expires in ${d}d`, color: 'amber' };
  return { label: 'Current', color: 'green' };
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';
}

// ---- Scaffolds -------------------------------------------------------------
export const SCAFFOLD_TYPE: Record<string, string> = {
  independent: 'Independent', mobile: 'Mobile', hung: 'Hung', cantilever: 'Cantilever', birdcage: 'Birdcage', other: 'Other',
};
export const DUTY_CLASS: Record<string, string> = { light: 'Light duty', medium: 'Medium duty', heavy: 'Heavy duty', special: 'Special duty' };
export const INSPECTION_TYPE: Record<string, string> = {
  handover: 'Handover (after erection)', periodic: 'Periodic', alteration: 'After alteration or repair',
  incident_weather: 'After incident or severe weather', pre_dismantle: 'Before dismantling',
};
/** Live status → banner text and colours. */
export const SCAFFOLD_STATUS: Record<string, { label: string; short: string; color: BadgeColor; banner: string }> = {
  safe: { label: 'Safe for Use', short: 'Safe', color: 'green', banner: 'bg-emerald-600 text-white' },
  restricted: { label: 'Restricted Use', short: 'Restricted', color: 'amber', banner: 'bg-amber-400 text-steel-900' },
  unsafe: { label: 'Unsafe – Do Not Use', short: 'Unsafe', color: 'red', banner: 'bg-red-600 text-white' },
  overdue: { label: 'Inspection Overdue – Do Not Use', short: 'Overdue', color: 'red', banner: 'bg-red-600 text-white' },
  awaiting: { label: 'Awaiting Handover – Do Not Use', short: 'Awaiting handover', color: 'red', banner: 'bg-red-600 text-white' },
  dismantled: { label: 'Dismantled – Not in Service', short: 'Dismantled', color: 'slate', banner: 'bg-steel-700 text-white' },
};

// ---- Admin-editable labels for built-in statuses ------------------------------
/** Built-in statuses an Admin has renamed or recoloured (from Workflow pipelines). */
const STATUS_OVERRIDES: Partial<Record<WorkflowModule, Record<string, { label: string; color: string }>>> = {};

/** Called when the app loads the pipelines: renames built-in statuses everywhere. */
export function applyStatusLabels(pipelines: { module: WorkflowModule; statuses: { key: string; label: string; color: string }[]; locked?: boolean }[]) {
  for (const p of pipelines) {
    if (!p.locked) continue;
    STATUS_OVERRIDES[p.module] = Object.fromEntries(p.statuses.map((s) => [s.key, { label: s.label, color: s.color }]));
  }
  for (const [k, v] of Object.entries(STATUS_OVERRIDES.investigation ?? {})) {
    if (INVESTIGATION_STATUS[k]) INVESTIGATION_STATUS[k] = { label: v.label, color: v.color as BadgeColor };
  }
  for (const [k, v] of Object.entries(STATUS_OVERRIDES.scaffold ?? {})) {
    const cur = SCAFFOLD_STATUS[k];
    if (cur) SCAFFOLD_STATUS[k] = { ...cur, label: v.label, color: v.color as BadgeColor, short: v.label.length <= 14 ? v.label : cur.short };
  }
}

/** Label and colour of a built-in status (after any Admin changes). */
export function builtInStatus(module: WorkflowModule, key: string, fallback: { label: string; color: BadgeColor | string }) {
  return STATUS_OVERRIDES[module]?.[key] ?? fallback;
}

// ---- Plant & Equipment -------------------------------------------------------
export const ASSET_CATEGORY: Record<string, { label: string; short: string; prestart: string }> = {
  mobile_plant: { label: 'Mobile Plant', short: 'Plant', prestart: 'Mobile plant pre-start' },
  vehicle: { label: 'Vehicles', short: 'Vehicle', prestart: 'Vehicle pre-start' },
  ladder: { label: 'Ladders', short: 'Ladder', prestart: 'Ladder pre-use check' },
  electrical: { label: 'Electrical', short: 'Electrical', prestart: 'Electrical pre-use check' },
};
export const ASSET_CATEGORIES = ['mobile_plant', 'vehicle', 'ladder', 'electrical'] as const;
/** Default compliance items for a new asset, by category. */
export const COMPLIANCE_DEFAULTS: Record<string, { kind: string; label: string }[]> = {
  mobile_plant: [{ kind: 'service', label: 'Service' }, { kind: 'inspection', label: 'Annual inspection' }],
  vehicle: [{ kind: 'registration', label: 'Registration' }, { kind: 'service', label: 'Service' }],
  ladder: [{ kind: 'inspection', label: '3-monthly inspection' }],
  electrical: [{ kind: 'test_tag', label: 'Test and tag' }, { kind: 'rcd_test', label: 'RCD trip test' }],
};
export const SERVICE_KIND: Record<string, string> = { service: 'Service', repair: 'Repair', inspection: 'Inspection', test_tag: 'Test and tag' };

/** Traffic light for a due or expiry date: valid, expiring within `soon` days, or expired. */
export function dueLight(date: string | null | undefined, soon = 30, today = perthToday()): { key: 'valid' | 'soon' | 'expired' | 'none'; label: string; color: BadgeColor } {
  if (!date) return { key: 'none', label: 'No date', color: 'slate' };
  if (date < today) return { key: 'expired', label: 'Expired', color: 'red' };
  if (date <= addDays(today, soon)) return { key: 'soon', label: 'Expiring soon', color: 'amber' };
  return { key: 'valid', label: 'Valid', color: 'green' };
}
