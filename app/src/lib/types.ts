// Domain types mirroring supabase/migrations/*.sql

/** The app offers three: worker = User, project_manager = Manager, admin = Administrator.
 *  hset and supervisor remain in the database for older data and map to Manager. */
export type AppRole = 'admin' | 'hset' | 'project_manager' | 'supervisor' | 'worker';
export type OrgType = 'internal' | 'contractor';
export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'completed' | 'closed';
export type TemplateCategory =
  | 'audit' | 'plant_prestart' | 'risk_assessment' | 'safety_event'
  | 'daily_field_report' | 'timesheet' | 'training' | 'field_leadership';
export type TemplateStatus = 'draft' | 'published' | 'archived';
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
/** Form-based modules (records made from templates). */
export type FormModule =
  | 'safety_event' | 'daily_field_report' | 'plant_prestart' | 'audit'
  | 'risk_assessment' | 'timesheet' | 'field_leadership';
export type WorkflowModule = FormModule | 'training' | 'investigation' | 'action' | 'vehicle' | 'scaffold';
export type WorkflowTrigger =
  | 'record_created' | 'status_changed' | 'field_condition' | 'record_overdue' | 'due_soon' | 'ticket_expiring';

// ---- Customisation ----------------------------------------------------------
/** Every switchable module (workflow modules plus menu-only ones). */
export type ModuleKey = WorkflowModule | 'people' | 'projects' | 'approvals' | 'wellbeing' | 'development';
/** 0 no access · 1 view · 2 contribute · 3 manage (own projects) · 4 full (all projects) */
export type AccessLevel = 0 | 1 | 2 | 3 | 4;
export type ModuleLevels = Partial<Record<ModuleKey, AccessLevel>>;

export interface AppModule {
  key: ModuleKey;
  label: string;
  description: string | null;
  enabled: boolean;
  show_in_menu: boolean;
  sort_order: number;
}

export interface AccessProfile {
  id: string;
  name: string;
  description: string | null;
  /** set on the editable default profile for a role */
  base_role: AppRole | null;
  levels: ModuleLevels;
  archived_at: string | null;
}

export type CustomEntity = 'person' | 'project' | 'vehicle' | 'action' | 'investigation' | 'scaffold';
export type CustomFieldType = 'text' | 'long_text' | 'number' | 'date' | 'yes_no' | 'select' | 'multi_select' | 'email' | 'phone' | 'url';
export interface CustomField {
  id: string;
  entity: CustomEntity;
  /** stable code the value is stored under; never changes */
  key: string;
  label: string;
  field_type: CustomFieldType;
  options: string[];
  lookup_list_key: string | null;
  required: boolean;
  help_text: string | null;
  /** people only: the person can fill this in themselves */
  self_editable: boolean;
  sort_order: number;
  archived_at: string | null;
}
export type CustomValues = Record<string, string | number | boolean | string[] | null>;

