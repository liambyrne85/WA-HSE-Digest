-- BCS online induction records.
-- Starters complete the induction from a personal link (induction/#<token>), with no
-- account. A starter's page can only read and save the one record its token names,
-- through the two functions below. Nobody can list or read records without signing
-- in as an Administrator. Records hold names and mobile numbers: kept 7 years after
-- the person leaves BCS (BCS-CS-PRO-009).

create table if not exists public.induction_records (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  full_name text not null,
  mobile text,
  worker_id text,
  new_to_industry boolean not null default false,
  state jsonb not null default '{}'::jsonb,
  status text not null default 'Sent',
  started_at timestamptz,
  declaration_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.induction_records enable row level security;
revoke all on public.induction_records from anon;

drop policy if exists induction_admin_select on public.induction_records;
drop policy if exists induction_admin_insert on public.induction_records;
drop policy if exists induction_admin_update on public.induction_records;
drop policy if exists induction_admin_delete on public.induction_records;
create policy induction_admin_select on public.induction_records for select to authenticated using (public.is_admin());
create policy induction_admin_insert on public.induction_records for insert to authenticated with check (public.is_admin());
create policy induction_admin_update on public.induction_records for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy induction_admin_delete on public.induction_records for delete to authenticated using (public.is_admin());

-- What a starter's link may read: their own details and progress, never the token list.
create or replace function public.induction_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('full_name', r.full_name, 'mobile', r.mobile, 'worker_id', r.worker_id,
           'new_to_industry', r.new_to_industry, 'state', r.state, 'status', r.status)
    from public.induction_records r
   where length(coalesce(p_token, '')) >= 32 and r.token = p_token
$$;

-- What a starter's link may save. The server keeps what only BCS may change:
-- an unlock after a talk-through, attempts already made, and a signed declaration.
create or replace function public.induction_save(p_token text, p_details jsonb, p_state jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.induction_records%rowtype;
  mods jsonb := coalesce(p_state->'mods', '{}'::jsonb);
  old_mods jsonb;
  k text;
  m jsonb;
  o jsonb;
begin
  if length(coalesce(p_token, '')) < 32 then return null; end if;
  if pg_column_size(p_state) > 200000 or pg_column_size(p_details) > 4000 then
    raise exception 'too large';
  end if;
  select * into r from public.induction_records where token = p_token for update;
  if not found then return null; end if;

  old_mods := coalesce(r.state->'mods', '{}'::jsonb);
  for k in select jsonb_object_keys(old_mods) loop
    o := old_mods->k;
    m := coalesce(mods->k, o);
    if jsonb_array_length(coalesce(m->'attempts', '[]')) < jsonb_array_length(coalesce(o->'attempts', '[]')) then
      m := o;
    end if;
    m := m - 'unlocked' - 'unlockedAt';
    if o ? 'unlocked' then m := m || jsonb_build_object('unlocked', o->'unlocked', 'unlockedAt', o->'unlockedAt'); end if;
    if coalesce((o->>'passed')::boolean, false) then m := m || jsonb_build_object('passed', true, 'passedAt', o->'passedAt'); end if;
    mods := mods || jsonb_build_object(k, m);
  end loop;
  for k in select jsonb_object_keys(mods) loop
    if not old_mods ? k then mods := jsonb_set(mods, array[k], (mods->k) - 'unlocked' - 'unlockedAt'); end if;
  end loop;

  p_state := jsonb_set(p_state, '{mods}', mods);
  if r.state ? 'declaration' and r.state->'declaration' <> 'null'::jsonb then
    p_state := jsonb_set(p_state, '{declaration}', r.state->'declaration');
  end if;

  update public.induction_records set
    full_name = coalesce(nullif(trim(p_details->>'name'), ''), full_name),
    mobile = coalesce(nullif(trim(p_details->>'mobile'), ''), mobile),
    worker_id = coalesce(trim(p_details->>'workerId'), worker_id),
    new_to_industry = coalesce((p_details->>'newToIndustry')::boolean, new_to_industry),
    state = p_state,
    started_at = coalesce(started_at, now()),
    declaration_at = case when p_state->'declaration' is not null and p_state->'declaration' <> 'null'::jsonb
                          then coalesce(declaration_at, now()) else declaration_at end,
    status = case when p_state->'declaration' is not null and p_state->'declaration' <> 'null'::jsonb then 'Complete' else 'In progress' end,
    updated_at = now()
  where id = r.id;

  return public.induction_get(p_token);
end $$;

revoke all on function public.induction_get(text) from public;
revoke all on function public.induction_save(text, jsonb, jsonb) from public;
grant execute on function public.induction_get(text) to anon, authenticated;
grant execute on function public.induction_save(text, jsonb, jsonb) to anon, authenticated;
