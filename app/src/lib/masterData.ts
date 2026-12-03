import type { ComboOption } from '../components/ui/Combobox';
import { api } from './api';
import { ASSET_CATEGORY } from './labels';
import type { AssetCategory, DirectoryEntry, JobRole, Organization, Project, Vehicle } from './types';
import { useAsync } from './useAsync';

/**
 * Shared master data: People, Plant & Equipment and Projects.
 * Every module picks from these lists, so a person or asset is named the same way everywhere.
 */
export interface MasterData {
  people: DirectoryEntry[];
  assets: Vehicle[];
  projects: Project[];
  orgs: Organization[];
  jobRoles: JobRole[];
}

export async function loadMasterData(): Promise<MasterData> {
  const [people, assets, projects, orgs, jobRoles] = await Promise.all([
    api.listDirectory().catch(() => [] as DirectoryEntry[]),
    api.listVehicles().catch(() => [] as Vehicle[]),
    api.listProjects().catch(() => [] as Project[]),
    api.listOrganizations().catch(() => [] as Organization[]),
    api.listJobRoles().catch(() => [] as JobRole[]),
  ]);
  return { people, assets, projects, orgs, jobRoles };
}

export function useMasterData() {
  return useAsync(loadMasterData, []);
}

// One shared copy for form questions (many pickers on one page). Refreshed after a minute,
// and whenever the signed-in person changes (demo role switcher).
let shared: { at: number; who: string | null; p: Promise<MasterData> } | null = null;
export function sharedMasterData(who: string | null) {
  if (!shared || shared.who !== who || Date.now() - shared.at > 60_000) shared = { at: Date.now(), who, p: loadMasterData() };
  return shared.p;
}
export function useSharedMasterData(who: string | null) {
  return useAsync(() => sharedMasterData(who), [who]);
}

export function personOptions(md: Pick<MasterData, 'people' | 'orgs' | 'jobRoles'>, opts: { activeOnly?: boolean } = {}): ComboOption[] {
  return md.people
    .filter((p) => !opts.activeOnly || p.is_active !== false)
    .map((p) => {
      const org = md.orgs.find((o) => o.id === p.organization_id);
      const job = md.jobRoles.find((j) => j.id === p.job_role_id)?.name;
      return {
        value: p.id,
        label: p.full_name,
        hint: [job, org?.type === 'contractor' ? org.name : null, p.is_active === false ? 'Inactive' : null].filter(Boolean).join(' · ') || undefined,
        group: org?.type === 'contractor' ? 'Subcontractors' : 'BCS',
      };
    })
    .sort((a, b) => (a.group === b.group ? a.label.localeCompare(b.label) : a.group === 'BCS' ? -1 : 1));
}

export const assetLabel = (v: Pick<Vehicle, 'fleet_number' | 'make_model' | 'vehicle_type'>) =>
  [v.fleet_number, v.make_model || v.vehicle_type].filter(Boolean).join(' – ');

export function assetOptions(md: Pick<MasterData, 'assets' | 'projects'>, category?: AssetCategory | null): ComboOption[] {
  return md.assets
    .filter((v) => v.is_active && !v.archived_at && (!category || v.category === category))
    .map((v) => ({
      value: v.id,
      label: assetLabel(v),
      hint: [v.rego, v.serial_number, md.projects.find((p) => p.id === v.project_id)?.name].filter(Boolean).join(' · ') || undefined,
      group: ASSET_CATEGORY[v.category ?? 'mobile_plant']?.label,
    }))
    .sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '') || a.label.localeCompare(b.label));
}

export function projectOptions(md: Pick<MasterData, 'projects'>, opts: { openOnly?: boolean } = { openOnly: true }): ComboOption[] {
  return md.projects
    .filter((p) => !opts.openOnly || (p.is_active && p.status !== 'completed' && p.status !== 'closed'))
    .map((p) => ({ value: p.id, label: p.code ? `${p.code} – ${p.name}` : p.name, hint: [p.client_name, p.site_location].filter(Boolean).join(' · ') || undefined }));
}
