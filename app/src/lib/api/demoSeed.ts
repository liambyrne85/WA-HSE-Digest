import type {
  AppSettings, AuditEntry, Investigation, LeadershipTarget, ProjectMember, Vehicle, RecordApproval, RecordEvent, RecordLink, RecordRow, WorkflowModule, FormTemplate, FormTemplateVersion, Invitation, JobRole, JobRoleRate, LookupList, LookupValue,
  Notification, Organization, Profile, Project, TemplateSchema, WorkerTicket, WorkflowPipeline, WorkflowRule,
  Scaffold, ScaffoldChecklist, ScaffoldDefect, ScaffoldInspection, Action, TagPrint,
  AppModule, AccessProfile, AccessLevel, AppRole, CustomField, ModuleKey,
  AssetService, AssetCategory, ComplianceItem, WellbeingCheckin, WellbeingResource, FormTemplate as FT,
} from '../types';
import { STARTER_CHECKLIST } from '../scaffoldLogic';
import OPS_TEMPLATES from './opsTemplates.json';
import SAFETY_TEMPLATES from './safetyTemplates.json';
import { buildDevSeed, type DevDemoDb } from './devDemoSeed';
import { buildCheckinSeed, buildSurveySeed, type SurveyDemoDb } from './wellbeingDemoSeed';

export interface DemoDb {
  organizations: Organization[];
  profiles: Profile[];
  invitations: Invitation[];
  jobRoles: JobRole[];
  rates: JobRoleRate[];
  projects: Project[];
  lookupLists: LookupList[];
  lookupValues: LookupValue[];
  templates: FormTemplate[];
  versions: FormTemplateVersion[];
  pipelines: WorkflowPipeline[];
  rules: WorkflowRule[];
  tickets: WorkerTicket[];
  notifications: (Notification & { user_id: string })[];
  records: RecordRow[];
  approvals: RecordApproval[];
  events: RecordEvent[];
  counters: Partial<Record<WorkflowModule, number>>;
  /** TK5 / HAZ / INC numbers per day, keyed PREFIX-YYYYMMDD */
  dailyCounters?: Record<string, number>;
  recordLinks?: RecordLink[];
  settings: AppSettings;
  members: ProjectMember[];
  audit: AuditEntry[];
  vehicles: Vehicle[];
  investigations: Investigation[];
  targets: LeadershipTarget[];
  invCounter: number;
  scaffolds: Scaffold[];
  scaffoldInspections: ScaffoldInspection[];
  scaffoldDefects: ScaffoldDefect[];
  scaffoldChecklists: ScaffoldChecklist[];
  scaffoldCounters: Record<string, number>;
  siCounter: number;
  sdCounter: number;
  actions: Action[];
  actCounter: number;
  tagPrints: TagPrint[];
  modules: AppModule[];
  accessProfiles: AccessProfile[];
  customFields: CustomField[];
  /** scheduled rule runs already fired: rule|record|key */
  ruleRuns?: string[];
  assetServices: AssetService[];
  checkins: WellbeingCheckin[];
  wellbeingSurvey: SurveyDemoDb;
  wellbeingResources: WellbeingResource[];
  dev: DevDemoDb;
}

const now = new Date().toISOString();
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

export const ORG_INTERNAL = 'org-internal';
export const ORG_ACME = 'org-acme';
export const ORG_BRAVO = 'org-bravo';

const org = (id: string, name: string, type: Organization['type'], extra: Partial<Organization> = {}): Organization => ({
  id, name, type, abn: null, contact_name: null, contact_email: null, contact_phone: null,
  is_active: true, notes: null, created_at: now, ...extra,
});

const jr = (id: string, name: string, classification: string, applies_to: JobRole['applies_to']): JobRole => ({
  id, name, classification, description: null, applies_to, is_active: true,
});

const person = (id: string, full_name: string, email: string, role: Profile['role'], organization_id: string,
  job_role_id: string | null, extra: Partial<Profile> = {}): Profile => ({
  id, full_name, email, role, organization_id, job_role_id, phone: null, employee_number: null,
  emergency_contact_name: null, emergency_contact_phone: null, start_date: null, is_scaffold_inspector: false,
  is_active: true, created_at: now, ...extra,
});
const vehicle = (id: string, fleet_number: string, rego: string | null, vehicle_type: string, project_id: string | null,
  operator_id: string | null, extra: Partial<Vehicle> = {}): Vehicle => ({
  id, category: 'vehicle', compliance: [], make_model: null, serial_number: null,
  fleet_number, rego, vehicle_type, project_id, operator_id, is_active: true, daily_prestart_required: true, status: 'in_service',
  out_of_service_reason: null, out_of_service_at: null, out_of_service_record_id: null, notes: null, archived_at: null, created_at: '2026-01-05T00:00:00.000Z', ...extra,
});
const member = (id: string, profile_id: string, project_id: string, is_primary: boolean, start = '2026-02-02', end: string | null = null): ProjectMember => ({
  id, profile_id, project_id, is_primary, start_date: start, end_date: end, created_at: now,
});

const due = (items: [string, string, number][]): ComplianceItem[] =>
  items.map(([kind, label, n]) => ({ kind, label, due_date: day(n), last_done: null }));
