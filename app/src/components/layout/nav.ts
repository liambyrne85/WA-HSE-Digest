import {
  Car, CheckSquare, ListChecks, Construction, SlidersHorizontal, ClipboardCheck, Clock, FileText, GraduationCap, Home, LayoutTemplate, MapPin, Palette, Search, Target,
  ShieldAlert, ShieldCheck, Truck, User, Users, Workflow, Blocks, type LucideIcon,
} from 'lucide-react';
import type { AccessLevel, AppModule, AppRole, ModuleKey } from '../../lib/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** shown when the person has at least level 1 in this module (and it's switched on) */
  module?: ModuleKey;
  /** for items that aren't modules (settings pages, home, profile) */
  roles?: AppRole[];
  section: 'main' | 'modules' | 'admin' | 'account';
  /** label override per role, used while the module keeps its built-in name */
  labelFor?: Partial<Record<AppRole, string>>;
}

const ALL: AppRole[] = ['admin', 'hset', 'project_manager', 'supervisor', 'worker'];
const ADMIN_HSET: AppRole[] = ['admin', 'hset'];

export const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, roles: ALL, section: 'main' },
  { to: '/actions', label: 'Actions', icon: ListChecks, module: 'action', section: 'main' },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, module: 'approvals', section: 'main' },
  { to: '/projects', label: 'Projects & Sites', icon: MapPin, module: 'projects', section: 'main' },
  { to: '/safety', label: 'Safety Events', icon: ShieldAlert, module: 'safety_event', section: 'modules' },
  { to: '/investigations', label: 'Investigations', icon: Search, module: 'investigation', section: 'modules' },
  { to: '/audits', label: 'Audits & Inspections', icon: ClipboardCheck, module: 'audit', section: 'modules' },
  { to: '/leadership', label: 'Field Leadership', icon: Target, module: 'field_leadership', section: 'modules' },
  { to: '/risk', label: 'Risk Assessments', icon: ShieldCheck, module: 'risk_assessment', section: 'modules' },
  { to: '/dfr', label: 'Daily Field Reports', icon: FileText, module: 'daily_field_report', section: 'modules' },
  { to: '/timesheets', label: 'Timesheets', icon: Clock, module: 'timesheet', section: 'modules' },
  { to: '/prestart', label: 'Pre-Starts', icon: Truck, module: 'plant_prestart', section: 'modules' },
  { to: '/vehicles', label: 'Vehicles & Plant', icon: Car, module: 'vehicle', section: 'modules' },
  { to: '/scaffolds', label: 'Scaffolds', icon: Construction, module: 'scaffold', section: 'modules' },
  { to: '/training', label: 'Licences & Tickets', icon: GraduationCap, module: 'training', section: 'modules', labelFor: { worker: 'My Licences' } },
  { to: '/people', label: 'People', icon: Users, module: 'people', section: 'admin', labelFor: { project_manager: 'My Team', supervisor: 'My Team' } },
  { to: '/admin/customise', label: 'Customise App', icon: Blocks, roles: ['admin'], section: 'admin' },
  { to: '/admin/templates', label: 'Form Templates', icon: LayoutTemplate, roles: ADMIN_HSET, section: 'admin' },
  { to: '/admin/workflow', label: 'Workflow Settings', icon: Workflow, roles: ADMIN_HSET, section: 'admin' },
  { to: '/admin/scaffolds', label: 'Scaffold Settings', icon: SlidersHorizontal, roles: ['admin'], section: 'admin' },
  { to: '/admin/branding', label: 'Brand & Email', icon: Palette, roles: ['admin'], section: 'admin' },
  { to: '/profile', label: 'My Profile', icon: User, roles: ALL, section: 'account' },
];

export const SECTION_LABEL: Record<NavItem['section'], string> = {
  main: '',
  modules: 'Field Modules',
  admin: 'People & Settings',
  account: 'Account',
};

export interface NavAccess {
  modules: AppModule[];
  level: (m: ModuleKey) => AccessLevel;
}

/** The menu for one person: modules they can see (switched on, in the menu), in the Admin's order, with the Admin's names. */
export function navFor(role: AppRole, access: NavAccess) {
  const mod = (k: ModuleKey) => access.modules.find((m) => m.key === k);
  const order = (n: NavItem) => (n.module ? mod(n.module)?.sort_order ?? 500 : 0);
  return NAV
    .filter((n) => {
      if (!n.module) return !n.roles || n.roles.includes(role);
      const m = mod(n.module);
      return access.level(n.module) >= 1 && (m ? m.enabled && m.show_in_menu : true);
    })
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (a.n.section === b.n.section && a.n.module && b.n.module ? order(a.n) - order(b.n) : a.i - b.i))
    .map(({ n }) => {
      const custom = n.module ? mod(n.module)?.label : undefined;
      const renamed = !!custom && custom !== n.label;
      return { ...n, label: renamed ? custom! : n.labelFor?.[role] ?? custom ?? n.label };
    });
}
