import {
  AlertTriangle, Blocks, BookOpen, Briefcase, CheckSquare, ClipboardCheck, Clock, Construction, FileText, GraduationCap, HardHat, HeartPulse, Home,
  KeyRound, LayoutGrid, LayoutTemplate, ListChecks, MapPin, Network, Palette, Search, Settings, ShieldAlert, ShieldCheck, SlidersHorizontal, Target,
  Truck, User, Users, Workflow, Wrench, TrendingUp, type LucideIcon,
} from 'lucide-react';
import type { AccessLevel, AppModule, AppRole, ModuleKey } from '../../lib/types';

export type NavGroup = 'main' | 'safety' | 'plant' | 'people' | 'work' | 'wellbeing' | 'settings' | 'account';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
  /** shown when the person has at least `min` (default 1) in this module and it's switched on */
  module?: ModuleKey;
  min?: AccessLevel;
  /** for items that aren't modules (settings pages, home, profile) */
  roles?: AppRole[];
  /** Administrators and people with full Safety access (HSE Manager) */
  leader?: boolean;
  /** label override per role tier, used while the module keeps its built-in name */
  labelFor?: Partial<Record<AppRole, string>>;
  /** keeps the built-in label even when the module is renamed (sub-views of one module) */
  fixedLabel?: boolean;
}

export const GROUPS: Record<NavGroup, { label: string; icon: LucideIcon }> = {
  main: { label: '', icon: Home },
  safety: { label: 'Safety', icon: ShieldAlert },
  plant: { label: 'Plant & Equipment', icon: Truck },
  people: { label: 'People', icon: Users },
  work: { label: 'Work Execution', icon: Briefcase },
  wellbeing: { label: 'Wellbeing', icon: HeartPulse },
  settings: { label: 'Settings', icon: Settings },
  account: { label: '', icon: User },
};
export const GROUP_ORDER: NavGroup[] = ['main', 'safety', 'plant', 'people', 'work', 'wellbeing', 'settings', 'account'];

const ALL: AppRole[] = ['admin', 'hset', 'project_manager', 'supervisor', 'worker'];

export const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, roles: ALL, group: 'main' },
  { to: '/actions', label: 'Actions', icon: ListChecks, module: 'action', group: 'main' },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, module: 'approvals', group: 'main' },

  { to: '/safety', label: 'Safety Hub', icon: LayoutGrid, module: 'safety_event', group: 'safety', fixedLabel: true },
  { to: '/incidents', label: 'Incidents', icon: ShieldAlert, module: 'safety_event', group: 'safety' },
  { to: '/hazards', label: 'Hazards', icon: AlertTriangle, module: 'safety_event', group: 'safety', fixedLabel: true },
  { to: '/investigations', label: 'Investigations', icon: Search, module: 'investigation', group: 'safety' },
  { to: '/leadership', label: 'Field Leadership', icon: Target, module: 'field_leadership', group: 'safety' },
  { to: '/audits', label: 'Inspections', icon: ClipboardCheck, module: 'audit', group: 'safety' },
  { to: '/risk', label: 'Risk Assessments', icon: ShieldCheck, module: 'risk_assessment', group: 'safety' },

  { to: '/plant', label: 'Plant & Equipment', icon: Truck, module: 'vehicle', group: 'plant', fixedLabel: true },
  { to: '/prestart', label: 'Pre-Starts', icon: Wrench, module: 'plant_prestart', group: 'plant' },
  { to: '/scaffolds', label: 'Scaffolding', icon: Construction, module: 'scaffold', group: 'plant' },

  { to: '/people', label: 'Directory', icon: Users, module: 'people', group: 'people', fixedLabel: true, labelFor: { project_manager: 'My Team', supervisor: 'My Team', hset: 'My Team' } },
  { to: '/people/org', label: 'Org Chart', icon: Network, roles: ALL, group: 'people' },
  { to: '/training', label: 'Training & Competency', icon: GraduationCap, module: 'training', group: 'people', labelFor: { worker: 'My Training' } },
  { to: '/development', label: 'Development', icon: TrendingUp, module: 'development', group: 'people' },
  { to: '/people/access', label: 'Access Control', icon: KeyRound, roles: ['admin'], group: 'people' },

  { to: '/projects', label: 'Projects & Sites', icon: MapPin, module: 'projects', group: 'work' },
  { to: '/dfr', label: 'Daily Work Log', icon: FileText, module: 'daily_field_report', group: 'work' },
  { to: '/timesheets', label: 'Timesheets', icon: Clock, module: 'timesheet', group: 'work' },

  { to: '/wellbeing', label: 'Wellbeing', icon: HeartPulse, module: 'wellbeing', group: 'wellbeing' },

  { to: '/admin/customise', label: 'Customise App', icon: Blocks, roles: ['admin'], group: 'settings' },
  { to: '/admin/templates', label: 'Form Templates', icon: LayoutTemplate, leader: true, group: 'settings' },
  { to: '/admin/workflow', label: 'Workflow Settings', icon: Workflow, leader: true, group: 'settings' },
  { to: '/admin/scaffolds', label: 'Scaffold Settings', icon: SlidersHorizontal, roles: ['admin'], group: 'settings' },
  { to: '/admin/branding', label: 'Brand & Email', icon: Palette, roles: ['admin'], group: 'settings' },
  { to: '/wellbeing/manage', label: 'Wellbeing Resources', icon: BookOpen, module: 'wellbeing', min: 4, group: 'settings' },

  { to: '/profile', label: 'My Profile', icon: HardHat, roles: ALL, group: 'account' },
];

export interface NavAccess {
  modules: AppModule[];
  level: (m: ModuleKey) => AccessLevel;
  isLeader?: boolean;
}

export type NavEntry = NavItem & { label: string };

/** The menu for one person: modules they can see (switched on, in the menu), in the Admin's order, with the Admin's names. */
export function navFor(role: AppRole, access: NavAccess): NavEntry[] {
  const mod = (k: ModuleKey) => access.modules.find((m) => m.key === k);
  const order = (n: NavItem) => (n.module ? mod(n.module)?.sort_order ?? 500 : 0);
  return NAV
    .filter((n) => {
      if (n.leader && !access.isLeader) return false;
      if (!n.module) return n.leader || !n.roles || n.roles.includes(role);
      const m = mod(n.module);
      return access.level(n.module) >= (n.min ?? 1) && (m ? m.enabled && (m.show_in_menu || n.group === 'settings') : true);
    })
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (a.n.group === b.n.group && a.n.module && b.n.module && a.n.module !== b.n.module && !a.n.fixedLabel && !b.n.fixedLabel
      ? order(a.n) - order(b.n) : a.i - b.i))
    .map(({ n }) => {
      const custom = n.module && !n.fixedLabel ? mod(n.module)?.label : undefined;
      const renamed = !!custom && custom !== n.label;
      return { ...n, label: renamed ? custom! : n.labelFor?.[role] ?? n.label };
    });
}

/** Menu split into its groups, in menu order. */
export function groupedNav(items: NavEntry[]) {
  return GROUP_ORDER.map((g) => ({ group: g, ...GROUPS[g], items: items.filter((i) => i.group === g) })).filter((x) => x.items.length);
}
