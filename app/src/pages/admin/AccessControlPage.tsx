import { clsx } from 'clsx';
import { KeyRound, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AccessCard } from '../../components/people/AccessCard';
import { Badge, Button, EmptyState, ErrorBanner, Input, Modal, PageHeader, Select, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { ACCESS_LEVEL, ROLE_COLOR, ROLE_LABEL } from '../../lib/labels';
import type { AccessLevel, AccessProfile, AppModule, ModuleKey, Profile } from '../../lib/types';
import { useAsync } from '../../lib/useAsync';

const CELL: Record<AccessLevel, string> = {
  0: 'bg-white text-steel-300',
  1: 'bg-steel-100 text-steel-700',
  2: 'bg-steel-300 text-steel-900',
  3: 'bg-steel-600 text-white',
  4: 'bg-steel-900 text-white',
};

/** Effective level, the same order the database uses: person's tweak, chosen profile, role default profile. */
function levelOf(p: Profile, m: ModuleKey, profiles: AccessProfile[]): AccessLevel {
  if (p.role === 'admin') return 4;
  const chosen = profiles.find((x) => x.id === p.access_profile_id && !x.archived_at);
  const base = profiles.find((x) => x.base_role === p.role);
  const v = p.access_overrides?.[m] ?? chosen?.levels?.[m] ?? base?.levels?.[m] ?? 0;
  return Math.max(0, Math.min(4, Number(v))) as AccessLevel;
}

/** Administrator: who can do what, per module, for everyone. */
export default function AccessControlPage() {
  const [q, setQ] = useState('');
  const [profileFilter, setProfileFilter] = useState('');
  const [editing, setEditing] = useState<Profile | null>(null);
  const { data, loading, error, reload } = useAsync(async () => {
    const [people, profiles, modules, orgs] = await Promise.all([api.listProfiles(), api.listAccessProfiles(), api.listModules(), api.listOrganizations()]);
    return { people: people.filter((p) => p.is_active), profiles, modules: modules.filter((m: AppModule) => m.enabled), orgs };
  }, []);

  const rows = useMemo(() => (data?.people ?? []).filter((p) => {
    if (profileFilter === 'tweaked' && !Object.keys(p.access_overrides ?? {}).length) return false;
    if (profileFilter && profileFilter !== 'tweaked' && (p.access_profile_id ?? `base:${p.role}`) !== profileFilter) return false;
    const s = q.trim().toLowerCase();
    return !s || p.full_name.toLowerCase().includes(s);
  }).sort((a, b) => a.full_name.localeCompare(b.full_name)), [data, q, profileFilter]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load access'} onRetry={reload} />;
  const profileName = (p: Profile) => (p.role === 'admin' ? 'Administrator'
    : data.profiles.find((x) => x.id === p.access_profile_id)?.name ?? data.profiles.find((x) => x.base_role === p.role)?.name ?? `${ROLE_LABEL[p.role]} default`);

  return (
    <div>
      <PageHeader eyebrow="People" title="Access Control"
        subtitle="What each person can do in each module. Pick a person to change their access profile or tweak a single module. Access is enforced by the database, not just hidden in the menu."
        actions={<Link to="/admin/customise?tab=access"><Button variant="secondary">Edit access profiles</Button></Link>} />

      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-steel-600">
        {([0, 1, 2, 3, 4] as AccessLevel[]).map((l) => (
          <span key={l} className="inline-flex items-center gap-1.5"><span className={clsx('inline-block h-4 w-6 border border-steel-200', CELL[l])} /><b>{ACCESS_LEVEL[l].label}</b></span>
        ))}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-steel-500" />
          <Input aria-label="Find a person" className="pl-10" placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select aria-label="Access profile" value={profileFilter} onChange={(e) => setProfileFilter(e.target.value)}>
          <option value="">Any access profile</option>
          {data.profiles.filter((x) => !x.archived_at).map((x) => <option key={x.id} value={x.base_role ? `base:${x.base_role}` : x.id}>{x.name}</option>)}
          <option value="tweaked">People with single-module tweaks</option>
        </Select>
      </div>

      {!rows.length ? <EmptyState icon={<KeyRound className="h-10 w-10" />} title="Nobody matches" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-steel-200 bg-steel-50">
                <th className="sticky left-0 z-10 bg-steel-50 px-3 py-2 text-xs uppercase tracking-wider text-steel-600">Person</th>
                {data.modules.map((m) => (
                  <th key={m.key} className="px-1 py-2 align-bottom"><span className="block w-16 text-[11px] font-bold uppercase leading-tight text-steel-600">{m.label}</span></th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-steel-100">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-steel-50">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2">
                    <button type="button" onClick={() => setEditing(p)} className="min-h-[44px] text-left" disabled={p.role === 'admin'}>
                      <span className="block font-bold text-steel-900 underline-offset-2 hover:underline">{p.full_name}</span>
                      <span className="flex flex-wrap items-center gap-1 text-xs text-steel-500">
                        <Badge color={ROLE_COLOR[p.role]} dot={false}>{ROLE_LABEL[p.role]}</Badge>
                        {profileName(p)}{Object.keys(p.access_overrides ?? {}).length ? ' + tweaks' : ''}
                      </span>
                    </button>
                  </td>
                  {data.modules.map((m) => {
                    const l = levelOf(p, m.key, data.profiles);
                    const tweaked = p.access_overrides?.[m.key] !== undefined;
                    return (
                      <td key={m.key} className="px-1 py-1">
                        <span title={`${m.label}: ${ACCESS_LEVEL[l].label}${tweaked ? ' (tweaked for this person)' : ''}`}
                          className={clsx('flex h-9 w-16 items-center justify-center text-[11px] font-bold uppercase', CELL[l], tweaked && 'ring-2 ring-inset ring-hivis-500')}>
                          {ACCESS_LEVEL[l].short}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-steel-500">An outlined cell is a single-module tweak for that person. Administrators always have full access.</p>

      {editing && (
        <Modal open wide onClose={() => setEditing(null)} title={editing.full_name}>
          <AccessCard person={editing} onChanged={async () => { await reload(); setEditing(null); }} />
        </Modal>
      )}
    </div>
  );
}
