import {
  Car, CheckSquare, ClipboardCheck, Clock, Construction, FileText, GraduationCap, LayoutTemplate, ListChecks, Search, ShieldAlert, ShieldCheck, Target, Truck, Users, type LucideIcon,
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
  /** the single orange call to action (BCS: one accent per screen) */
  accent?: boolean;
}

/** Every tile an Admin can put on Home. */
export const TILES: QuickAction[] = [
  { key: 'log_event', label: 'Log Safety Event', description: 'Incident, near miss or hazard', to: '/safety?new=1', icon: ShieldAlert, module: 'safety_event', min: 2, accent: true },
  { key: 'scaffolds', label: 'Scaffolds', description: 'Status, inspect, tag defects', to: '/scaffolds', icon: Construction, module: 'scaffold' },
  { key: 'prestart', label: 'Vehicle Pre-Start', description: 'Pick your vehicle and check it', to: '/vehicles', icon: Truck, module: 'plant_prestart', min: 2 },
  { key: 'take5', label: 'Take 5', description: 'Step-back risk check', to: '/risk?new=1', icon: ShieldCheck, module: 'risk_assessment', min: 2 },
  { key: 'new_dfr', label: 'New Daily Field Report', description: 'Crew, hours, plant & progress', to: '/dfr?new=1', icon: FileText, module: 'daily_field_report', min: 2 },
  { key: 'timesheet', label: 'New Timesheet', description: 'Hours worked', to: '/timesheets?new=1', icon: Clock, module: 'timesheet', min: 2 },
  { key: 'leadership', label: 'Field Leadership', description: 'Toolbox talk, safety walk, CCV', to: '/leadership?new=1', icon: Target, module: 'field_leadership', min: 2 },
  { key: 'audit', label: 'Start Audit', description: 'Site inspection', to: '/audits?new=1', icon: ClipboardCheck, module: 'audit', min: 2 },
  { key: 'approvals', label: 'Approvals', description: 'Waiting for your decision', to: '/approvals', icon: CheckSquare, module: 'approvals' },
  { key: 'actions', label: 'My Actions', description: 'Actions assigned to you', to: '/actions', icon: ListChecks, module: 'action' },
  { key: 'investigations', label: 'Investigations', description: 'Open and in review', to: '/investigations', icon: Search, module: 'investigation' },
  { key: 'vehicles', label: 'Vehicles & Plant', description: 'Register and status', to: '/vehicles', icon: Car, module: 'vehicle' },
  { key: 'training', label: 'My Licences', description: 'Tickets, licences & inductions', to: '/training', icon: GraduationCap, module: 'training' },
  { key: 'crew', label: 'My Team', description: 'People and licences on your projects', to: '/people', icon: Users, module: 'people' },
  { key: 'template', label: 'New Template', description: 'Checklist or form', to: '/admin/templates?new=1', icon: LayoutTemplate, roles: ['admin', 'hset'] },
];

/** Built-in Home tiles per role (used until an Admin sets their own). */
export const DEFAULT_TILES: Record<AppRole, string[]> = {
  admin: ['log_event', 'scaffolds', 'approvals', 'leadership', 'prestart', 'template'],
  hset: ['log_event', 'scaffolds', 'approvals', 'leadership', 'audit', 'prestart'],
  project_manager: ['log_event', 'scaffolds', 'leadership', 'approvals', 'prestart', 'crew'],
  supervisor: ['log_event', 'scaffolds', 'leadership', 'approvals', 'prestart', 'crew'],
  worker: ['log_event', 'scaffolds', 'prestart', 'take5', 'new_dfr', 'training'],
};

export interface TileAccess {
  modules: AppModule[];
  level: (m: ModuleKey) => AccessLevel;
  moduleLabel: (m: ModuleKey) => string;
}

/** Tiles one person sees: the role's list (Admin's or built-in), minus modules they can't use. */
export function quickActionsFor(role: AppRole, settings: Pick<AppSettings, 'home_tiles'>, access: TileAccess): QuickAction[] {
  const keys = settings.home_tiles?.[role]?.length ? settings.home_tiles[role]! : DEFAULT_TILES[role];
  return keys
    .map((k) => TILES.find((t) => t.key === k))
    .filter((t): t is QuickAction => !!t)
    .filter((t) => {
      if (t.roles && !t.roles.includes(role)) return false;
      if (!t.module) return true;
      const m = access.modules.find((x) => x.key === t.module);
      return (m?.enabled ?? true) && access.level(t.module) >= (t.min ?? 1);
    });
}

/** BCS: Graphite tiles, one Signal Orange call to action with Graphite text. */
export const tileClass = (t: QuickAction) =>
  t.accent ? 'bg-hivis-500 text-steel-900 hover:bg-hivis-400' : 'bg-steel-900 text-white hover:bg-steel-700';
