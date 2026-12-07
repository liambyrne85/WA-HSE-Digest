import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { ACCESS_LEVEL, ROLE_LABEL } from '../../lib/labels';
import type { ModuleLevels, Profile } from '../../lib/types';
import { errMsg, useAsync } from '../../lib/useAsync';
import { LevelGrid } from '../../pages/admin/CustomisePage';
import { Badge, Button, Card, Field, Modal, Select, Spinner } from '../ui';

/** Admin: which access profile a person uses, plus single-module tweaks. */
export function AccessCard({ person, onChanged }: { person: Profile; onChanged: () => void }) {
  const toast = useToast();
  const auth = useAuth();
  const { data } = useAsync(async () => {
    const [profiles, modules] = await Promise.all([api.listAccessProfiles(), api.listModules()]);
    return { profiles, modules };
  }, []);
  const [edit, setEdit] = useState<{ profileId: string; overrides: ModuleLevels } | null>(null);
  const [busy, setBusy] = useState(false);

  if (person.role === 'admin') {
    return (
      <Card title="Access">
        <p className="flex items-center gap-2 text-sm text-steel-700"><ShieldCheck className="h-5 w-5 text-steel-500" /> Admin has full access to everything.</p>
      </Card>
    );
  }
  if (!data) return <Card title="Access"><Spinner /></Card>;

  const roleDefault = data.profiles.find((p) => p.base_role === person.role);
  const chosen = data.profiles.find((p) => p.id === person.access_profile_id && !p.archived_at);
  const profileFor = (id: string) => data.profiles.find((p) => p.id === id) ?? roleDefault;
  const overrides = person.access_overrides ?? {};
  const tweaks = Object.keys(overrides).length;
  const base = (chosen ?? roleDefault)?.levels ?? {};
  const effective = { ...base, ...overrides };
  const changed = data.modules.filter((m) => m.enabled && (effective[m.key] ?? 0) > 0);

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await api.updateProfile(person.id, { access_profile_id: edit.profileId || null, access_overrides: edit.overrides });
      setEdit(null);
      toast('Access saved — it applies the next time they open the app');
      if (person.id === auth.profile?.id) await auth.reloadAccess();
      onChanged();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Card title="Access" actions={<Button size="sm" variant="secondary" onClick={() => setEdit({ profileId: person.access_profile_id ?? '', overrides: { ...overrides } })}>Change access</Button>}>
      <p className="text-sm text-steel-700">
        <b>{chosen ? chosen.name : `${ROLE_LABEL[person.role]} default`}</b>
        {tweaks > 0 && <> plus {tweaks} {tweaks === 1 ? 'tweak' : 'tweaks'}</>}
      </p>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {changed.map((m) => {
          const l = (effective[m.key] ?? 0) as 0 | 1 | 2 | 3 | 4;
          return <li key={m.key}><Badge color={ACCESS_LEVEL[l].color} dot={m.key in overrides}>{m.label}: {ACCESS_LEVEL[l].short}</Badge></li>;
        })}
        {!changed.length && <li className="text-sm text-steel-500">No modules.</li>}
      </ul>
      {edit && (
        <Modal open wide onClose={() => setEdit(null)} title={`Access for ${person.full_name}`}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} onClick={() => void save()}>Save access</Button></>}>
          <Field label="Access profile" hint="Profiles are set up in Customise App › Access profiles.">
            <Select value={edit.profileId} onChange={(e) => setEdit({ ...edit, profileId: e.target.value })}>
              <option value="">{ROLE_LABEL[person.role]} default</option>
              {data.profiles.filter((p) => !p.base_role && (!p.archived_at || p.id === edit.profileId)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <p className="mb-3 text-sm text-steel-600">
            Tweak single modules for this person only. Grey means it comes from the profile; tap the reset arrow to go back to it.
            {' '}<Link to="/admin/customise" className="font-semibold underline">Edit profiles</Link>
          </p>
          <LevelGrid modules={data.modules} levels={edit.overrides} inherited={profileFor(edit.profileId)?.levels ?? {}}
            onChange={(l) => setEdit({ ...edit, overrides: l })} />
        </Modal>
      )}
    </Card>
  );
}
