import {
  AlertTriangle, Car, CheckSquare, ClipboardCheck, Clock, Construction, FileText, GraduationCap, HeartPulse, LayoutTemplate, ListChecks, ListPlus, Search, ShieldAlert, ShieldCheck, Target, Truck, Users, Wrench, type LucideIcon,
} from 'lucide-react';
import type { AccessLevel, AppModule, AppRole, AppSettings, ModuleKey } from '../../lib/types';

export interface QuickAction {
  key: string;
  label: string;
  description: string;
  to: string;
  icon: LucideIcon;
  /** the module it opens and the level needed (tiles that add a record need 2) */
  module?: ModuleKey;
  min?: AccessLevel;
  roles?: AppRole[];
  /** Administrators and people with full Safety access */
  leader?: boolean;
  /** the single orange call to action (BCS: one accent per screen) */
  accent?: boolean;
  /** section colour (Wellbeing is Ocean) */
  tone?: 'coast';
}

/** Every tile an Admin can put on Home. */
export const TILES: QuickAction[] = [
  { key: 'safety_tool', label: 'Safety', description: 'Take 5, report a hazard or an incident', to: '/safety-tool', icon: ShieldCheck, module: 'safety_event', min: 2 },
  { key: 'log_event', label: 'Report an incident or hazard', description: 'Or a CCV, inspection or Take 5', to: '/safety?new=1', icon: ShieldAlert, module: 'safety_event', min: 2, accent: true },
  { key: 'new_prestart', label: 'Start a pre-start', description: 'Plant, vehicle, ladder or electrical', to: '/prestart?new=1', icon: Wrench, module: 'plant_prestart', min: 2 },
  { key: 'raise_action', label: 'Raise an action', description: 'Assign a follow-up to someone', to: '/actions?new=1', icon: ListPlus, module: 'action', min: 2 },
  { key: 'hazard', label: 'Report a hazard', description: 'Something that could hurt someone', to: '/safety-tool/new/hazard', icon: AlertTriangle, module: 'safety_event', min: 2 },
  { key: 'checkin', label: 'Daily fatigue check', description: 'Under a minute, before you start work', to: '/wellbeing', icon: HeartPulse, module: 'wellbeing', min: 2, tone: 'coast' },
  { key: 'scaffolds', label: 'Scaffold register', description: 'Status, inspect, tag defects', to: '/scaffolds', icon: Construction, module: 'scaffold' },
  { key: 'prestart', label: 'Plant register', description: 'Pick an item and check it', to: '/plant', icon: Truck, module: 'plant_prestart', min: 2 },
  { key: 'take5', label: 'Do a Take 5', description: 'Step-back risk check', to: '/safety-tool/new/take5', icon: ShieldCheck, module: 'risk_assessment', min: 2 },
  { key: 'new_dfr', label: 'Start a daily work log', description: 'Crew, tasks, plant and delays', to: '/dfr?new=1', icon: FileText, module: 'daily_field_report', min: 2 },
  { key: 'timesheet', label: 'Fill in a timesheet', description: 'Hours worked', to: '/timesheets?new=1', icon: Clock, module: 'timesheet', min: 2 },
  { key: 'leadership', label: 'Record field leadership', description: 'Toolbox talk, safety walk, CCV', to: '/leadership?new=1', icon: Target, module: 'field_leadership', min: 2 },
  { key: 'audit', label: 'Start an inspection', description: 'Site or workplace inspection', to: '/audits?new=1', icon: ClipboardCheck, module: 'audit', min: 2 },
  { key: 'approvals', label: 'Review approvals', description: 'Waiting for your decision', to: '/approvals', icon: CheckSquare, module: 'approvals' },
  { key: 'actions', label: 'My Actions', description: 'Actions assigned to you', to: '/actions', icon: ListChecks, module: 'action' },
  { key: 'investigations', label: 'Investigations', description: 'Open and in review', to: '/investigations', icon: Search, module: 'investigation' },
  { key: 'vehicles', label: 'Plant & equipment', description: 'Register, compliance and services', to: '/plant', icon: Car, module: 'vehicle' },
  { key: 'training', label: 'My Training', description: 'Tickets, licences and courses', to: '/training', icon: GraduationCap, module: 'training' },
  { key: 'crew', label: 'My Team', description: 'People and licences on your projects', to: '/people', icon: Users, module: 'people' },
  { key: 'template', label: 'Build a form template', description: 'Checklist or form', to: '/admin/templates?new=1', icon: LayoutTemplate, leader: true },
];

/** Built-in tiles per role (used until an Admin sets their own). The first three are the big buttons
 *  at the top of Home; all of them are in the + menu on phones. */
export const DEFAULT_TILES: Record<AppRole, string[]> = {
  admin: ['new_prestart', 'log_event', 'raise_action', 'leadership', 'checkin', 'template'],
  hset: ['new_prestart', 'log_event', 'raise_action', 'leadership', 'audit', 'checkin'],
  project_manager: ['new_prestart', 'log_event', 'raise_action', 'leadership', 'new_dfr', 'checkin'],
  supervisor: ['new_prestart', 'log_event', 'raise_action', 'leadership', 'new_dfr', 'checkin'],
  worker: ['new_prestart', 'log_event', 'take5', 'raise_action', 'checkin', 'training'],
};

export interface TileAccess {
  modules: AppModule[];
  level: (m: ModuleKey) => AccessLevel;
  moduleLabel: (m: ModuleKey) => string;
  isLeader?: boolean;
}

/** Tiles one person sees: the role's list (Admin's or built-in), minus modules they can't use. */
export function quickActionsFor(role: AppRole, settings: Pick<AppSettings, 'home_tiles'>, access: TileAccess): QuickAction[] {
  const keys = settings.home_tiles?.[role]?.length ? settings.home_tiles[role]! : DEFAULT_TILES[role];
  return keys
    .map((k) => TILES.find((t) => t.key === k))
    .filter((t): t is QuickAction => !!t)
    .filter((t) => {
      if (t.roles && !t.roles.includes(role)) return false;
      if (t.leader && !access.isLeader) return false;
      if (!t.module) return true;
      const m = access.modules.find((x) => x.key === t.module);
      return (m?.enabled ?? true) && access.level(t.module) >= (t.min ?? 1);
    });
}

/** BCS: Graphite tiles, one Signal Orange call to action with Graphite text. */
export const tileClass = (t: QuickAction) =>
  t.accent ? 'bg-hivis-500 text-steel-900 hover:bg-hivis-400'
    : t.tone === 'coast' ? 'bg-coast-tide text-white hover:bg-coast-teal'
    : 'bg-steel-900 text-white hover:bg-steel-700';