export interface Organization {
  id: string;
  name: string;
  type: OrgType;
  abn: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export interface JobRole {
  id: string;
  name: string;
  classification: string | null;
  description: string | null;
  applies_to: OrgType[];
  is_active: boolean;
}

export interface JobRoleRate {
  job_role_id: string;
  cost_rate: number | null;
  charge_rate: number | null;
  currency: string;
}

export interface Profile {
  id: string;
  organization_id: string;
  role: AppRole;
  email: string;
  full_name: string;
  phone: string | null;
  job_role_id: string | null;
  employee_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  avatar_path?: string | null;
  start_date: string | null;
  is_scaffold_inspector: boolean;
  is_active: boolean;
  access_profile_id?: string | null;
  access_overrides?: ModuleLevels;
  custom?: CustomValues;
  last_seen_at?: string | null;
  /** direct manager (org chart) */
  manager_id?: string | null;
  created_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  profile_id: string;
  is_primary: boolean;
  start_date: string;
  end_date: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  table_name: string;
  record_id: string;
  action: 'insert' | 'update' | 'delete';
  changed_by: string | null;
  changed_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface Invitation {
  id: string;
  email: string;
  full_name: string | null;
  role: AppRole;
  organization_id: string;
  job_role_id: string | null;
  status: InvitationStatus;
  invited_by: string | null;
  expires_at: string;
  created_at: string;
}

export interface Project {
  id: string;
  code: string | null;
  name: string;
  client_name: string | null;
  site_location: string | null;
  status: ProjectStatus;
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
  description: string | null;
  created_at: string;
  /** periodic scaffold inspection interval in days (default 30) */
  scaffold_inspection_days?: number;
  /** contractor organisations engaged on this project */
  organization_ids?: string[];
  custom?: CustomValues;
}

export interface LookupList {
  key: string;
  name: string;
  description: string | null;
  visible_to_contractors: boolean;
  is_system: boolean;
}

export interface LookupValue {
  id: string;
  list_key: string;
  label: string;
  code: string | null;
  sort_order: number;
  is_active: boolean;
  /** e.g. { classes: ['Basic', 'Intermediate', 'Advanced'] } for licence types */
  metadata?: Record<string, unknown>;
}

// ---- Dynamic forms --------------------------------------------------------
export type QuestionType =
  | 'pass_fail_na' | 'yes_no' | 'text' | 'number' | 'dropdown' | 'photo' | 'signature' | 'table' | 'date' | 'datetime'
  | 'person' | 'asset'
  /** Take 5: tick the critical risks in the task, then answer "are the controls in place?" for each */
  | 'critical_risks';

export interface TableColumn {
  id: string;
  label: string;
  type: 'text' | 'number';
}

export interface Question {
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  helpText?: string;
  /** dropdown */
  options?: string[];
  /** dropdown: pull options from a lookup list instead */
  lookupKey?: string;
  /** number */
  unit?: string;
  min?: number;
  max?: number;
  /** text */
  multiline?: boolean;
  /** pass_fail_na / yes_no: require a photo when answer is Fail / No */
  photoOnFail?: boolean;
  /** yes_no: offer Unsure as well (counts like No: stop and check) */
  allowUnsure?: boolean;
  /** a Fail on this question is a critical defect (feeds workflow rules) */
  critical?: boolean;
  /** table: the columns each row has */
  columns?: TableColumn[];
  /** expose the answer to workflow rules under this name (e.g. severity, total_hours) */
  fieldKey?: string;
  /** person / asset: pick more than one */
  multiple?: boolean;
  /** asset questions: only items in this category */
  assetCategory?: AssetCategory;
}

export interface Section {
  id: string;
  title: string;
  description?: string;
  questions: Question[];
}

export interface TemplateSchema {
  settings?: {
    requireProject?: boolean;
    requireSignOff?: boolean;
    /** status to use when a critical item fails on submit (e.g. defect_reported) */
    criticalFailStatus?: string;
    /** pre-starts: the record must be linked to a vehicle from the register */
    requireVehicle?: boolean;
    /** which kind of form this is, for launchers and registers */
    kind?: FormKind;
    /** pre-starts: the plant category the form is for */
    assetCategory?: AssetCategory;
    /** CCVs: the critical risk code (BCS-CR-01 … 08) */
    criticalRisk?: string;
  };
  sections: Section[];
}

export interface FormTemplate {
  id: string;
  name: string;
  description: string | null;
  category: TemplateCategory;
  status: TemplateStatus;
  draft_schema: TemplateSchema;
  has_unpublished_changes: boolean;
  current_version: number;
  current_version_id: string | null;
  available_to_contractors: boolean;
  updated_at: string;
  created_at: string;
}

export interface FormTemplateVersion {
  id: string;
  template_id: string;
  version: number;
  name: string;
  category: TemplateCategory;
  schema: TemplateSchema;
  change_note: string | null;
  published_by: string | null;
  published_at: string;
}

// ---- Workflow -------------------------------------------------------------
export interface PipelineStatus {
  key: string;
  label: string;
  /** a preset name or a custom #rrggbb colour */
  color: BadgeColor | string;
  is_terminal: boolean;
}

export interface WorkflowPipeline {
  module: WorkflowModule;
  statuses: PipelineStatus[];
  /** built-in statuses: labels and colours can change, keys can't */
  locked?: boolean;
  updated_at?: string;
}

export interface ApprovalStep {
  step: number;
  role: AppRole;
  /** 'line_manager': the step goes to the submitter's direct manager (falls back to the role) */
  approver?: 'role' | 'line_manager';
  job_role_id?: string | null;
  sla_hours?: number | null;
}

export type ActionType = 'in_app' | 'email' | 'sms';
export interface RuleAction {
  type: ActionType;
  /** "role:leader" | "submitter" | "email:someone@x.com" | "user:<uuid>" */
  recipients: string[];
  message?: string;
}

export interface TriggerConfig {
  to_status?: string;
  from_status?: string;
  field?: string;
  operator?: 'eq' | 'neq' | 'in' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'not_empty';
  value?: string;
  after_hours?: number;
  status?: string;
  days_before?: number;
  /** due soon / overdue / expiring: how many days */
  days?: number;
  /** scaffold rules: inspections (default) or open defects; plant rules: compliance dates */
  applies_to?: 'inspections' | 'defects' | 'compliance';
  /** vehicles overdue: hour of the day (WA time) a pre-start should be done by */
  after_hour?: number;
}

export interface WorkflowRule {
  id: string;
  name: string;
  description: string | null;
  module: WorkflowModule;
  trigger_event: WorkflowTrigger;
  trigger_config: TriggerConfig;
  approval_chain: ApprovalStep[];
  actions: RuleAction[];
  is_enabled: boolean;
  priority: number;
  updated_at: string;
}

// ---- Tickets --------------------------------------------------------------
export interface WorkerTicket {
  id: string;
  profile_id: string;
  organization_id: string;
  ticket_type: string;
  ticket_number: string | null;
  issuer: string | null;
  issued_on: string | null;
  expires_on: string | null;
  licence_class?: string | null;
  file_path?: string | null;
  verified_at: string | null;
  archived_at?: string | null;
  created_at: string;
}

export type BadgeColor = 'slate' | 'blue' | 'amber' | 'orange' | 'green' | 'red' | 'purple';

export interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

// ---- Records (field modules) ---------------------------------------------
export interface RecordRow {
  id: string;
  template_version_id: string;
  module: WorkflowModule;
  reference: string | null;
  title: string | null;
  project_id: string | null;
  organization_id: string | null;
  submitted_by: string;
  status: string;
  answers: Record<string, unknown>;
  summary: Record<string, unknown>;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
  last_status_change_at: string;
  /** the day the record is about (incident date, pre-start day …), YYYY-MM-DD */
  record_date: string | null;
  vehicle_id: string | null;
  archived_at?: string | null;
  /** the record this one was raised from (a Take 5 that raised a hazard, a hazard that became an incident) */
  linked_from_id?: string | null;
  linked_from_reference?: string | null;
}

/** A link between two records, either way round. */
export interface RecordLink {
  from_id: string;
  to_id: string;
  from_reference: string | null;
  to_reference: string | null;
  created_at: string;
}

export type FormKind = 'take5' | 'incident' | 'hazard' | 'ccv' | 'inspection' | 'prestart' | 'worklog';
export type AssetCategory = 'mobile_plant' | 'vehicle' | 'ladder' | 'electrical';
export interface ComplianceItem {
  /** registration, service, inspection, test_tag, rcd_test, … */
  kind: string;
  label: string;
  /** YYYY-MM-DD */
  due_date: string | null;
  last_done?: string | null;
}
export interface AssetService {
  id: string;
  vehicle_id: string;
  kind: 'service' | 'repair' | 'inspection' | 'test_tag';
  service_date: string;
  next_due: string | null;
  result: 'pass' | 'fail' | null;
  provider: string | null;
  reference: string | null;
  notes: string | null;
  files: string[];
  created_by: string | null;
  created_at: string;
}

/** Plant & Equipment register (table: vehicles). */
export interface Vehicle {
  id: string;
  category: AssetCategory;
  make_model?: string | null;
  serial_number?: string | null;
  compliance: ComplianceItem[];
  fleet_number: string;
  rego: string | null;
  vehicle_type: string | null;
  project_id: string | null;
  operator_id: string | null;
  is_active: boolean;
  daily_prestart_required: boolean;
  status: 'in_service' | 'out_of_service';
  out_of_service_reason: string | null;
  out_of_service_at: string | null;
  out_of_service_record_id: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  custom?: CustomValues;
}

export type InvestigationStatus = 'open' | 'in_progress' | 'review' | 'closed';
export interface Investigation {
  id: string;
  reference: string | null;
  incident_id: string;
  project_id: string | null;
  organization_id: string | null;
  lead_id: string | null;
  status: InvestigationStatus;
  due_date: string | null;
  findings: string | null;
  root_cause: string | null;
  corrective_actions: string | null;
  /** required to submit for review when no actions are raised */
  no_actions_reason?: string | null;
  submitted_for_review_at?: string | null;
  submitted_for_review_by?: string | null;
  /** reviewer's comment (also the reason when sent back) */
  review_comment?: string | null;
  /** reviewer confirms the actions address the gaps and root causes found */
  actions_confirmed?: boolean;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  opened_at: string;
  closed_at: string | null;
  created_at: string;
  custom?: CustomValues;
}

export interface LeadershipTarget {
  profile_id: string;
  period: 'week' | 'month';
  target: number;
}

export interface RecordApproval {
  id: string;
  submission_id: string;
  rule_id: string | null;
  step: number;
  approver_role: AppRole;
  /** set when the step goes to one person (the submitter's line manager) */
  approver_id?: string | null;
  job_role_id: string | null;
  status: 'waiting' | 'pending' | 'approved' | 'rejected' | 'cancelled';
  due_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  comment: string | null;
  created_at: string;
}

export interface RecordEvent {
  id: string;
  submission_id: string;
  kind: 'created' | 'status' | 'approval_requested' | 'approval' | 'comment';
  from_status: string | null;
  to_status: string | null;
  body: string | null;
  actor: string | null;
  created_at: string;
}

export interface DirectoryEntry {
  id: string;
  full_name: string;
  role: AppRole;
  organization_id: string;
  job_role_id?: string | null;
  is_active?: boolean;
  manager_id?: string | null;
}

export interface AppSettings {
  company_name: string;
  primary_color: string;
  accent_color: string;
  dark_color: string;
  logo_url: string | null;
  /** sender address for emails (on a domain verified with the email service) */
  email_from?: string | null;
  /** web address of the app, used for links in emails */
  app_url?: string | null;
  /** QR pages need a sign-in (otherwise anyone who scans can read them) */
  qr_requires_login?: boolean;
  tag_label_size?: LabelSizeKey;
  tag_custom_width_mm?: number | null;
  tag_custom_height_mm?: number | null;
  /** minimum scaffolding licence class to sign off an inspection */
  scaffold_min_licence?: LicenceClass;
  /** Home screen tiles per role (tile keys, in order); missing role = built-in default */
  home_tiles?: Partial<Record<AppRole, string[]>>;
  /** menu items (paths) an Admin added to the Users' short menu */
  worker_menu?: string[];
  action_due_days?: number;
  investigation_due_days?: number;
  defect_due_days?: number;
}

// ---- Scaffolds (Stage 3) -----------------------------------------------------
export type LicenceClass = 'Basic' | 'Intermediate' | 'Advanced';
export type ScaffoldStatus = 'safe' | 'restricted' | 'unsafe' | 'dismantled';
export type ScaffoldType = 'independent' | 'mobile' | 'hung' | 'cantilever' | 'birdcage' | 'other';
export type DutyClass = 'light' | 'medium' | 'heavy' | 'special';
export type InspectionType = 'handover' | 'periodic' | 'alteration' | 'incident_weather' | 'pre_dismantle';
export type InspectionOutcome = 'safe' | 'restricted' | 'unsafe';
export type ItemResult = 'pass' | 'fail' | 'na';

export interface Scaffold {
  id: string;
  scaffold_number: string | null;
  project_id: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  scaffold_type: ScaffoldType;
  scaffold_type_other: string | null;
  duty_class: DutyClass;
  max_load_kg: number | null;
  height_m: number | null;
  lifts: number | null;
  bays: number | null;
  erected_by_id: string | null;
  erected_by_name: string | null;
  erected_on: string | null;
  photos: string[];
  status: ScaffoldStatus;
  restriction: string | null;
  status_reason: string | null;
  last_inspection_id: string | null;
  last_inspected_at: string | null;
  next_inspection_due: string | null;
  dismantled_on: string | null;
  qr_token: string;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  custom?: CustomValues;
}

export interface ChecklistItem { id: string; label: string; help?: string }
export interface ChecklistSection { id: string; title: string; items: ChecklistItem[] }
export interface ScaffoldChecklist {
  id: string;
  version: number;
  sections: ChecklistSection[];
  change_note: string | null;
  created_at: string;
}

export interface InspectionItemAnswer {
  result?: ItemResult;
  comment?: string;
  photos?: string[];
  /** for a failed item: who fixes it and by when */
  defect_owner_id?: string;
  defect_due?: string;
}

export interface ScaffoldInspection {
  id: string;
  reference: string | null;
  scaffold_id: string;
  project_id: string | null;
  inspection_type: InspectionType;
  checklist_id: string;
  items: Record<string, InspectionItemAnswer>;
  photos: string[];
  outcome: InspectionOutcome;
  restriction: string | null;
  notes: string | null;
  inspector_id: string;
  inspector_name: string | null;
  inspector_licence_class: string | null;
  signature: string;
  signed_at: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  failed_count: number;
  next_due: string | null;
  created_at: string;
}

export type ScaffoldInspectionInput = Pick<ScaffoldInspection, 'id' | 'scaffold_id' | 'inspection_type' | 'checklist_id' | 'items' | 'photos'
  | 'outcome' | 'restriction' | 'notes' | 'signature' | 'signed_at' | 'latitude' | 'longitude' | 'gps_accuracy_m'>;

export interface ScaffoldDefect {
  id: string;
  reference: string | null;
  scaffold_id: string;
  inspection_id: string;
  project_id: string | null;
  item_id: string;
  item_label: string | null;
  section_title: string | null;
  description: string | null;
  photos: string[];
  owner_id: string | null;
  due_date: string | null;
  status: 'open' | 'closed';
  close_photos: string[];
  close_comment: string | null;
  closed_by: string | null;
  closed_at: string | null;
  created_at: string;
}

// ---- Actions (raised on incidents, audits, field leadership and investigations) --
export type ActionStatus = 'open' | 'closed' | 'cancelled';
export type ActionPriority = 'low' | 'medium' | 'high';
export interface Action {
  id: string;
  reference: string | null;
  submission_id: string | null;
  investigation_id: string | null;
  /** raised against a plant item or scaffold */
  vehicle_id?: string | null;
  scaffold_id?: string | null;
  /** form module, 'investigation', 'general', 'vehicle' or 'scaffold' */
  source_module: string | null;
  source_reference: string | null;
  project_id: string | null;
  organization_id: string | null;
  title: string;
  description: string | null;
  priority: ActionPriority;
  assignee_id: string;
  due_date: string;
  status: ActionStatus;
  close_comment: string | null;
  /** photos / files (data: URLs before upload, storage references after) */
  close_evidence: string[];
  closed_by: string | null;
  closed_at: string | null;
  /** reason given when reopened or cancelled */
  status_note: string | null;
  raised_by: string;
  created_at: string;
  updated_at?: string;
  custom?: CustomValues;
}
export type ActionInput = Pick<Action, 'title' | 'description' | 'priority' | 'assignee_id' | 'due_date' | 'custom'>
  & { id?: string; submission_id?: string | null; investigation_id?: string | null;
      /** standalone actions: the project (optional) or the asset it is about */
      project_id?: string | null; vehicle_id?: string | null; scaffold_id?: string | null };
export interface ActionCloseInput { id: string; close_comment: string; close_evidence: string[] }

// ---- Public QR page (Stage 4) ------------------------------------------------
export interface PublicScaffoldView {
  as_of: string;
  company: { name: string; logo_url: string | null };
  scaffold: {
    scaffold_number: string; project_name: string; project_code: string | null; location: string;
    scaffold_type: ScaffoldType; scaffold_type_other: string | null; duty_class: DutyClass; max_load_kg: number | null;
    height_m: number | null; lifts: number | null; bays: number | null; erected_on: string | null;
    status: ScaffoldStatus; live_status: 'safe' | 'restricted' | 'unsafe' | 'overdue' | 'awaiting' | 'dismantled';
    restriction: string | null; status_reason: string | null; next_inspection_due: string | null; last_inspected_at: string | null;
    dismantled_on: string | null; photos: string[]; open_defects: number;
  };
  latest: {
    reference: string; inspection_type: InspectionType; inspector_name: string | null; inspector_licence_class: string | null;
    signed_at: string; next_due: string | null; outcome: InspectionOutcome; restriction: string | null; notes: string | null;
    failed_count: number; photos: string[]; checklist_version: number; sections: ChecklistSection[];
    items: Record<string, { result?: ItemResult; comment?: string; photos?: string[] }>;
  } | null;
  history: { reference: string; inspection_type: InspectionType; signed_at: string; outcome: InspectionOutcome; inspector_name: string | null; failed_count: number }[];
}
export type PublicScaffoldResult = { status: 'ok'; view: PublicScaffoldView } | { status: 'login_required' } | { status: 'not_found' };

export type LabelSizeKey = '100x150' | '4x6' | '62mm' | 'custom';
export interface TagPrint {
  id: string;
  scaffold_id: string;
  inspection_id: string | null;
  label_size: string;
  method: 'pdf' | 'direct';
  printer: string | null;
  copies: number;
  printed_by: string;
  printed_at: string;
}

// ---- Wellbeing ---------------------------------------------------------------
export type FatigueResult = 'green' | 'amber' | 'red';
export type Sleep24 = 'lt5' | '5to7' | '7plus';
export type Sleep48 = 'lt12' | '12plus';
/** Daily fatigue check (D1 to D6). Answers are private to the person; the result is worked out by the database. */
export interface WellbeingCheckin {
  id: string;
  profile_id: string;
  checkin_date: string;
  /** false when the result is red */
  fit_for_work: boolean;
  /** D1 sleep in the last 24 hours */
  sleep_24h: Sleep24 | null;
  /** D2 sleep in the last 48 hours */
  sleep_48h: Sleep48 | null;
  /** D3 Samn-Perelli: 1 fully alert … 7 completely exhausted */
  alertness: number | null;
  /** D4 awake longer by the end of the shift than slept in the last 48 hours */
  awake_longer: boolean | null;
  /** D5 anything else affecting the ability to work safely */
  other_factor: boolean | null;
  /** D6 amber or red only: up to 3 */
  causes: string[];
  result: FatigueResult;
  /** earlier quick check-in (before the fatigue check) */
  fatigue?: number | null;
  workload?: number | null;
  mood?: number | null;
  sleep_hours?: number | null;
  note: string | null;
  project_id: string | null;
  created_at: string;
}
export type WellbeingCheckinInput = Pick<WellbeingCheckin, 'sleep_24h' | 'sleep_48h' | 'alertness' | 'awake_longer' | 'other_factor' | 'causes'>;

/** Monthly wellbeing survey (M1 to M11). Anonymous: no name is sent with the answers. */
export interface WellbeingSurveyInput {
  /** M1: a work area, or null for "Prefer not to say" */
  area: string | null;
  work_patterns: string[];
  /** M3 a to j: 1 strongly disagree … 5 strongly agree */
  m3: number[];
  harms: string[];
  /** M5, M6: 1 never … 5 almost always */
  stress: number;
  drained: number;
  /** M7: 1 excellent … 5 poor */
  health: number;
  support_areas: string[];
  knows_support: 'yes' | 'not_sure' | 'no';
  one_change: string | null;
  anything_else: string | null;
}
export type Counts = Record<string, number>;
/** Survey results for Admin: counts only, nothing for a group under 5 responses. */
export interface WellbeingSurveyResults {
  month: string;
  total: number;
  /** work areas with 5 or more responses */
  areas: { area: string; responses: number }[];
  /** responses from smaller areas, counted only in the whole-company figures */
  merged: number;
  group: string;
  responses: number;
  hidden: boolean;
  months: { month: string; responses: number }[];
  work_patterns?: Counts;
  m3?: Counts[];
  harms?: Counts;
  stress?: Counts;
  drained?: Counts;
  health?: Counts;
  support_areas?: Counts;
  knows_support?: Counts;
  comments?: string[];
  other?: string[];
}
export interface WellbeingResource {
  id: string;
  kind: 'support' | 'pack' | 'session';
  title: string;
  summary: string | null;
  phone: string | null;
  url: string | null;
  file_path: string | null;
  /** monthly packs: first day of the month */
  month: string | null;
  /** sessions */
  starts_at: string | null;
  location: string | null;
  dial_in: string | null;
  is_crisis: boolean;
  sort_order: number;
  archived_at: string | null;
  created_at: string;
  /** packs: topic, intro, tips, videos; sessions: online or in person, host, cost */
  content?: WellbeingContent;
}
/** Wellbeing information anyone can read (the intranet page): no dial-in links, files or people. */
export interface WellbeingPublic {
  support: { title: string; summary: string | null; phone: string | null; url: string | null; is_crisis: boolean }[];
  pack: { month: string; title: string; summary: string | null; url: string | null; content: WellbeingContent } | null;
  sessions: {
    title: string; summary: string | null; starts_at: string; location: string | null; url: string | null;
    mode: 'online' | 'in_person' | null; host: string | null; minutes: number | null; cost: string | null; region: string | null; family_welcome: boolean | null;
  }[];
}
export interface PackVideo {
  title: string;
  url: string;
  source?: string | null;
  minutes?: number | null;
  topic?: string | null;
  captions?: boolean | null;
  why?: string | null;
}
export interface PackSupport { name: string; phone?: string | null; url?: string | null; summary?: string | null }
export interface WellbeingContent {
  main_topic?: string;
  intro?: string;
  tips?: string[];
  videos?: PackVideo[];
  extra_support?: PackSupport[];
  checked_on?: string | null;
  mode?: 'online' | 'in_person';
  host?: string | null;
  minutes?: number | null;
  cost?: string | null;
  recording?: boolean | null;
  family_welcome?: boolean | null;
  region?: string | null;
}
/** What the monthly wellbeing agent produces; published with importWellbeingPack. */
export interface PackSessionInput {
  title: string;
  starts_at: string;
  host?: string | null;
  minutes?: number | null;
  cost?: string | null;
  summary?: string | null;
  register_url?: string | null;
  /** online */
  dial_in?: string | null;
  recording?: boolean | null;
  /** in person */
  venue?: string | null;
  suburb?: string | null;
  state?: string | null;
  region?: string | null;
  family_welcome?: boolean | null;
}
export interface WellbeingPackImport {
  month: string;
  title?: string | null;
  main_topic: string;
  intro?: string | null;
  tips?: string[];
  videos?: PackVideo[];
  online_sessions?: PackSessionInput[];
  in_person_sessions?: PackSessionInput[];
  extra_support?: PackSupport[];
  checked_on?: string | null;
}
export interface TeamWellbeingSummary {
  team_size: number;
  /** null when the team is under 5 people (kept private) */
  checked_in_today: number | null;
  checked_in_7_days: number | null;
  /** red results, last 7 days */
  not_fit_7_days: number | null;
  checks_30_days?: number | null;
  amber_30_days?: number | null;
  red_30_days?: number | null;
  /** most common D6 causes, last 30 days */
  top_causes?: string[] | null;
}

// ---- People › Development (leadership pathways; courses are links to an outside provider) ----
export type DevStatus = 'not_started' | 'in_progress' | 'submitted' | 'completed' | 'withdrawn';
export type DevSource = 'self' | 'manager' | 'admin';
export type DevRequirement = 'core' | 'elective';
export type DevLevel = 'introductory' | 'intermediate' | 'advanced';

export interface DevTier {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
}
export interface DevFocusArea {
  id: string;
  name: string;
  sort_order: number;
}
export interface DevCourse {
  id: string;
  title: string;
  provider: string;
  external_url: string;
  focus_area_id: string | null;
  level: DevLevel | null;
  est_hours_min: number | null;
  est_hours_max: number | null;
  is_diploma: boolean;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export interface DevPathwayCourse {
  id: string;
  tier_id: string;
  course_id: string;
  requirement: DevRequirement;
  sort_order: number;
  archived_at: string | null;
}
export interface DevCatalogue {
  tiers: DevTier[];
  focusAreas: DevFocusArea[];
  courses: DevCourse[];
  pathway: DevPathwayCourse[];
}
export interface DevEnrolment {
  id: string;
  profile_id: string;
  course_id: string;
  source: DevSource;
  assigned_by: string | null;
  pathway_tier_id: string | null;
  pathway_assignment_id: string | null;
  due_date: string | null;
  note_from_assigner: string | null;
  status: DevStatus;
  started_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  certificate_url: string | null;
  certificate_file: string | null;
  evidence_note: string | null;
  verified_by: string | null;
  verified_at: string | null;
  withdrawn_at: string | null;
  created_at: string;
  updated_at: string;
}
export type DevEventKind = 'created' | 'status_changed' | 'due_date_changed' | 'cert_submitted' | 'verified' | 'rejected' | 'withdrawn';
export interface DevEnrolmentEvent {
  id: string;
  enrolment_id: string;
  event: DevEventKind;
  from_value: string | null;
  to_value: string | null;
  comment: string | null;
  actor_id: string | null;
  created_at: string;
}
export interface DevPathwayAssignment {
  id: string;
  profile_id: string;
  tier_id: string;
  assigned_by: string | null;
  due_date: string | null;
  note: string | null;
  courses_added: number;
  created_at: string;
}
export interface DevAssignResult {
  created: number;
  skipped: number;
}
