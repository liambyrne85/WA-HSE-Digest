-- =============================================================================
-- Monthly wellbeing packs
--   * A pack is one row (kind 'pack') whose content holds the main topic, intro,
--     tips, video links, extra support lines and the date the links were checked.
--   * Its sessions (online and in person) are session rows for the same month.
--   * import_wellbeing_pack() publishes a whole month in one go, from the JSON
--     the monthly wellbeing agent produces. Importing a month again archives the
--     earlier pack and its sessions (never deleted).
-- Runs as the caller, so the Wellbeing "full access" policies still apply.
-- =============================================================================

alter table public.wellbeing_resources
  add column content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object');

create index wellbeing_resources_month_idx on public.wellbeing_resources (month) where archived_at is null;

create or replace function public.import_wellbeing_pack(p jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  m        date;
  pack_id  uuid;
  v        jsonb;
  s        jsonb;
  ttl      text;
  loc      text;
  n_videos int := 0;
begin
  if public.module_level('wellbeing') < 4 then
    raise exception 'Only people with full Wellbeing access can publish a pack';
  end if;
  if jsonb_typeof(p) <> 'object' then
    raise exception 'The pack must be a JSON object';
  end if;
  if coalesce(p->>'month', '') !~ '^\d{4}-\d{2}(-01)?$' then
    raise exception 'month must look like 2027-01';
  end if;
  m := (left(p->>'month', 7) || '-01')::date;
  if coalesce(trim(p->>'main_topic'), '') = '' then
    raise exception 'main_topic is required';
  end if;

  for v in select * from jsonb_array_elements(coalesce(p->'videos', '[]'::jsonb)) loop
    n_videos := n_videos + 1;
    if coalesce(trim(v->>'title'), '') = '' then raise exception 'Video % has no title', n_videos; end if;
    if coalesce(v->>'url', '') !~* '^https://' then raise exception 'Video "%" needs an https:// link', v->>'title'; end if;
  end loop;

  -- Archive the month's earlier pack and the sessions imported with it.
  update public.wellbeing_resources
     set archived_at = now()
   where archived_at is null and month = m
     and (kind = 'pack' or (kind = 'session' and content ? 'mode'));

  ttl := coalesce(nullif(trim(p->>'title'), ''), 'Wellbeing pack – ' || trim(to_char(m, 'FMMonth YYYY')));
  insert into public.wellbeing_resources (kind, title, summary, month, content)
  values ('pack', ttl, nullif(trim(p->>'intro'), ''), m,
          jsonb_build_object(
            'main_topic',    trim(p->>'main_topic'),
            'intro',         coalesce(p->>'intro', ''),
            'tips',          coalesce(p->'tips', '[]'::jsonb),
            'videos',        coalesce(p->'videos', '[]'::jsonb),
            'extra_support', coalesce(p->'extra_support', '[]'::jsonb),
            'checked_on',    p->>'checked_on'))
  returning id into pack_id;

  for s in select * from jsonb_array_elements(coalesce(p->'online_sessions', '[]'::jsonb)) loop
    insert into public.wellbeing_resources (kind, title, summary, month, starts_at, location, dial_in, url, content)
    values ('session', trim(s->>'title'), nullif(trim(s->>'summary'), ''), m, (s->>'starts_at')::timestamptz, 'Online',
            nullif(trim(s->>'dial_in'), ''), nullif(trim(s->>'register_url'), ''),
            jsonb_build_object('mode', 'online', 'host', s->>'host', 'minutes', s->'minutes', 'cost', s->>'cost', 'recording', s->'recording'));
  end loop;

  for s in select * from jsonb_array_elements(coalesce(p->'in_person_sessions', '[]'::jsonb)) loop
    loc := concat_ws(', ', nullif(trim(s->>'venue'), ''), nullif(trim(concat_ws(' ', s->>'suburb', s->>'state')), ''));
    insert into public.wellbeing_resources (kind, title, summary, month, starts_at, location, url, content)
    values ('session', trim(s->>'title'), nullif(trim(s->>'summary'), ''), m, (s->>'starts_at')::timestamptz, nullif(loc, ''),
            nullif(trim(s->>'register_url'), ''),
            jsonb_build_object('mode', 'in_person', 'host', s->>'host', 'minutes', s->'minutes', 'cost', s->>'cost',
                               'family_welcome', s->'family_welcome', 'region', s->>'region'));
  end loop;

  return pack_id;
end $$;

revoke execute on function public.import_wellbeing_pack(jsonb) from public, anon;
grant execute on function public.import_wellbeing_pack(jsonb) to authenticated;
