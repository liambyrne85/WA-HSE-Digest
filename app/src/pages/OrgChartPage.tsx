import { clsx } from 'clsx';
import { ChevronDown, Network, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, EmptyState, ErrorBanner, Input, PageHeader, Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import { ROLE_COLOR, ROLE_LABEL } from '../lib/labels';
import { reportingLine, teamOf } from '../lib/org';
import type { DirectoryEntry } from '../lib/types';
import { useAsync } from '../lib/useAsync';

/** Org chart: every person's direct manager, rolling up to a Director. */
export default function OrgChartPage() {
  const { profile, isLeader } = useAuth();
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const { data, loading, error, reload } = useAsync(async () => {
    const [people, jobRoles, orgs, profiles] = await Promise.all([
      api.listDirectory(), api.listJobRoles().catch(() => []), api.listOrganizations().catch(() => []), api.listProfiles().catch(() => []),
    ]);
    return { people: people.filter((p) => p.is_active !== false), jobRoles, orgs, visible: new Set(profiles.map((p) => p.id)) };
  }, []);

  const people = data?.people ?? [];
  const ids = new Set(people.map((p) => p.id));
  const roots = people.filter((p) => !p.manager_id || !ids.has(p.manager_id))
    .sort((a, b) => teamOf(people, b.id).length - teamOf(people, a.id).length || a.full_name.localeCompare(b.full_name));
  const s = q.trim().toLowerCase();
  // When searching, show matches and the line above them.
  const keep = useMemo(() => {
    if (!s) return null;
    const out = new Set<string>();
    for (const p of people) {
      const job = data?.jobRoles.find((j) => j.id === p.job_role_id)?.name ?? '';
      if (`${p.full_name} ${job}`.toLowerCase().includes(s)) {
        out.add(p.id);
        reportingLine(people, p.id).forEach((x) => out.add(x.id));
      }
    }
    return out;
  }, [s, people, data]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBanner message={error ?? 'Could not load the org chart'} onRetry={reload} />;
  const job = (p: DirectoryEntry) => data.jobRoles.find((j) => j.id === p.job_role_id)?.name;
  const org = (p: DirectoryEntry) => data.orgs.find((o) => o.id === p.organization_id);
  const myLine = new Set(reportingLine(people, profile?.id).map((x) => x.id));

  const Node = ({ p, depth }: { p: DirectoryEntry; depth: number }) => {
    const kids = people.filter((x) => x.manager_id === p.id && (!keep || keep.has(x.id))).sort((a, b) => a.full_name.localeCompare(b.full_name));
    const open = !closed.has(p.id) || !!keep;
    const size = teamOf(people, p.id).length;
    const o = org(p);
    const canOpen = isLeader || data.visible.has(p.id) || p.id === profile?.id;
    const body = (
      <>
        <Avatar name={p.full_name} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-bold text-steel-900">{p.full_name}</span>
            {p.id === profile?.id && <Badge color="purple" dot={false}>You</Badge>}
            {myLine.has(p.id) && <Badge color="slate" dot={false}>Your line</Badge>}
          </span>
          <span className="block truncate text-xs text-steel-500">{[job(p), o?.type === 'contractor' ? o.name : null].filter(Boolean).join(' · ') || ROLE_LABEL[p.role]}</span>
        </span>
        <Badge color={ROLE_COLOR[p.role]} className="hidden sm:inline-flex">{ROLE_LABEL[p.role]}</Badge>
      </>
    );
    return (
      <li>
        <div className={clsx('flex items-stretch border-2 bg-white', p.id === profile?.id ? 'border-steel-900' : 'border-steel-200')}>
          {kids.length > 0 ? (
            <button type="button" onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}
              aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${p.full_name}'s team`}
              className="flex w-11 shrink-0 items-center justify-center border-r border-steel-200 text-steel-500 hover:bg-steel-50">
              <ChevronDown className={clsx('h-5 w-5 transition-transform', !open && '-rotate-90')} />
            </button>
          ) : <span className="w-11 shrink-0 border-r border-steel-100" />}
          {canOpen
            ? <Link to={`/people/${p.id}`} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 px-3 py-2 hover:bg-steel-50">{body}</Link>
            : <div className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 px-3 py-2">{body}</div>}
          {size > 0 && <span className="flex shrink-0 items-center border-l border-steel-100 px-3 text-xs font-bold text-steel-600" title={`${size} in their team`}>{size}</span>}
        </div>
        {open && kids.length > 0 && (
          <ul className={clsx('mt-2 space-y-2 border-l-2 border-steel-200 pl-3 sm:pl-6', depth === 0 && 'ml-5')}>
            {kids.map((k) => <Node key={k.id} p={k} depth={depth + 1} />)}
          </ul>
        )}
      </li>
    );
  };

  const shownRoots = roots.filter((r) => !keep || keep.has(r.id));
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="People" title="Org Chart" subtitle="Who reports to whom. Actions, approvals and wellbeing alerts follow these lines. The number is everyone in that person's team." />
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-steel-500" />
        <Input aria-label="Find a person" className="pl-10" placeholder="Find a person or position" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!shownRoots.length ? <EmptyState icon={<Network className="h-10 w-10" />} title={people.length ? 'Nobody matches' : 'No reporting lines yet'} /> : (
        <ul className="space-y-2">{shownRoots.map((r) => <Node key={r.id} p={r} depth={0} />)}</ul>
      )}
    </div>
  );
}