const svc = (id: string, vehicle_id: string, kind: AssetService['kind'], n: number, provider: string | null, notes: string, result: AssetService['result'] = null): AssetService => ({
  id, vehicle_id, kind, service_date: day(n), next_due: null, result, provider, reference: null, notes, files: [], created_by: 'u-admin', created_at: now,
});
const res = (id: string, kind: WellbeingResource['kind'], title: string, summary: string, extra: Partial<WellbeingResource> = {}): WellbeingResource => ({
  id, kind, title, summary, phone: null, url: null, file_path: null, month: null, starts_at: null, location: null, dial_in: null,
  is_crisis: false, sort_order: 100, archived_at: null, created_at: now, ...extra,
});
const monthStart = (n: number) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const monthName = (n: number) => new Date(`${monthStart(n)}T00:00:00Z`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const at = (n: number, hhmm: string) => new Date(`${day(n)}T${hhmm}:00+08:00`).toISOString();
export type { AssetCategory };

const lv = (list_key: string, labels: string[], codes?: (string | null)[]): LookupValue[] =>
  labels.map((label, i) => ({
    id: `lv-${list_key}-${i}`, list_key, label, code: codes?.[i] ?? null, sort_order: i + 1, is_active: true,
  }));

export const STARTER_TEMPLATES: { name: string; description: string; category: FormTemplate['category']; schema: TemplateSchema }[] = [
  {
    name: 'Daily Plant Pre-Start – Earthmoving',
    description: 'Operator pre-start for excavators, loaders and dozers.',
    category: 'plant_prestart',
    schema: {
      settings: { requireProject: true, requireSignOff: true },
      sections: [
        { id: 's-details', title: 'Plant Details', questions: [
          { id: 'q-plant', label: 'Plant category', type: 'dropdown', required: true, lookupKey: 'plant_categories' },
          { id: 'q-fleet', label: 'Fleet / asset number', type: 'text', required: true },
          { id: 'q-hours', label: 'Hour meter reading', type: 'number', required: true, unit: 'hrs' },
        ] },
        { id: 's-walk', title: 'Walk-around Inspection', questions: [
          { id: 'q-fluids', label: 'Engine oil, coolant & hydraulic levels OK', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-leaks', label: 'No visible leaks or damaged hoses', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-tracks', label: 'Tracks / tyres & undercarriage condition', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-glass', label: 'Windows, mirrors & cameras clean and undamaged', type: 'pass_fail_na', required: true },
        ] },
        { id: 's-cab', title: 'In-Cab & Safety Systems', questions: [
          { id: 'q-seatbelt', label: 'Seatbelt functional', type: 'pass_fail_na', required: true, critical: true },
          { id: 'q-alarm', label: 'Reversing alarm & beacon operational', type: 'pass_fail_na', required: true, critical: true },
          { id: 'q-brakes', label: 'Service & park brakes tested', type: 'pass_fail_na', required: true, critical: true },
          { id: 'q-fire', label: 'Fire extinguisher present and tagged', type: 'yes_no', required: true },
        ] },
        { id: 's-sign', title: 'Operator Sign-off', questions: [
          { id: 'q-fit', label: 'I am fit for work and the plant is safe to operate', type: 'yes_no', required: true },
          { id: 'q-sig', label: 'Operator signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
  {
    name: 'Site Safety Walk Audit',
    description: 'Weekly supervisor site inspection.',
    category: 'audit',
    schema: {
      settings: { requireProject: true, requireSignOff: true },
      sections: [
        { id: 's-house', title: 'Housekeeping & Access', questions: [
          { id: 'q-access', label: 'Access/egress routes clear', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-house', label: 'Housekeeping acceptable', type: 'pass_fail_na', required: true },
        ] },
        { id: 's-plant', title: 'Plant & Traffic', questions: [
          { id: 'q-tmp', label: 'Traffic management plan implemented', type: 'pass_fail_na', required: true },
          { id: 'q-excl', label: 'Exclusion zones established around operating plant', type: 'pass_fail_na', required: true, critical: true },
        ] },
        { id: 's-close', title: 'Close-out', questions: [
          { id: 'q-notes', label: 'General observations', type: 'text', required: false, multiline: true },
          { id: 'q-photo', label: 'Site overview photo', type: 'photo', required: true },
          { id: 'q-sig', label: 'Auditor signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
  {
    name: 'Take 5 / Step Back Risk Assessment',
    description: 'Personal task risk assessment before starting work.',
    category: 'risk_assessment',
    schema: {
      settings: { requireProject: true, requireSignOff: true },
      sections: [
        { id: 's-task', title: 'The Task', questions: [
          { id: 'q-task', label: 'Describe the task', type: 'text', required: true, multiline: true },
          { id: 'q-hazcat', label: 'Main hazard category', type: 'dropdown', required: true, lookupKey: 'hazard_categories' },
        ] },
        { id: 's-check', title: 'Step Back', questions: [
          { id: 'q-swms', label: 'I have read and understood the SWMS / JSEA', type: 'yes_no', required: true },
          { id: 'q-ppe', label: 'I have the correct PPE', type: 'yes_no', required: true },
          { id: 'q-controls', label: 'Controls are in place for all hazards', type: 'yes_no', required: true, critical: true },
          { id: 'q-risk', label: 'Residual risk score (1–25)', type: 'number', required: true, min: 1, max: 25 },
        ] },
        { id: 's-sign', title: 'Sign-off', questions: [
          { id: 'q-sig', label: 'Worker signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
  {
    name: 'Safety Event Report',
    description: 'Initial notification of an incident, near miss or hazard.',
    category: 'safety_event',
    schema: {
      settings: { requireProject: true, requireSignOff: false },
      sections: [
        { id: 's-what', title: 'What Happened', questions: [
          { id: 'q-when', label: 'Date and time of the incident', type: 'datetime', required: true, fieldKey: 'record_date' },
          { id: 'q-type', label: 'Event type', type: 'dropdown', required: true, lookupKey: 'event_types' },
          { id: 'q-sev', label: 'Severity', type: 'dropdown', required: true, lookupKey: 'severity_levels' },
          { id: 'q-desc', label: 'Description', type: 'text', required: true, multiline: true },
          { id: 'q-photo', label: 'Photo of the scene', type: 'photo', required: false },
        ] },
        { id: 's-immediate', title: 'Immediate Actions', questions: [
          { id: 'q-made-safe', label: 'Area made safe', type: 'yes_no', required: true },
          { id: 'q-actions', label: 'Immediate actions taken', type: 'text', required: true, multiline: true },
        ] },
      ],
    },
  },
];

STARTER_TEMPLATES.push(
  {
    name: 'Daily Field Report',
    description: 'Shift report: crew, hours, plant, progress and issues.',
    category: 'daily_field_report',
    schema: {
      settings: { requireProject: true, requireSignOff: true },
      sections: [
        { id: 's-shift', title: 'Shift', questions: [
          { id: 'q-shift', label: 'Shift', type: 'dropdown', required: true, options: ['Day', 'Night'] },
          { id: 'q-weather', label: 'Weather', type: 'dropdown', required: true, options: ['Fine', 'Hot (over 35°C)', 'Wet', 'Windy', 'Storm / lightning'] },
        ] },
        { id: 's-crew', title: 'Crew & Hours', questions: [
          { id: 'q-crew', label: 'Crew on site', type: 'table', required: true, columns: [
            { id: 'name', label: 'Name', type: 'text' }, { id: 'role', label: 'Role', type: 'text' }, { id: 'hours', label: 'Hours', type: 'number' }] },
        ] },
        { id: 's-plant', title: 'Plant & Equipment', questions: [
          { id: 'q-plant', label: 'Plant used', type: 'table', required: false, columns: [
            { id: 'plant', label: 'Plant / fleet no.', type: 'text' }, { id: 'plant_hours', label: 'Hours', type: 'number' }] },
        ] },
        { id: 's-progress', title: 'Progress', questions: [
          { id: 'q-work', label: 'Work completed', type: 'text', required: true, multiline: true },
          { id: 'q-delays', label: 'Delays or issues', type: 'text', required: false, multiline: true },
          { id: 'q-photos', label: 'Progress photos', type: 'photo', required: false },
        ] },
        { id: 's-sign', title: 'Safety & Sign-off', questions: [
          { id: 'q-incidents', label: 'Were there any incidents or near misses this shift?', type: 'yes_no', required: true, helpText: 'If yes, also log a Safety Event.' },
          { id: 'q-sig', label: 'Supervisor signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
  {
    name: 'Weekly Timesheet',
    description: 'Hours worked by each person for the week.',
    category: 'timesheet',
    schema: {
      settings: { requireProject: true, requireSignOff: true },
      sections: [
        { id: 's-week', title: 'Week', questions: [
          { id: 'q-week', label: 'Week ending', type: 'text', required: true, helpText: 'e.g. Sunday 15 November' },
        ] },
        { id: 's-hours', title: 'Hours', questions: [
          { id: 'q-hours', label: 'Hours worked', type: 'table', required: true, columns: [
            { id: 'name', label: 'Worker', type: 'text' }, { id: 'day', label: 'Day', type: 'text' }, { id: 'hours', label: 'Hours', type: 'number' }] },
        ] },
        { id: 's-sign', title: 'Sign-off', questions: [
          { id: 'q-sig', label: 'Supervisor signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
);

STARTER_TEMPLATES.push(
  {
    name: 'Vehicle Pre-Start',
    description: 'Daily pre-start for utes, trucks and HIABs on the vehicle register.',
    category: 'plant_prestart',
    schema: {
      settings: { requireProject: true, requireVehicle: true, requireSignOff: false },
      sections: [
        { id: 's-v-details', title: 'Vehicle', questions: [
          { id: 'q-v-odo', label: 'Odometer / hour meter', type: 'number', required: true, unit: 'km' },
        ] },
        { id: 's-v-walk', title: 'Walk-around', questions: [
          { id: 'q-v-tyres', label: 'Tyres and wheel nuts OK', type: 'pass_fail_na', required: true, critical: true, photoOnFail: true },
          { id: 'q-v-lights', label: 'Lights, indicators and beacon working', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-v-fluids', label: 'Oil, coolant and fluids OK, no leaks', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-v-body', label: 'Body, mirrors and windscreen undamaged', type: 'pass_fail_na', required: true, photoOnFail: true },
          { id: 'q-v-load', label: 'Load restraint (straps, chains, gates) OK', type: 'pass_fail_na', required: true, critical: true, photoOnFail: true },
        ] },
        { id: 's-v-cab', title: 'In the cab', questions: [
          { id: 'q-v-brakes', label: 'Service and park brakes work', type: 'pass_fail_na', required: true, critical: true },
          { id: 'q-v-belts', label: 'Seatbelts work', type: 'pass_fail_na', required: true, critical: true },
          { id: 'q-v-horn', label: 'Horn and reversing alarm work', type: 'pass_fail_na', required: true },
          { id: 'q-v-kit', label: 'First aid kit and fire extinguisher present', type: 'pass_fail_na', required: true },
          { id: 'q-v-hiab', label: 'HIAB / crane checks done (if fitted)', type: 'pass_fail_na', required: true },
        ] },
        { id: 's-v-sign', title: 'Driver', questions: [
          { id: 'q-v-fit', label: 'I am fit to drive and the vehicle is safe to use', type: 'yes_no', required: true, critical: true },
          { id: 'q-v-sig', label: 'Driver signature', type: 'signature', required: true },
        ] },
      ],
    },
  },
  {
    name: 'Field Leadership',
    description: 'Leader in the field: site walks, safety conversations, toolbox talks.',
    category: 'field_leadership',
    schema: {
      settings: { requireProject: true, requireSignOff: false },
      sections: [
        { id: 's-fl', title: 'Field leadership', questions: [
          { id: 'q-fl-date', label: 'Date', type: 'date', required: true, fieldKey: 'record_date' },
          { id: 'q-fl-type', label: 'Activity type', type: 'dropdown', required: true, lookupKey: 'leadership_activities', fieldKey: 'activity_type' },
          { id: 'q-fl-obs', label: 'Observations', type: 'text', required: true, multiline: true },
          { id: 'q-fl-photos', label: 'Photos', type: 'photo', required: false },
        ] },
        { id: 's-fl-checks', title: 'What did you see?', questions: [
          { id: 'q-fl-ppe', label: 'Everyone in the area wearing the right PPE?', type: 'yes_no', required: false },
          { id: 'q-fl-zones', label: 'Exclusion zones and barricades in place?', type: 'yes_no', required: false },
          { id: 'q-fl-tags', label: 'Scaff tags current and displayed at access points?', type: 'yes_no', required: false },
          { id: 'q-fl-height', label: 'Tools and materials secured at height (tethers, toeboards)?', type: 'yes_no', required: false },
          { id: 'q-fl-house', label: 'Housekeeping OK and access ways clear?', type: 'yes_no', required: false },
          { id: 'q-fl-permits', label: 'Permits, JHAs and Take 5s done and on site?', type: 'yes_no', required: false },
        ] },
      ],
    },
  },
);

// Ops platform forms (scripts/gen-ops-templates.mjs writes the same set into the database).
type OpsTemplate = { name: string; replaces?: string; description: string; category: FT['category']; schema: TemplateSchema | null; schemaPatch?: Partial<TemplateSchema> };
for (const t of OPS_TEMPLATES as unknown as OpsTemplate[]) {
  const ex = STARTER_TEMPLATES.find((x) => x.name === (t.replaces ?? t.name) && x.category === t.category);
  if (ex && t.replaces) {
    ex.name = t.name;
    ex.description = t.description;
    ex.schema = t.schema ? structuredClone(t.schema) : { ...ex.schema, ...(t.schemaPatch as TemplateSchema), sections: ex.schema.sections };
  } else if (!ex && t.schema) {
    STARTER_TEMPLATES.push({ name: t.name, description: t.description, category: t.category, schema: structuredClone(t.schema) });
  }
}

// Linked safety tools (scripts/gen-safety-templates.mjs publishes the same versions in the database).
for (const t of SAFETY_TEMPLATES as unknown as { name: string; category: FT['category']; schema: TemplateSchema }[]) {
  const ex = STARTER_TEMPLATES.find((x) => x.name === t.name && x.category === t.category);
  if (ex) ex.schema = structuredClone(t.schema);
}

/** Same list, names and order as the app_modules seed in *_customise.sql (with the Ops names). */
export const SEED_MODULES: AppModule[] = ([
  ['safety_event', 'Incidents', 'Incidents, near misses and hazards'],
  ['investigation', 'Investigations', 'Incident investigations and review'],
  ['action', 'Actions', 'Corrective actions with close-out evidence'],
  ['audit', 'Inspections', 'Site and workplace inspections'],
  ['field_leadership', 'Field Leadership', 'Safety walks and critical control verifications (CCVs)'],
  ['risk_assessment', 'Risk Assessments', 'Take 5s, JHAs and risk assessments'],
  ['daily_field_report', 'Daily Work Log', 'Shift, crew, plant, task progress and delays'],
  ['timesheet', 'Timesheets', 'Hours worked'],
  ['plant_prestart', 'Pre-Starts', 'Plant and vehicle pre-start checks'],
  ['vehicle', 'Plant & Equipment', 'Mobile plant, vehicles, ladders and electrical equipment'],
  ['scaffold', 'Scaffolding', 'Scaffold register, handovers, inspections and tags'],
  ['training', 'Training & Competency', 'Tickets, licences, inductions and VOCs'],
  ['people', 'People', 'People directory and teams'],
  ['projects', 'Projects & Sites', 'Projects and sites'],
  ['approvals', 'Approvals', 'Approval steps waiting for a decision'],
  ['wellbeing', 'Wellbeing', 'Fit-for-work check-ins, support and resources'],
  ['development', 'Development', 'Leadership pathways, courses and completions'],
] as [ModuleKey, string, string][]).map(([key, label, description], i) => ({ key, label, description, enabled: true, show_in_menu: true, sort_order: (i + 1) * 10 }));

/** Mirrors role_default_level() in *_ops_platform.sql. */
export const seedLevel = (role: AppRole, m: ModuleKey): AccessLevel =>
  role === 'admin' || role === 'hset' ? 4
    : role === 'project_manager' || role === 'supervisor' ? (m === 'vehicle' || m === 'projects' ? 4 : 3)
    : m === 'investigation' || m === 'approvals' ? 0
    : m === 'vehicle' || m === 'projects' || m === 'people' ? 1 : 2;
const SAFETY_FULL: ModuleKey[] = ['safety_event', 'investigation', 'action', 'audit', 'field_leadership', 'risk_assessment', 'approvals', 'training', 'wellbeing', 'vehicle', 'projects'];
const SEED_PROFILES: AccessProfile[] = ([['hset', 'HSET'], ['project_manager', 'Manager'], ['supervisor', 'Supervisor'], ['worker', 'User']] as [AppRole, string][])
  .map(([role, label]) => ({ id: `ap-${role}`, name: `Default – ${label}`, description: `Starting access for everyone with the ${label} role`, base_role: role,
    levels: Object.fromEntries(SEED_MODULES.map((m) => [m.key, seedLevel(role, m.key)])), archived_at: null }));

export function buildDemoSeed(): DemoDb {
  const jobRoles = [
    jr('jr-scaf', 'Scaffolder', 'Trade', ['internal', 'contractor']),
    jr('jr-rig', 'Rigger', 'Trade', ['internal', 'contractor']),
    jr('jr-dog', 'Dogger', 'Trade', ['internal', 'contractor']),
    jr('jr-crane', 'Crane Operator', 'Trade', ['internal', 'contractor']),
    jr('jr-lab', 'Labourer', 'Level 1', ['internal', 'contractor']),
    jr('jr-lh', 'Leading Hand', 'Level 4', ['internal', 'contractor']),
    jr('jr-sup', 'Supervisor', 'Supervision', ['internal', 'contractor']),
    jr('jr-op', 'Plant Operator', 'Level 3', ['internal', 'contractor']),
    jr('jr-pm', 'Project Manager', 'Management', ['internal', 'contractor']),
    jr('jr-hset', 'HSE Manager', 'HSE', ['internal']),
    jr('jr-dir', 'Director', 'Management', ['internal']),
  ];
  const rateTable: Record<string, [number, number]> = {
    'jr-scaf': [62, 105], 'jr-rig': [64, 108], 'jr-dog': [58, 98], 'jr-crane': [70, 118], 'jr-lab': [45, 78], 'jr-lh': [66, 112], 'jr-sup': [85, 145],
    'jr-op': [58, 98], 'jr-pm': [110, 185], 'jr-hset': [80, 140], 'jr-dir': [140, 220],
  };

  const templates: FormTemplate[] = [];
  const versions: FormTemplateVersion[] = [];
  STARTER_TEMPLATES.forEach((t, i) => {
    const id = `tpl-${i + 1}`;
    const vid = `tplv-${i + 1}-1`;
    templates.push({
      id, name: t.name, description: t.description, category: t.category, status: 'published',
      draft_schema: structuredClone(t.schema), has_unpublished_changes: false, current_version: 1,
      current_version_id: vid, available_to_contractors: true, created_at: now, updated_at: now,
    });
    versions.push({
      id: vid, template_id: id, version: 1, name: t.name, category: t.category,
      schema: structuredClone(t.schema), change_note: 'Initial starter template', published_by: 'u-admin', published_at: now,
    });
  });

  return {
    organizations: [
      org(ORG_INTERNAL, 'BCS', 'internal', { abn: '12 345 678 901', contact_email: 'hset@accesssite.example' }),
      org(ORG_ACME, 'Acme Scaffolding Pty Ltd', 'contractor', { abn: '98 765 432 100', contact_name: 'Alice Nguyen', contact_email: 'alice@acme.example', contact_phone: '0412 555 101' }),
      org(ORG_BRAVO, 'Bravo Access Services', 'contractor', { contact_name: 'Ben Hughes', contact_email: 'ben@bravo.example', contact_phone: '0412 555 202' }),
    ],
    profiles: [
      // Org chart: Director → Managers → Supervisors → Users.
      person('u-admin', 'Sam Carter', 'sam.carter@accesssite.example', 'admin', ORG_INTERNAL, 'jr-dir', { phone: '0400 111 222', employee_number: 'E-1001', start_date: '2019-07-01' }),
      person('u-hset', 'Priya Shah', 'priya.shah@accesssite.example', 'project_manager', ORG_INTERNAL, 'jr-hset', { phone: '0400 111 333', employee_number: 'E-1002', start_date: '2021-02-15', manager_id: 'u-admin', access_profile_id: 'ap-hse-manager' }),
      person('u-pm', 'Daniel Kerr', 'daniel.kerr@accesssite.example', 'project_manager', ORG_INTERNAL, 'jr-pm', { phone: '0400 222 111', employee_number: 'E-1010', start_date: '2020-03-02', manager_id: 'u-admin' }),
      person('u-sup', 'Mia Thompson', 'mia.thompson@accesssite.example', 'project_manager', ORG_INTERNAL, 'jr-sup', { phone: '0400 222 333', employee_number: 'E-1051', start_date: '2022-08-08', is_scaffold_inspector: true, manager_id: 'u-pm' }),
      person('u-sup2', 'Luke Byrne', 'luke.byrne@accesssite.example', 'project_manager', ORG_INTERNAL, 'jr-sup', { phone: '0400 222 444', employee_number: 'E-1052', start_date: '2023-05-01', manager_id: 'u-pm' }),
      person('u-emp', 'Jordan Reid', 'jordan.reid@accesssite.example', 'worker', ORG_INTERNAL, 'jr-scaf', { phone: '0400 333 444', employee_number: 'E-1040', start_date: '2023-01-16', emergency_contact_name: 'Kim Reid', emergency_contact_phone: '0400 999 000', is_scaffold_inspector: true, manager_id: 'u-sup' }),
      person('u-emp2', 'Tom Walsh', 'tom.walsh@accesssite.example', 'worker', ORG_INTERNAL, 'jr-lab', { employee_number: 'E-1077', start_date: '2025-09-01', manager_id: 'u-sup2' }),
      person('u-emp3', 'Ella Martin', 'ella.martin@accesssite.example', 'worker', ORG_INTERNAL, 'jr-rig', { phone: '0400 333 555', employee_number: 'E-1081', start_date: '2024-04-08', manager_id: 'u-sup' }),
      person('u-emp4', 'Noah Singh', 'noah.singh@accesssite.example', 'worker', ORG_INTERNAL, 'jr-dog', { employee_number: 'E-1083', start_date: '2025-02-10', manager_id: 'u-sup' }),
      person('u-emp5', 'Grace Wilson', 'grace.wilson@accesssite.example', 'worker', ORG_INTERNAL, 'jr-crane', { phone: '0400 333 666', employee_number: 'E-1085', start_date: '2024-11-04', manager_id: 'u-sup2' }),
      person('u-emp6', 'Liam O\'Connor', 'liam.oconnor@accesssite.example', 'worker', ORG_INTERNAL, 'jr-scaf', { employee_number: 'E-1090', start_date: '2025-06-16', manager_id: 'u-sup' }),
      person('u-acme1', 'Alice Nguyen', 'alice@acme.example', 'project_manager', ORG_ACME, 'jr-sup', { phone: '0412 555 101', manager_id: 'u-pm' }),
      person('u-acme2', 'Ravi Patel', 'ravi@acme.example', 'worker', ORG_ACME, 'jr-scaf', { manager_id: 'u-acme1' }),
      person('u-bravo1', 'Ben Hughes', 'ben@bravo.example', 'project_manager', ORG_BRAVO, 'jr-sup', { phone: '0412 555 202', manager_id: 'u-pm' }),
      person('u-bravo2', 'Kate Lin', 'kate@bravo.example', 'worker', ORG_BRAVO, 'jr-scaf', { manager_id: 'u-bravo1' }),
      person('u-pending', 'Casey Morgan', 'casey.morgan@gmail.example', 'worker', ORG_INTERNAL, null, { is_active: false }),
    ],
    invitations: [],
    jobRoles,
    rates: Object.entries(rateTable).map(([job_role_id, [cost_rate, charge_rate]]) => ({ job_role_id, cost_rate, charge_rate, currency: 'AUD' })),
    projects: [
      { id: 'p-1', code: 'PHW', name: 'Port Hedland Wharf Upgrade', client_name: 'Pilbara Ports', site_location: 'Port Hedland, WA', status: 'active', is_active: true, start_date: '2026-02-01', end_date: '2027-06-30', description: 'Access scaffolding and hung scaffolds under the wharf deck.', created_at: now, organization_ids: [ORG_ACME, ORG_BRAVO] },
      { id: 'p-2', code: 'KGP', name: 'Karratha Gas Plant Shutdown', client_name: 'North West Energy', site_location: 'Karratha, WA', status: 'active', is_active: true, start_date: '2026-09-15', end_date: '2026-12-20', description: 'Shutdown access to tanks and pipe racks.', created_at: now, organization_ids: [ORG_ACME], scaffold_inspection_days: 7 },
      { id: 'p-3', code: 'EQT', name: 'Elizabeth Quay Tower Facade', client_name: 'Swan Developments', site_location: 'Kwinana, WA', status: 'planning', is_active: true, start_date: '2027-01-10', end_date: null, description: null, created_at: now, organization_ids: [] },
      { id: 'p-4', code: 'BNH', name: 'Bunbury Harbour Conveyor', client_name: 'South West Ports', site_location: 'Bunbury, WA', status: 'completed', is_active: false, start_date: '2025-03-01', end_date: '2026-04-30', description: null, created_at: now, organization_ids: [] },
    ],
    lookupLists: [
      { key: 'event_types', name: 'Safety Event Types', description: 'Classification of safety events and incidents', visible_to_contractors: true, is_system: true },
      { key: 'severity_levels', name: 'Severity Levels', description: 'Actual / potential severity ratings', visible_to_contractors: true, is_system: true },
      { key: 'plant_categories', name: 'Plant Categories', description: 'Plant & equipment classes for pre-starts', visible_to_contractors: true, is_system: true },
      { key: 'hazard_categories', name: 'Hazard Categories', description: 'Used in risk assessments and hazard reports', visible_to_contractors: true, is_system: true },
      { key: 'ticket_types', name: 'Tickets & Licences', description: 'High-risk work licences, inductions, training', visible_to_contractors: true, is_system: true },
      { key: 'cost_codes', name: 'Cost Codes', description: 'Commercial cost codes (internal only)', visible_to_contractors: false, is_system: true },
      { key: 'vehicle_types', name: 'Vehicle Types', description: 'Types used in the vehicle register', visible_to_contractors: true, is_system: true },
      { key: 'wellbeing_areas', name: 'Wellbeing survey work areas', description: 'Areas people choose in the monthly wellbeing survey. Results only show for an area with 5 or more responses.', visible_to_contractors: true, is_system: true },
      { key: 'critical_risks', name: 'Critical Risks', description: 'BCS critical risks BCS-CR-01 to 08', visible_to_contractors: true, is_system: true },
      { key: 'leadership_activities', name: 'Field Leadership Activities', description: 'Activity types for field leadership records', visible_to_contractors: true, is_system: true },
    ],
    lookupValues: [
      ...lv('event_types', ['Near Miss', 'First Aid Injury', 'Medical Treatment Injury', 'Lost Time Injury', 'Property / Plant Damage', 'Vehicle / Plant Incident', 'Environmental Incident', 'Hazard Report', 'Positive Observation'], ['NM', 'FAI', 'MTI', 'LTI', 'PD', 'VPI', 'ENV', 'HAZ', 'OBS'])
        .map((v, i) => ({ ...v, metadata: { category: ['near_miss', 'injury', 'injury', 'injury', 'property_damage', 'vehicle_plant', 'environmental', 'hazard', 'observation'][i] } })),
      ...lv('vehicle_types', ['Ute', 'Light Vehicle', 'Truck', 'HIAB Truck', 'Trailer', 'Bus', 'Forklift', 'EWP']),
      ...lv('leadership_activities', ['Critical control verification (CCV)', 'Site safety walk', 'Safety interaction / conversation', 'Toolbox talk', 'Pre-start meeting', 'Scaffold inspection observation', 'Critical risk control verification', 'Audit']),
      ...lv('critical_risks', ['Falls from Height', 'Temporary Structural Collapse', 'Dropped or Uncontrolled Objects', 'Electricity', 'Vehicles and Mobile Plant', 'Confined Spaces', 'Heat Illness', 'Isolation and Unexpected Plant Start-up'], ['BCS-CR-01', 'BCS-CR-02', 'BCS-CR-03', 'BCS-CR-04', 'BCS-CR-05', 'BCS-CR-06', 'BCS-CR-07', 'BCS-CR-08']),
      ...lv('wellbeing_areas', ['Field and site crews', 'Workshop and yard', 'Office and support']),
      ...lv('severity_levels', ['Low', 'Medium', 'High', 'Critical'], ['L', 'M', 'H', 'C']),
      ...lv('plant_categories', ['Excavator', 'Wheel Loader', 'Dozer', 'Grader', 'Roller / Compactor', 'Water Cart', 'Light Vehicle', 'Elevating Work Platform', 'Crane'], ['EX', 'WL', 'DZ', 'GR', 'RC', 'WC', 'LV', 'EWP', 'CR']),
      ...lv('hazard_categories', ['Working at Heights', 'Mobile Plant Interaction', 'Excavation / Trenching', 'Underground Services', 'Manual Handling', 'Heat Stress / Fatigue', 'Confined Space', 'Electrical']),
      ...lv('ticket_types', ['HRW – Scaffolding', 'Construction Induction (White Card)', 'First Aid (HLTAID011)', 'Working at Heights', 'Confined Space Entry', 'HRW – Forklift (LF)', 'HRW – Boom Type EWP (WP)', 'HRW – Dogging (DG)', 'HRW – Rigging', 'Site Induction', 'Driver Licence', 'HRW – Crane',
        'VOC – Scaffolding', 'VOC – Rigging', 'VOC – Dogging', 'VOC – Crane', 'VOC – Mobile Plant', 'VOC – Boom Type EWP'],
        ['SC', 'WC', 'FA', 'WAH', 'CSE', 'LF', 'WP', 'DG', 'RG', 'SI', 'DL', 'CR', 'VOC-SC', 'VOC-RG', 'VOC-DG', 'VOC-CR', 'VOC-MP', 'VOC-WP']).map((v) => (
          v.label === 'HRW – Scaffolding' || v.label === 'HRW – Rigging' ? { ...v, metadata: { classes: ['Basic', 'Intermediate', 'Advanced'] } }
          : v.label === 'Driver Licence' ? { ...v, metadata: { classes: ['C', 'LR', 'MR', 'HR', 'HC', 'MC'] } }
          : v.label === 'HRW – Crane' ? { ...v, metadata: { classes: ['C2', 'C6', 'C1', 'C0', 'CN', 'CV', 'CB', 'CT', 'CS', 'CD', 'CP'] } } : v)),
      ...lv('cost_codes', ['Labour – Direct', 'Plant – Owned', 'Plant – Hired', 'Materials', 'Subcontractors', 'Preliminaries'], ['1000', '2000', '2100', '3000', '4000', '5000']),
    ],
    templates,
    versions,
    pipelines: [
      { module: 'safety_event', statuses: [
        { key: 'draft', label: 'Draft', color: 'slate', is_terminal: false },
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'under_investigation', label: 'Under Investigation', color: 'amber', is_terminal: false },
        { key: 'actions_open', label: 'Actions Open', color: 'orange', is_terminal: false },
        { key: 'closed', label: 'Closed', color: 'green', is_terminal: true },
      ] },
      { module: 'daily_field_report', statuses: [
        { key: 'draft', label: 'Draft', color: 'slate', is_terminal: false },
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'approved', label: 'Approved', color: 'green', is_terminal: true },
        { key: 'rejected', label: 'Returned', color: 'red', is_terminal: false },
      ] },
      { module: 'plant_prestart', statuses: [
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'defect_reported', label: 'Defect Reported', color: 'red', is_terminal: false },
        { key: 'cleared', label: 'Cleared for Use', color: 'green', is_terminal: true },
      ] },
      { module: 'audit', statuses: [
        { key: 'scheduled', label: 'Scheduled', color: 'slate', is_terminal: false },
        { key: 'in_progress', label: 'In Progress', color: 'amber', is_terminal: false },
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'closed', label: 'Closed', color: 'green', is_terminal: true },
      ] },
      { module: 'risk_assessment', statuses: [
        { key: 'draft', label: 'Draft', color: 'slate', is_terminal: false },
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'approved', label: 'Approved', color: 'green', is_terminal: true },
      ] },
      { module: 'timesheet', statuses: [
        { key: 'draft', label: 'Draft', color: 'slate', is_terminal: false },
        { key: 'submitted', label: 'Submitted', color: 'blue', is_terminal: false },
        { key: 'approved', label: 'Approved', color: 'green', is_terminal: true },
        { key: 'rejected', label: 'Returned', color: 'red', is_terminal: false },
      ] },
      { module: 'field_leadership', statuses: [
        { key: 'submitted', label: 'Completed', color: 'green', is_terminal: true },
      ] },
      { module: 'training', locked: true, statuses: [
        { key: 'current', label: 'Current', color: 'green', is_terminal: false },
        { key: 'expiring', label: 'Expiring', color: 'amber', is_terminal: false },
        { key: 'expired', label: 'Expired', color: 'red', is_terminal: true },
      ] },
      { module: 'investigation', locked: true, statuses: [
        { key: 'open', label: 'Open', color: 'red', is_terminal: false },
        { key: 'in_progress', label: 'In progress', color: 'amber', is_terminal: false },
        { key: 'review', label: 'In review', color: 'blue', is_terminal: false },
        { key: 'closed', label: 'Closed', color: 'green', is_terminal: true },
      ] },
      { module: 'action', locked: true, statuses: [
        { key: 'open', label: 'Open', color: 'blue', is_terminal: false },
        { key: 'closed', label: 'Closed', color: 'green', is_terminal: true },
        { key: 'cancelled', label: 'Cancelled', color: 'slate', is_terminal: true },
      ] },
      { module: 'vehicle', locked: true, statuses: [
        { key: 'in_service', label: 'In service', color: 'green', is_terminal: false },
        { key: 'out_of_service', label: 'Out of service', color: 'red', is_terminal: false },
      ] },
      { module: 'scaffold', locked: true, statuses: [
        { key: 'safe', label: 'Safe for Use', color: 'green', is_terminal: false },
        { key: 'restricted', label: 'Restricted Use', color: 'amber', is_terminal: false },
        { key: 'unsafe', label: 'Unsafe – Do Not Use', color: 'red', is_terminal: false },
        { key: 'dismantled', label: 'Dismantled', color: 'slate', is_terminal: true },
      ] },
    ],
    rules: [
      { id: 'rule-1', name: 'High severity safety event alert', description: 'Escalate any High or Critical event to leaders immediately.', module: 'safety_event', trigger_event: 'field_condition', trigger_config: { field: 'severity', operator: 'in', value: 'High,Critical' }, approval_chain: [{ step: 1, role: 'admin', sla_hours: 4 }], actions: [{ type: 'in_app', recipients: ['role:admin', 'module_full'], message: 'High severity safety event logged' }, { type: 'email', recipients: ['role:admin', 'module_full'], message: 'A High/Critical safety event requires review within 4 hours.' }], is_enabled: true, priority: 10, updated_at: now },
      { id: 'rule-2', name: 'Daily Work Log to line manager', description: 'The supervisor\'s manager approves each Daily Work Log.', module: 'daily_field_report', trigger_event: 'status_changed', trigger_config: { to_status: 'submitted' }, approval_chain: [{ step: 1, role: 'project_manager', approver: 'line_manager', sla_hours: 24 }], actions: [{ type: 'in_app', recipients: ['manager'], message: 'A Daily Work Log needs your approval' }], is_enabled: true, priority: 50, updated_at: now },
      { id: 'rule-3', name: 'Plant defect reported', description: 'Notify leaders when a pre-start records a defect.', module: 'plant_prestart', trigger_event: 'status_changed', trigger_config: { to_status: 'defect_reported' }, approval_chain: [], actions: [{ type: 'in_app', recipients: ['role:admin', 'module_full'], message: 'Plant defect reported on pre-start — tag out until cleared' }, { type: 'email', recipients: ['role:admin', 'module_full'] }], is_enabled: true, priority: 20, updated_at: now },
      { id: 'rule-5', name: 'Timesheet to line manager', description: 'Each person\'s manager approves their timesheet before payroll.', module: 'timesheet', trigger_event: 'status_changed', trigger_config: { to_status: 'submitted' }, approval_chain: [{ step: 1, role: 'project_manager', approver: 'line_manager', sla_hours: 48 }], actions: [{ type: 'in_app', recipients: ['manager'], message: 'A timesheet needs your approval' }], is_enabled: true, priority: 50, updated_at: now },
      { id: 'rule-6', name: 'Plant compliance due', description: 'Registration, service, inspection and test and tag dates due in the next 14 days.', module: 'vehicle', trigger_event: 'due_soon', trigger_config: { applies_to: 'compliance', days: 14 }, approval_chain: [], actions: [{ type: 'in_app', recipients: ['module_full', 'role:admin'], message: '{compliance} for {fleet_number} is due on {due_date}' }], is_enabled: true, priority: 60, updated_at: now },
      { id: 'rule-4', name: 'Ticket expiring in 30 days', description: 'Remind the worker (and leaders) before a licence or ticket expires.', module: 'training', trigger_event: 'ticket_expiring', trigger_config: { days_before: 30 }, approval_chain: [], actions: [{ type: 'in_app', recipients: ['submitter', 'manager', 'module_full'], message: 'A ticket or licence expires within 30 days' }], is_enabled: false, priority: 100, updated_at: now },
    ],
    tickets: [
      { id: 't-1', profile_id: 'u-emp', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Scaffolding', licence_class: 'Advanced', ticket_number: 'SA0051234', issuer: 'WorkSafe WA', issued_on: '2021-05-04', expires_on: '2031-05-04', verified_at: now, created_at: now },
      { id: 't-2', profile_id: 'u-emp', organization_id: ORG_INTERNAL, ticket_type: 'First Aid (HLTAID011)', licence_class: null, ticket_number: 'FA-90211', issuer: 'St John WA', issued_on: '2023-12-01', expires_on: day(18), verified_at: null, created_at: now },
      { id: 't-3', profile_id: 'u-emp', organization_id: ORG_INTERNAL, ticket_type: 'Construction Induction (White Card)', licence_class: null, ticket_number: 'WC-448812', issuer: 'WorkSafe WA', issued_on: '2019-03-04', expires_on: null, verified_at: now, created_at: now },
      { id: 't-4', profile_id: 'u-sup', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Scaffolding', licence_class: 'Intermediate', ticket_number: 'SI0042210', issuer: 'WorkSafe WA', issued_on: '2021-11-02', expires_on: day(-3), verified_at: now, created_at: now },
      { id: 't-5', profile_id: 'u-acme2', organization_id: ORG_ACME, ticket_type: 'HRW – Scaffolding', licence_class: 'Basic', ticket_number: 'SB0099120', issuer: 'WorkSafe WA', issued_on: '2021-12-01', expires_on: day(20), verified_at: null, created_at: now },
      { id: 't-6', profile_id: 'u-acme1', organization_id: ORG_ACME, ticket_type: 'First Aid (HLTAID011)', licence_class: null, ticket_number: 'FA-12001', issuer: 'St John WA', issued_on: '2025-01-01', expires_on: day(400), verified_at: now, created_at: now },
      { id: 't-7', profile_id: 'u-bravo2', organization_id: ORG_BRAVO, ticket_type: 'Construction Induction (White Card)', licence_class: null, ticket_number: 'WC-77310', issuer: 'WorkSafe WA', issued_on: '2024-02-02', expires_on: null, verified_at: null, created_at: now },
      { id: 't-8', profile_id: 'u-tom', organization_id: ORG_INTERNAL, ticket_type: 'Driver Licence', licence_class: 'MR', ticket_number: '7712345', issuer: 'Department of Transport', issued_on: '2018-04-01', expires_on: day(9), verified_at: null, created_at: now },
      { id: 't-9', profile_id: 'u-emp', organization_id: ORG_INTERNAL, ticket_type: 'VOC – Scaffolding', licence_class: null, ticket_number: 'VOC-SC-1040', issuer: 'BCS', issued_on: day(-300), expires_on: day(65), verified_at: now, created_at: now },
      { id: 't-10', profile_id: 'u-emp3', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Rigging', licence_class: 'Intermediate', ticket_number: 'RI0071100', issuer: 'WorkSafe WA', issued_on: '2022-03-01', expires_on: '2027-03-01', verified_at: now, created_at: now },
      { id: 't-11', profile_id: 'u-emp3', organization_id: ORG_INTERNAL, ticket_type: 'VOC – Rigging', licence_class: null, ticket_number: 'VOC-RG-1081', issuer: 'BCS', issued_on: day(-370), expires_on: day(-5), verified_at: now, created_at: now },
      { id: 't-12', profile_id: 'u-emp4', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Dogging (DG)', licence_class: null, ticket_number: 'DG0033911', issuer: 'WorkSafe WA', issued_on: '2024-01-15', expires_on: '2029-01-15', verified_at: now, created_at: now },
      { id: 't-13', profile_id: 'u-emp5', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Crane', licence_class: 'CN', ticket_number: 'CN0012034', issuer: 'WorkSafe WA', issued_on: '2023-06-01', expires_on: '2028-06-01', verified_at: now, created_at: now },
      { id: 't-14', profile_id: 'u-emp5', organization_id: ORG_INTERNAL, ticket_type: 'VOC – Crane', licence_class: null, ticket_number: 'VOC-CR-1085', issuer: 'BCS', issued_on: day(-340), expires_on: day(25), verified_at: null, created_at: now },
      { id: 't-15', profile_id: 'u-emp6', organization_id: ORG_INTERNAL, ticket_type: 'Construction Induction (White Card)', licence_class: null, ticket_number: 'WC-90311', issuer: 'WorkSafe WA', issued_on: '2025-06-01', expires_on: null, verified_at: now, created_at: now },
      { id: 't-16', profile_id: 'u-sup2', organization_id: ORG_INTERNAL, ticket_type: 'HRW – Scaffolding', licence_class: 'Advanced', ticket_number: 'SA0060022', issuer: 'WorkSafe WA', issued_on: '2020-09-01', expires_on: '2030-09-01', verified_at: now, created_at: now },
    ].map((t) => (t.profile_id === 'u-tom' ? { ...t, profile_id: 'u-emp2' } : t)),
    notifications: [
      { id: 'n-1', user_id: 'u-admin', title: 'Licence expired', body: 'Mia Thompson – HRW Scaffolding (Intermediate) expired 3 days ago.', link: '/people/u-sup', read_at: null, created_at: now },
      { id: 'n-2', user_id: 'u-emp', title: 'Ticket expiring soon', body: 'Your First Aid (HLTAID011) expires in 18 days.', link: '/profile', read_at: null, created_at: now },
      { id: 'n-4', user_id: 'u-sup', title: 'Not fit for work', body: 'Noah Singh said they are not fit for work today. Contact them before they start work.', link: '/people/u-emp4', read_at: null, created_at: now },
      { id: 'n-3', user_id: 'u-acme1', title: 'Crew licence expiring', body: 'Ravi Patel – HRW Scaffolding (Basic) expires in 20 days.', link: '/people/u-acme2', read_at: null, created_at: now },
    ],
    members: [
      member('m-1', 'u-pm', 'p-1', true), member('m-2', 'u-pm', 'p-2', false, '2026-09-15'),
      member('m-3', 'u-sup', 'p-1', true),
      member('m-4', 'u-emp', 'p-1', true), member('m-5', 'u-emp', 'p-4', false, '2025-03-01', '2026-04-30'),
      member('m-6', 'u-emp2', 'p-2', true, '2026-09-15'),
      member('m-12', 'u-sup2', 'p-2', true, '2026-09-15'),
      member('m-13', 'u-emp3', 'p-1', true), member('m-14', 'u-emp4', 'p-1', true), member('m-15', 'u-emp6', 'p-1', true),
      member('m-16', 'u-emp5', 'p-2', true, '2026-09-15'),
      member('m-17', 'u-hset', 'p-1', false), member('m-18', 'u-hset', 'p-2', false, '2026-09-15'),
      member('m-7', 'u-acme1', 'p-1', true), member('m-8', 'u-acme1', 'p-2', false, '2026-09-15'),
      member('m-9', 'u-acme2', 'p-1', true),
      member('m-10', 'u-bravo1', 'p-1', true),
      member('m-11', 'u-bravo2', 'p-1', true),
    ],
    audit: [],
    vehicles: [
      vehicle('v-1', 'UTE-01', '1HSE001', 'Ute', 'p-1', 'u-emp', { make_model: 'Toyota HiLux SR 4x4', compliance: due([['registration', 'Registration', 140], ['service', 'Service', 25]]) }),
      vehicle('v-2', 'UTE-02', '1HSE002', 'Ute', 'p-1', 'u-acme2', { make_model: 'Ford Ranger XL', compliance: due([['registration', 'Registration', 12], ['service', 'Service', 60]]) }),
      vehicle('v-3', 'HIAB-03', '1HSE003', 'HIAB Truck', 'p-1', 'u-sup', { make_model: 'Isuzu FVZ with HIAB 288', compliance: due([['registration', 'Registration', 200], ['service', 'Service', -4], ['inspection', 'Crane annual inspection', 45]]) }),
      vehicle('v-4', 'TRK-04', '1HSE004', 'Truck', 'p-2', 'u-emp2', { make_model: 'Hino 500 tray', compliance: due([['registration', 'Registration', 90], ['service', 'Service', 33]]) }),
      vehicle('v-5', 'UTE-05', '1HSE005', 'Ute', 'p-2', null, { make_model: 'Toyota LandCruiser 79', compliance: due([['registration', 'Registration', 300], ['service', 'Service', 75]]) }),
      vehicle('v-6', 'TRL-06', '1TRL006', 'Trailer', 'p-1', null, { daily_prestart_required: false, compliance: due([['registration', 'Registration', 20]]) }),
      vehicle('v-7', 'FL-07', null, 'Forklift', 'p-1', null, { category: 'mobile_plant', is_active: false, compliance: due([['service', 'Service', -40]]) }),
      // Mobile plant
      vehicle('mp-1', 'EWP-11', null, 'EWP', 'p-1', 'u-emp3', { category: 'mobile_plant', make_model: 'Genie Z-45 knuckle boom', serial_number: 'Z45-22-1180', compliance: due([['service', 'Service', 18], ['inspection', 'Annual EWP inspection', 160]]) }),
      vehicle('mp-2', 'TH-12', null, 'Telehandler', 'p-1', 'u-emp4', { category: 'mobile_plant', make_model: 'JCB 540-140 Hi-Viz', serial_number: 'JCB540-77231', compliance: due([['service', 'Service', 6], ['inspection', 'Annual inspection', 95]]) }),
      vehicle('mp-3', 'CR-13', null, 'Crane', 'p-2', 'u-emp5', { category: 'mobile_plant', make_model: 'Franna MAC 25', serial_number: 'MAC25-0418', compliance: due([['service', 'Service', 40], ['inspection', 'Crane annual inspection', -2]]) }),
      vehicle('mp-4', 'FL-14', null, 'Forklift', 'p-2', null, { category: 'mobile_plant', make_model: 'Toyota 8FG25', compliance: due([['service', 'Service', 70]]) }),
      // Ladders
      vehicle('ld-1', 'LAD-21', null, 'Extension ladder', 'p-1', null, { category: 'ladder', make_model: 'Bailey 4.8 m fibreglass, 150 kg', daily_prestart_required: false, compliance: due([['inspection', '3-monthly inspection', 30]]) }),
      vehicle('ld-2', 'LAD-22', null, 'Step ladder', 'p-1', null, { category: 'ladder', make_model: 'Gorilla 1.8 m platform, 150 kg', daily_prestart_required: false, compliance: due([['inspection', '3-monthly inspection', 9]]) }),
      vehicle('ld-3', 'LAD-23', null, 'Step ladder', 'p-2', null, { category: 'ladder', make_model: 'Bailey 2.4 m fibreglass, 150 kg', daily_prestart_required: false, compliance: due([['inspection', '3-monthly inspection', -6]]) }),
      // Electrical
      vehicle('el-1', 'ELEC-31', null, 'Angle grinder', 'p-1', 'u-emp', { category: 'electrical', make_model: 'Makita GA9020 230 mm', serial_number: 'MK-55120', daily_prestart_required: false, compliance: due([['test_tag', 'Test and tag', 52]]) }),
      vehicle('el-2', 'ELEC-32', null, 'Extension lead', 'p-1', null, { category: 'electrical', make_model: '15 m heavy duty lead', daily_prestart_required: false, compliance: due([['test_tag', 'Test and tag', 11]]) }),
      vehicle('el-3', 'ELEC-33', null, 'Portable RCD', 'p-1', null, { category: 'electrical', make_model: 'HPM portable RCD', daily_prestart_required: false, compliance: due([['test_tag', 'Test and tag', 80], ['rcd_test', 'RCD trip test', 3]]) }),
      vehicle('el-4', 'ELEC-34', null, 'Generator', 'p-2', null, { category: 'electrical', make_model: 'Honda EU70is', serial_number: 'EU7-30451', daily_prestart_required: false, compliance: due([['test_tag', 'Test and tag', -10], ['service', 'Service', 60]]) }),
    ],
    investigations: [],
    targets: [
      { profile_id: 'u-sup', period: 'week', target: 3 },
      { profile_id: 'u-pm', period: 'week', target: 2 },
      { profile_id: 'u-acme1', period: 'week', target: 2 },
      { profile_id: 'u-bravo1', period: 'week', target: 2 },
      { profile_id: 'u-hset', period: 'month', target: 12 },
      { profile_id: 'u-sup2', period: 'week', target: 3 },
    ],
    invCounter: 0,
    scaffolds: [],
    scaffoldInspections: [],
    scaffoldDefects: [],
    scaffoldChecklists: [{ id: 'cl-1', version: 1, sections: STARTER_CHECKLIST, change_note: 'Initial checklist', created_at: now }],
    scaffoldCounters: {},
    siCounter: 0,
    sdCounter: 0,
    actions: [],
    actCounter: 0,
    tagPrints: [],
    modules: structuredClone(SEED_MODULES),
    accessProfiles: [
      ...structuredClone(SEED_PROFILES),
      { id: 'ap-hse-manager', name: 'HSE Manager', description: 'Manager with full access to every safety record, action, approval, training record and wellbeing resource', base_role: null,
        levels: Object.fromEntries(SEED_MODULES.map((m) => [m.key, SAFETY_FULL.includes(m.key) ? 4 : 3])), archived_at: null },
      { id: 'ap-leading-hand', name: 'Leading hand', description: 'Worker who also registers scaffolds and runs audits on their project', base_role: null,
        levels: { scaffold: 3, audit: 2, field_leadership: 2, investigation: 1 }, archived_at: null },
    ],
    assetServices: [
      svc('as-1', 'v-1', 'service', -60, 'Pilbara Toyota', 'Major service at 45,000 km.'),
      svc('as-2', 'v-3', 'inspection', -320, 'Lift Safe WA', 'HIAB annual inspection passed.', 'pass'),
      svc('as-3', 'mp-1', 'service', -72, 'Genie service agent', '250-hour service.'),
      svc('as-4', 'mp-3', 'repair', -12, 'Franna Karratha', 'Replaced hoist rope; load tested.'),
      svc('as-5', 'el-1', 'test_tag', -130, 'Spark Test & Tag', 'Passed; tag 22-1180.', 'pass'),
      svc('as-6', 'ld-1', 'inspection', -60, null, 'No damage; label readable.', 'pass'),
    ],
    checkins: buildCheckinSeed(),
    wellbeingSurvey: buildSurveySeed(),
    dev: buildDevSeed(),
    wellbeingResources: [
      res('wr-1', 'support', 'MATES Helpline', 'Free, confidential and open 24 hours a day, 7 days a week. For construction and mining workers and their families. Calls are answered by counsellors who know the industry.', { phone: '1300 642 111', url: 'https://mates.org.au', sort_order: 1 }),
      res('wr-2', 'support', 'Emergency', 'If someone is in immediate danger, call 000.', { phone: '000', is_crisis: true, sort_order: 2 }),
      res('wr-c', 'support', 'MATES in Construction', 'MATES for construction workers and their families.', { url: 'https://construction.mates.org.au/', sort_order: 4 }),
      res('wr-m', 'support', 'MATES in Mining', 'MATES for mining workers and their families.', { url: 'https://mining.mates.org.au/', sort_order: 5 }),
      res('wr-3', 'support', 'Lifeline', 'Crisis support, 24 hours a day.', { phone: '13 11 14', url: 'https://www.lifeline.org.au', is_crisis: true, sort_order: 3 }),
      res('wr-4', 'pack', `Wellbeing pack – ${monthName(0)}`, 'Long rosters, hot nights and broken sleep add up. This month is about getting proper rest on swings and nights, and spotting when a mate is running on empty. Sample pack for the demo.', {
        month: monthStart(0),
        content: {
          main_topic: 'Sleep and shift work',
          intro: 'Long rosters, hot nights and broken sleep add up. This month is about getting proper rest on swings and nights, and spotting when a mate is running on empty. Sample pack for the demo.',
          tips: [
            'Make the donga dark and cool: blackout the window, earplugs in, phone face down.',
            'Keep the same wind-down for 30 minutes before bed, on days and on nights.',
            'On your first night home, nap for 90 minutes, not all day, so you sleep that night.',
          ],
          videos: [
            { title: 'Sleeping well on night shift', source: 'Sleep Health Foundation', url: 'https://www.sleephealthfoundation.org.au', minutes: 6, topic: 'Sleep', captions: true, why: 'Practical set-up for sleeping in the day after nights.' },
            { title: 'How fatigue affects you at work', source: 'Healthdirect', url: 'https://www.healthdirect.gov.au', minutes: 4, topic: 'Fatigue', captions: true, why: 'Why 17 hours awake is like being over the limit.' },
            { title: 'Looking out for a mate', source: 'MATES', url: 'https://mates.org.au', minutes: 8, topic: 'Mental health', captions: true, why: 'What to say when someone seems off, and where to point them.' },
            { title: 'Coming home from a swing', source: 'Head to Health', url: 'https://www.headtohealth.gov.au', minutes: 7, topic: 'FIFO life', captions: false, why: 'Settling back in at home without the first-day blow-up.' },
            { title: 'Small changes for better sleep', source: 'Beyond Blue', url: 'https://www.beyondblue.org.au', minutes: 5, topic: 'Sleep', captions: true, why: 'Caffeine, screens and alcohol: what actually makes a difference.' },
          ],
          extra_support: [{ name: 'Beyond Blue', phone: '1300 22 4636', url: 'https://www.beyondblue.org.au', summary: 'Anxiety and depression support, 24 hours.' }],
          checked_on: day(-3),
        },
      }),
      res('wr-5', 'session', 'Sleep and shift work', 'Practical tips for sleeping well on nights and swings. Dial in from camp or at home on R&R.', {
        starts_at: at(9, '18:30'), location: 'Online', dial_in: 'https://example.com/join', url: 'https://example.com/register', month: monthStart(0),
        content: { mode: 'online', host: 'Sleep Health Foundation', minutes: 60, cost: 'Free', recording: true } }),
      res('wr-7', 'session', 'Money worries on a FIFO wage', 'Budgeting around rosters, and where to get free financial counselling.', {
        starts_at: at(13, '19:00'), location: 'Online', dial_in: 'https://example.com/join-money', month: monthStart(0),
        content: { mode: 'online', host: 'National Debt Helpline', minutes: 45, cost: 'Free', recording: false } }),
      res('wr-6', 'session', 'MATES General Awareness Training', 'One-hour session on spotting when a workmate is struggling and how to help.', {
        starts_at: at(16, '07:00'), location: 'Port Hedland site crib room', month: monthStart(0),
        content: { mode: 'in_person', host: 'MATES', minutes: 60, cost: 'Free', region: 'Pilbara' } }),
      res('wr-8', 'session', 'Dads and kids morning', 'Breakfast and a yarn for FIFO dads home on R&R. Bring the kids.', {
        starts_at: at(20, '09:00'), location: 'Community Centre, Joondalup WA', url: 'https://example.com/dads', month: monthStart(0),
        content: { mode: 'in_person', host: 'Local community group', minutes: 120, cost: 'Free', family_welcome: true, region: 'WA metro' } }),
      res('wr-9', 'pack', `Wellbeing pack – ${monthName(-1)}`, 'Staying cool, drinking enough water and knowing the signs of heat illness. Sample pack for the demo.', {
        month: monthStart(-1),
        content: {
          main_topic: 'Heat and hydration', intro: 'Staying cool, drinking enough water and knowing the signs of heat illness. Sample pack for the demo.',
          tips: ['Drink before you are thirsty: a cup every 15 to 20 minutes in the heat.', 'Check your mates for headaches, cramps and confusion.', 'Do the heavy work early and take your breaks in the shade.'],
          videos: [{ title: 'Heat illness: the warning signs', source: 'Healthdirect', url: 'https://www.healthdirect.gov.au', minutes: 3, topic: 'Heat', captions: true, why: 'Know when to stop and get help.' }],
          checked_on: day(-33),
        },
      }),
    ],
    customFields: [
      { id: 'cf-1', entity: 'person', key: 'shirt_size', label: 'Shirt size', field_type: 'select', options: ['S', 'M', 'L', 'XL', '2XL', '3XL'], lookup_list_key: null,
        required: false, help_text: 'For PPE and uniform orders', self_editable: true, sort_order: 10, archived_at: null },
      { id: 'cf-2', entity: 'vehicle', key: 'fuel_card', label: 'Fuel card number', field_type: 'text', options: [], lookup_list_key: null,
        required: false, help_text: null, self_editable: false, sort_order: 10, archived_at: null },
    ] as CustomField[],
    ruleRuns: [],
    records: [],
    approvals: [],
    events: [],
    counters: {},
    settings: { company_name: 'BCS GRIT', primary_color: '#1b1f24', accent_color: '#ff5f1f', dark_color: '#1b1f24', logo_url: null, scaffold_min_licence: 'Basic',
      home_tiles: {}, action_due_days: 7, investigation_due_days: 14, defect_due_days: 7 },
  };
}
