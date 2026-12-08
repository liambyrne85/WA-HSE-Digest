-- =============================================================================
-- Linked safety tool: Take 5, Report a Hazard and Report an Incident.
--   * Daily reference numbers: TK5-YYYYMMDD-###, HAZ-YYYYMMDD-###, INC-YYYYMMDD-###
--     (the WA date; the count starts again each day). Other forms keep their numbers.
--   * A record raised from another (a hazard from a Take 5, an incident from a hazard)
--     stores where it came from, and record_links holds the link both ways.
--   * Yes / No questions can also be answered "Unsure", and a Take 5 can tick the
--     critical risks in the task. Unsure and missing controls count as critical, like No.
-- Adds columns and tables only: nothing existing is renamed or removed.
-- =============================================================================

create or replace function pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text)
returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if position(p_old in d) = 0 then
    raise exception 'patch_fn: % does not contain: %', p_fn, p_old;
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- -----------------------------------------------------------------------------
-- Daily reference numbers
-- -----------------------------------------------------------------------------
create table public.daily_reference_counters (
  prefix     text not null,
  day        date not null,
  last_value int  not null default 0,
  primary key (prefix, day)
);
alter table public.daily_reference_counters enable row level security;
revoke all on public.daily_reference_counters from anon, authenticated;

create or replace function public.safety_ref_prefix(p_kind text)
returns text language sql immutable as $$
  select case p_kind when 'take5' then 'TK5' when 'hazard' then 'HAZ' when 'incident' then 'INC' end
$$;

create or replace function public.next_daily_reference(p_prefix text)
returns text language plpgsql security definer set search_path = public as $$
declare
  d date := public.perth_today();
  n int;
begin
  insert into public.daily_reference_counters (prefix, day, last_value) values (p_prefix, d, 1)
  on conflict (prefix, day) do update set last_value = public.daily_reference_counters.last_value + 1
  returning last_value into n;
  return p_prefix || '-' || to_char(d, 'YYYYMMDD') || '-' || case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
end $$;
revoke all on function public.next_daily_reference(text) from public, anon, authenticated;

select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
$p$    insert into public.record_counters (module, last_value) values (new.module, 1)
      on conflict (module) do update set last_value = public.record_counters.last_value + 1
      returning last_value into n;
    new.reference := public.module_prefix(new.module) || '-' || lpad(n::text, 5, '0');$p$,
$p$    if public.safety_ref_prefix(v.schema->'settings'->>'kind') is not null then
      -- Take 5, hazard and incident: TK5-, HAZ-, INC- with the WA date and a daily count.
      new.reference := public.next_daily_reference(public.safety_ref_prefix(v.schema->'settings'->>'kind'));
    else
      insert into public.record_counters (module, last_value) values (new.module, 1)
        on conflict (module) do update set last_value = public.record_counters.last_value + 1
        returning last_value into n;
      new.reference := public.module_prefix(new.module) || '-' || lpad(n::text, 5, '0');
    end if;$p$);

-- -----------------------------------------------------------------------------
-- "Unsure" counts like No; a critical risk ticked with its controls not in place
-- (or unsure) is a critical failure.
-- -----------------------------------------------------------------------------
select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
  $p$     and new.answers->>(q->>'id') in ('fail', 'no');$p$,
  $p$     and new.answers->>(q->>'id') in ('fail', 'no', 'unsure');$p$);
select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
  $p$or (q->>'type' = 'yes_no' and coalesce((q->>'critical')::boolean, false) and new.answers->>(q->>'id') = 'no');$p$,
  $p$or (q->>'type' = 'yes_no' and coalesce((q->>'critical')::boolean, false) and new.answers->>(q->>'id') in ('no', 'unsure'));

  -- Take 5 critical risks: { "BCS-CR-01": "yes" | "no" | "unsure" | "in" } for each risk in the task.
  select crit + count(*), failed + count(*) into crit, failed
    from jsonb_array_elements(v.schema->'sections') s, jsonb_array_elements(s->'questions') q,
         jsonb_each_text(case when jsonb_typeof(new.answers->(q->>'id')) = 'object' then new.answers->(q->>'id') else '{}'::jsonb end) e
   where q->>'type' = 'critical_risks' and e.value in ('no', 'unsure');$p$);

-- -----------------------------------------------------------------------------
-- Links between records
-- -----------------------------------------------------------------------------
alter table public.form_submissions
  add column if not exists linked_from_id uuid references public.form_submissions(id) on delete set null,
  add column if not exists linked_from_reference text;
create index if not exists form_submissions_linked_from_idx on public.form_submissions (linked_from_id) where linked_from_id is not null;

create table public.record_links (
  from_id        uuid not null references public.form_submissions(id) on delete cascade,
  to_id          uuid not null references public.form_submissions(id) on delete cascade,
  from_reference text,
  to_reference   text,
  created_at     timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index record_links_to_idx on public.record_links (to_id);
alter table public.record_links enable row level security;
revoke all on public.record_links from anon, authenticated;
grant select on public.record_links to authenticated;
-- Seen by anyone who can see either record.
create policy record_links_select on public.record_links for select to authenticated using (
  exists (select 1 from public.form_submissions s where s.id = record_links.from_id)
  or exists (select 1 from public.form_submissions s where s.id = record_links.to_id));

-- Runs as the person saving, so they can only link to a record they can see. A link that
-- can't be made never blocks the report: it is saved without the link.
create or replace function public.submission_link_guard()
returns trigger language plpgsql security invoker set search_path = public as $$
declare r text;
begin
  if tg_op = 'UPDATE' then
    new.linked_from_id := old.linked_from_id;
    new.linked_from_reference := old.linked_from_reference;
    return new;
  end if;
  new.linked_from_reference := null;
  if new.linked_from_id is not null then
    if new.linked_from_id = new.id then
      new.linked_from_id := null;
    else
      select s.reference into r from public.form_submissions s where s.id = new.linked_from_id;
      if r is null then
        new.linked_from_id := null;
      else
        new.linked_from_reference := r;
      end if;
    end if;
  end if;
  return new;
end $$;
-- Named to fire after form_submissions_before_write (triggers run in name order).
create trigger form_submissions_link_guard before insert or update on public.form_submissions
  for each row execute function public.submission_link_guard();

create or replace function public.submission_link_record()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.linked_from_id is not null then
    insert into public.record_links (from_id, to_id, from_reference, to_reference)
    values (new.linked_from_id, new.id, new.linked_from_reference, new.reference)
    on conflict do nothing;
  end if;
  return null;
end $$;
create trigger form_submissions_link_record after insert on public.form_submissions
  for each row execute function public.submission_link_record();
