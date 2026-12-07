import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Session } from '../lib/api';
import { MODULE_KEY_LABEL, applyStatusLabels } from '../lib/labels';
import type { AccessLevel, AppModule, AppRole, ModuleKey, ModuleLevels, Organization, Profile } from '../lib/types';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  role: AppRole | null;
  /** the person's company */
  company: Organization | null;
  /** Admin only: people, companies, projects' teams, settings */
  isAdmin: boolean;
  /** Administrator, or an internal person with full Safety access (HSE Manager): sees everything, manages templates and workflow */
  isLeader: boolean;
  isHset: boolean;
  /** Manager tier (Project Manager, Supervisor, HSE) */
  isProjectLead: boolean;
  isWorker: boolean;
  /** belongs to a subcontractor company */
  isContractor: boolean;
  /** module names, order and on/off switches (Admin can change them) */
  modules: AppModule[];
  /** the person's level in each module (0 none · 1 view · 2 contribute · 3 manage · 4 full) */
  levels: ModuleLevels;
  level: (m: ModuleKey) => AccessLevel;
  /** at least this level (default 1 = can see the module) */
  can: (m: ModuleKey, min?: AccessLevel) => boolean;
  /** the module's current name */
  moduleLabel: (m: ModuleKey) => string;
  /** reload modules and levels after an Admin changes them */
  reloadAccess: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [company, setCompany] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [modules, setModules] = useState<AppModule[]>([]);
  const [levels, setLevels] = useState<ModuleLevels>({});

  const loadAccess = useCallback(async () => {
    const [m, l, pipes] = await Promise.all([api.listModules().catch(() => [] as AppModule[]), api.myModuleLevels().catch(() => ({} as ModuleLevels)),
      api.listPipelines().catch(() => [])]);
    applyStatusLabels(pipes);
    setModules(m);
    setLevels(l);
  }, []);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setCompany(null);
      return;
    }
    try {
      const p = await api.getMyProfile();
      setProfile(p);
      if (p?.is_active) {
        const orgs = await api.listOrganizations().catch(() => []);
        setCompany(orgs.find((o) => o.id === p.organization_id) ?? null);
        await loadAccess();
        void api.touchLastSeen().catch(() => undefined);
      }
    } catch {
      setProfile(null);
    }
  }, [loadAccess]);

  useEffect(() => {
    let alive = true;
    api.getSession().then(async (s) => {
      if (!alive) return;
      setSession(s);
      await loadProfile(s);
      if (alive) setLoading(false);
    });
    const off = api.onAuthChange(async (s) => {
      setSession(s);
      setLoading(true);
      await loadProfile(s);
      setLoading(false);
    });
    return () => {
      alive = false;
      off();
    };
  }, [loadProfile]);

  const value = useMemo<AuthState>(() => {
    const role = profile?.is_active ? profile.role : null;
    const level = (m: ModuleKey): AccessLevel => (role === 'admin' ? 4 : (levels[m] ?? 0));
    return {
      session,
      profile,
      loading,
      role,
      company,
      isAdmin: role === 'admin',
      isLeader: role === 'admin' || role === 'hset' || (company?.type === 'internal' && level('safety_event') >= 4),
      isHset: role === 'hset' || (role !== 'admin' && company?.type === 'internal' && level('safety_event') >= 4),
      isProjectLead: role === 'project_manager' || role === 'supervisor' || role === 'hset',
      isWorker: role === 'worker',
      isContractor: company?.type === 'contractor',
      modules,
      levels,
      level,
      can: (m, min = 1) => level(m) >= min,
      moduleLabel: (m) => modules.find((x) => x.key === m)?.label ?? MODULE_KEY_LABEL[m],
      reloadAccess: loadAccess,
      refreshProfile: () => loadProfile(session),
      signOut: () => api.signOut(),
    };
  }, [session, profile, company, loading, loadProfile, modules, levels, loadAccess]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
