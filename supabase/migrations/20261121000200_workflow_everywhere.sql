-- =============================================================================
-- Workflow everywhere
--   * Rules now run on investigations, actions, vehicles, scaffolds and
--     licences/tickets as well as the form-based records.
--   * Every trigger can carry an extra field condition ("only when priority is
--     high"). A field condition fires when it *becomes* true on a change.
--   * New recipients: assignee (action assignee, investigation lead, defect
--     owner, vehicle operator, ticket holder) and creator (who raised it).
--     Role recipients only get records they can open and modules they can see.
--   * Messages can include {reference}, {title}, {status}, {due_date} and any
--     other field of the record.
--   * Due soon / overdue / ticket expiring are checked every hour (pg_cron).
--     Each rule fires once per record per due date.
-- =============================================================================

-- Extra condition check shared by all triggers. No field configured = holds.
create or replace function public.workflow_condition_holds(cfg jsonb, p_record jsonb)
returns boolean language plpgsql immutable as $$
declare
  fld text := nullif(cfg->>'field', '');
  op  text := coalesce(nullif(cfg->>'operator', ''), 'eq');
  val text := cfg->>'value';
  actual text;
begin
  if fld is null then
    return true;
  end if;
  actual := p_record->>fld;
  if op = 'empty' then return coalesce(actual, '') = ''; end if;
  if op = 'not_empty' then return coalesce(actual, '') <> ''; end if;
  if actual is null then
    return false;
  end if;
  return case op
    when 'eq'       then lower(actual) = lower(val)
    when 'neq'      then lower(actual) <> lower(val)
    when 'in'       then lower(actual) = any (select lower(trim(x)) from unnest(string_to_array(val, ',')) x)
    when 'contains' then position(lower(val) in lower(actual)) > 0
    when 'gt'       then actual ~ '^-?[0-9.]+$' and val ~ '^-?[0-9.]+$' and actual::numeric >  val::numeric
    when 'gte'      then actual ~ '^-?[0-9.]+$' and val ~ '^-?[0-9.]+$' and actual::numeric >= val::numeric
    when 'lt'       then actual ~ '^-?[0-9.]+$' and val ~ '^-?[0-9.]+$' and actual::numeric <  val::numeric
    when 'lte'      then actual ~ '^-?[0-9.]+$' and val ~ '^-?[0-9.]+$' and actual::numeric <= val::numeric
    else false
  end;
end $$;

create or replace function public.workflow_rule_matches(
  r public.workflow_rules, p_event public.workflow_trigger, p_record jsonb, p_old jsonb default null
) returns boolean language plpgsql immutable as $$
declare
  cfg jsonb := coalesce(r.trigger_config, '{}'::jsonb);
begin
  if r.trigger_event <> p_event then
    return false;
  end if;

  if p_event = 'status_changed' then
    if coalesce(cfg->>'to_status', '') <> '' and coalesce(p_record->>'status', '') <> cfg->>'to_status' then
      return false;
    end if;
    if coalesce(cfg->>'from_status', '') <> '' and coalesce(p_old->>'status', '') <> cfg->>'from_status' then
      return false;
    end if;
    return public.workflow_condition_holds(cfg, p_record);
  end if;

  if p_event = 'field_condition' then
    if nullif(cfg->>'field', '') is null or not public.workflow_condition_holds(cfg, p_record) then
      return false;
    end if;
    -- On a change, only fire when the condition has just become true.
    return p_old is null or not public.workflow_condition_holds(cfg, p_old);
  end if;

  -- record_created / record_overdue / due_soon / ticket_expiring
  return public.workflow_condition_holds(cfg, p_record);
end $$;

-- The flat record a rule sees for each module (custom fields included).
create or replace function public.workflow_record(p_module public.workflow_module, p_row jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  rec jsonb := coalesce(p_row->'custom', '{}'::jsonb) || (p_row - 'custom');
  rid text := p_row->>'id';
begin
  rec := rec || jsonb_build_object('project_name',
           (select coalesce(p.code || ' – ', '') || p.name from public.projects p where p.id::text = p_row->>'project_id'));
  return rec || case p_module
    when 'investigation' then jsonb_build_object('link', '/investigations/' || rid, 'title', coalesce(p_row->>'reference', 'Investigation'),
                                                 '_assignee', p_row->'lead_id', '_creator', p_row->'created_by')
    when 'action'        then jsonb_build_object('link', '/actions/' || rid,
                                                 '_assignee', p_row->'assignee_id', '_creator', p_row->'raised_by')
    when 'vehicle'       then jsonb_build_object('link', '/vehicles', 'reference', p_row->'fleet_number',
                                                 'title', concat_ws(' ', p_row->>'fleet_number', p_row->>'rego'),
                                                 '_assignee', p_row->'operator_id', '_creator', p_row->'created_by')
    when 'scaffold'      then jsonb_build_object('link', '/scaffolds/' || rid, 'reference', p_row->'scaffold_number',
                                                 'title', p_row->'location', 'due_date', p_row->'next_inspection_due',
                                                 '_creator', p_row->'created_by')
    when 'training'      then jsonb_build_object('link', '/people/' || (p_row->>'profile_id'), 'reference', p_row->'ticket_type',
                                                 'title', p_row->'ticket_type', 'due_date', p_row->'expires_on',
                                                 'person_name', (select full_name from public.profiles pp where pp.id::text = p_row->>'profile_id'),
                                                 '_assignee', p_row->'profile_id', '_creator', p_row->'profile_id')
    else '{}'::jsonb
  end;
end $$;

-- Who a recipient token means for one record.
create or replace function public.workflow_recipient_ids(p_module public.workflow_module, p_recip text, p_record jsonb)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
   where p.is_active and (
         (p_recip like 'role:%' and p.role::text = substring(p_recip from 6)
          and public.person_sees_project_record(p.id, nullif(p_record->>'project_id', '')::uuid, nullif(p_record->>'organization_id', '')::uuid)
          and public.module_level(p_module::text, p.id) >= 1)
      or (p_recip in ('submitter', 'creator')
          and p.id::text = coalesce(nullif(p_record->>'submitted_by', ''), nullif(p_record->>'_creator', '')))
      or (p_recip = 'assignee' and p.id::text = nullif(p_record->>'_assignee', ''))
      or (p_recip like 'user:%' and p.id::text = substring(p_recip from 6)))
$$;

-- Fill {placeholders} from the record.
create or replace function public.workflow_message(p_text text, p_record jsonb)
returns text language plpgsql stable as $$
declare
  out text := p_text;
  k text; v text;
begin
  if position('{' in coalesce(out, '')) = 0 then
    return out;
  end if;
  for k, v in select key, case when value ~ '^\d{4}-\d{2}-\d{2}$' then to_char(value::date, 'DD/MM/YYYY') else value end
                from jsonb_each_text(p_record) loop
    out := replace(out, '{' || k || '}', coalesce(v, ''));
  end loop;
  return regexp_replace(out, '\{[a-z_]+\}', '', 'g');
end $$;

-- Carry out one rule for one record: approvals (records only), in-app and email.
create or replace function public.fire_workflow_rule(r public.workflow_rules, p_record jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  act        jsonb;
  stp        jsonb;
  recip      text;
  msg        text;
  rec_id     uuid := nullif(p_record->>'id', '')::uuid;
  first_step int;
begin
  if rec_id is not null and jsonb_array_length(r.approval_chain) > 0
     and exists (select 1 from public.form_submissions where id = rec_id)
     and not exists (select 1 from public.record_approvals
                      where submission_id = rec_id and rule_id = r.id and status in ('waiting', 'pending')) then
    select min((x->>'step')::int) into first_step from jsonb_array_elements(r.approval_chain) x;
    for stp in select * from jsonb_array_elements(r.approval_chain) loop
      insert into public.record_approvals (submission_id, rule_id, step, approver_role, job_role_id, status, due_at)
      values (rec_id, r.id, (stp->>'step')::int, (stp->>'role')::public.app_role,
              nullif(stp->>'job_role_id', '')::uuid,
              case when (stp->>'step')::int = first_step then 'pending' else 'waiting' end,
              case when (stp->>'step')::int = first_step and nullif(stp->>'sla_hours', '') is not null
                   then now() + make_interval(hours => (stp->>'sla_hours')::int) end);
    end loop;
    insert into public.record_events (submission_id, kind, body, actor)
    values (rec_id, 'approval_requested', r.name, null);
  end if;

  for act in select * from jsonb_array_elements(r.actions) loop
    msg := public.workflow_message(coalesce(nullif(act->>'message', ''), r.name), p_record);
    if p_record ? 'reference' and position(coalesce(p_record->>'reference', '') in msg) = 0 then
      msg := (p_record->>'reference') || ': ' || msg;
    end if;
    for recip in select distinct jsonb_array_elements_text(coalesce(act->'recipients', '[]'::jsonb)) loop
      if act->>'type' = 'in_app' then
        insert into public.notifications (user_id, title, body, rule_id, link)
        select x, r.name, msg, r.id, p_record->>'link'
          from public.workflow_recipient_ids(r.module, recip, p_record) x;
      elsif act->>'type' in ('email', 'sms') then
        insert into public.notification_outbox (channel, recipient, subject, body, rule_id, payload)
        select act->>'type', y.addr, r.name, msg, r.id,
               jsonb_strip_nulls(jsonb_build_object('link', p_record->>'link', 'reference', p_record->>'reference', 'module', r.module))
          from (
            select case when act->>'type' = 'email' then p.email else p.phone end as addr
              from public.profiles p
             where p.id in (select public.workflow_recipient_ids(r.module, recip, p_record))
            union all
            select substring(recip from 7) where recip like 'email:%' and act->>'type' = 'email'
          ) y
         where y.addr is not null and y.addr <> '';
      end if;
    end loop;
  end loop;
end $$;

create or replace function public.run_workflow_rules(
  p_module public.workflow_module, p_event public.workflow_trigger,
  p_record jsonb, p_old jsonb default null
) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare
  r       public.workflow_rules%rowtype;
  matched uuid[] := '{}';
begin
  for r in
    select * from public.workflow_rules
     where module = p_module and trigger_event = p_event and is_enabled and archived_at is null
     order by priority, created_at
  loop
    continue when not public.workflow_rule_matches(r, p_event, p_record, p_old);
    matched := matched || r.id;
    perform public.fire_workflow_rule(r, p_record);
  end loop;
  return matched;
end $$;

revoke execute on function public.run_workflow_rules(public.workflow_module, public.workflow_trigger, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.fire_workflow_rule(public.workflow_rules, jsonb) from public, anon, authenticated;
revoke execute on function public.workflow_recipient_ids(public.workflow_module, text, jsonb) from public, anon, authenticated;
revoke execute on function public.workflow_record(public.workflow_module, jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Events from the non-form modules
-- -----------------------------------------------------------------------------
create or replace function public.new_status_changed(n jsonb, o jsonb)
returns boolean language sql immutable as $$
  select (n->>'status') is distinct from (o->>'status')
$$;

create or replace function public.workflow_emit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m   public.workflow_module := tg_argv[0]::public.workflow_module;
  rec jsonb := public.workflow_record(m, to_jsonb(new));
  old_rec jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.run_workflow_rules(m, 'record_created', rec, null);
    perform public.run_workflow_rules(m, 'field_condition', rec, null);
    return null;
  end if;
  old_rec := public.workflow_record(m, to_jsonb(old));
  if public.new_status_changed(to_jsonb(new), to_jsonb(old)) then
    perform public.run_workflow_rules(m, 'status_changed', rec, old_rec);
  end if;
  perform public.run_workflow_rules(m, 'field_condition', rec, old_rec);
  return null;
end $$;
revoke execute on function public.workflow_emit() from public, anon, authenticated;

create trigger investigations_workflow after insert or update on public.investigations
  for each row execute function public.workflow_emit('investigation');
create trigger actions_workflow after insert or update on public.actions
  for each row execute function public.workflow_emit('action');
create trigger vehicles_workflow after insert or update on public.vehicles
  for each row execute function public.workflow_emit('vehicle');
create trigger scaffolds_workflow after insert or update on public.scaffolds
  for each row execute function public.workflow_emit('scaffold');
create trigger worker_tickets_workflow after insert or update on public.worker_tickets
  for each row execute function public.workflow_emit('training');

-- -----------------------------------------------------------------------------
-- Scheduled checks: due soon, overdue, ticket expiring
-- -----------------------------------------------------------------------------
create table public.workflow_rule_runs (
  rule_id   uuid not null references public.workflow_rules(id) on delete cascade,
  record_id uuid not null,
  run_key   text not null,
  fired_at  timestamptz not null default now(),
  primary key (rule_id, record_id, run_key)
);
alter table public.workflow_rule_runs enable row level security;
revoke all on public.workflow_rule_runs from anon, authenticated;
grant select on public.workflow_rule_runs to authenticated;
create policy rule_runs_leader_select on public.workflow_rule_runs for select using (public.is_leader());

-- The records a scheduled rule looks at, each with the key it fires once for.
--   due_soon        {"days": 3}      due within N days (actions, investigations,
--                                    scaffold inspections or defects, tickets)
--   record_overdue  {"days": 0}      past due by more than N days; forms:
--                   {"status": "submitted", "after_hours": 24} stuck in a status;
--                   vehicles: {"after_hour": 10} no pre-start by that hour today
--   ticket_expiring {"days": 30}     licences/tickets expiring within N days
--   Scaffolds: {"applies_to": "defects"} checks open defects instead of inspections.
create or replace function public.workflow_scheduled_items(r public.workflow_rules)
returns table (rec jsonb, run_key text)
language plpgsql stable security definer set search_path = public as $$
declare
  cfg   jsonb := coalesce(r.trigger_config, '{}'::jsonb);
  today date := public.perth_today();
  ev    public.workflow_trigger := r.trigger_event;
  n     int := coalesce(nullif(cfg->>'days', '')::int, nullif(cfg->>'days_before', '')::int,
                        case ev when 'due_soon' then 3 when 'ticket_expiring' then 30 else 0 end);
  lo date; hi date;
begin
  if ev = 'due_soon' or ev = 'ticket_expiring' then
    lo := today; hi := today + n;
  elsif ev = 'record_overdue' then
    lo := null; hi := today - n - 1;
  else
    return;
  end if;

  if r.module = 'action' then
    return query
      select public.workflow_record('action', to_jsonb(a)), ev::text || ':' || a.due_date
        from public.actions a
       where a.status = 'open' and a.archived_at is null
         and a.due_date <= hi and (lo is null or a.due_date >= lo);
  elsif r.module = 'investigation' then
    return query
      select public.workflow_record('investigation', to_jsonb(i)), ev::text || ':' || i.due_date
        from public.investigations i
       where i.status <> 'closed' and i.archived_at is null and i.due_date is not null
         and i.due_date <= hi and (lo is null or i.due_date >= lo);
  elsif r.module = 'scaffold' and cfg->>'applies_to' = 'defects' then
    return query
      select public.workflow_record('scaffold', to_jsonb(s))
             || jsonb_build_object('id', d.id, 'reference', d.reference, 'title', coalesce(d.item_label, 'Defect') || ' – ' || s.scaffold_number,
                                   'due_date', d.due_date, '_assignee', d.owner_id, 'defect', d.description, 'status', d.status),
             ev::text || ':' || d.due_date
        from public.scaffold_defects d join public.scaffolds s on s.id = d.scaffold_id
       where d.status = 'open' and d.archived_at is null and d.due_date is not null
         and d.due_date <= hi and (lo is null or d.due_date >= lo);
  elsif r.module = 'scaffold' then
    return query
      select public.workflow_record('scaffold', to_jsonb(s)), ev::text || ':' || s.next_inspection_due
        from public.scaffolds s
       where s.status <> 'dismantled' and s.archived_at is null and s.next_inspection_due is not null
         and s.next_inspection_due <= hi and (lo is null or s.next_inspection_due >= lo);
  elsif r.module = 'training' then
    if ev = 'due_soon' then ev := 'ticket_expiring'; end if;
    return query
      select public.workflow_record('training', to_jsonb(t)), ev::text || ':' || t.expires_on
        from public.worker_tickets t join public.profiles p on p.id = t.profile_id and p.is_active
       where t.expires_on is not null and t.expires_on <= hi and (lo is null or t.expires_on >= lo);
  elsif r.module = 'vehicle' then
    if ev = 'record_overdue'
       and extract(hour from now() at time zone 'Australia/Perth') >= coalesce(nullif(cfg->>'after_hour', '')::int, 10)
       and extract(isodow from today) <= coalesce(nullif(cfg->>'last_weekday', '')::int, 5) then
      return query
        select public.workflow_record('vehicle', to_jsonb(v)) || jsonb_build_object('status', v.status),
               'prestart:' || today
          from public.vehicles v
         where v.is_active and v.archived_at is null and v.daily_prestart_required and v.status = 'in_service'
           and not exists (select 1 from public.form_submissions f
                            where f.vehicle_id = v.id and f.module = 'plant_prestart' and f.record_date = today);
    end if;
  elsif ev = 'record_overdue' then
    -- Form records sitting in a status too long.
    return query
      select (to_jsonb(f) - 'answers') || f.summary || jsonb_build_object('link', '/records/' || f.id),
             'stuck:' || f.status || ':' || f.last_status_change_at
        from public.form_submissions f
       where f.module = r.module and f.archived_at is null and f.status <> 'draft'
         and (coalesce(cfg->>'status', '') = '' and not public.pipeline_status_is_terminal(f.module, f.status)
              or f.status = cfg->>'status')
         and f.last_status_change_at < now() - make_interval(hours => coalesce(nullif(cfg->>'after_hours', '')::int, 24));
  end if;
end $$;

create or replace function public.pipeline_status_is_terminal(p_module public.workflow_module, p_status text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (x->>'is_terminal')::boolean from public.workflow_pipelines wp, jsonb_array_elements(wp.statuses) x
                    where wp.module = p_module and x->>'key' = p_status limit 1), false)
$$;

-- Runs from pg_cron every hour; Admin/HSET can also run it from Workflow Settings.
create or replace function public.run_scheduled_workflows()
returns int language plpgsql security definer set search_path = public as $$
declare
  r     public.workflow_rules%rowtype;
  item  record;
  fired int := 0;
  ok    boolean;
begin
  if not (public.is_service_context() or public.is_leader()) then
    raise exception 'Only Admin or HSET can run the scheduled checks';
  end if;
  for r in select * from public.workflow_rules
            where is_enabled and archived_at is null and trigger_event in ('record_overdue', 'due_soon', 'ticket_expiring')
            order by priority, created_at loop
    for item in select * from public.workflow_scheduled_items(r) loop
      continue when not public.workflow_condition_holds(r.trigger_config, item.rec);
      insert into public.workflow_rule_runs (rule_id, record_id, run_key)
      values (r.id, (item.rec->>'id')::uuid, item.run_key)
      on conflict do nothing
      returning true into ok;
      if ok then
        perform public.fire_workflow_rule(r, item.rec);
        fired := fired + 1;
      end if;
      ok := null;
    end loop;
  end loop;
  return fired;
end $$;
revoke execute on function public.run_scheduled_workflows() from public, anon;
grant execute on function public.run_scheduled_workflows() to authenticated;
revoke execute on function public.workflow_scheduled_items(public.workflow_rules) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'run-scheduled-workflows') then
      perform cron.schedule('run-scheduled-workflows', '12 * * * *', 'select public.run_scheduled_workflows()');
    end if;
  end if;
end $$;

-- Admin dry run now understands the new triggers and conditions.
create or replace function public.test_workflow_rules(
  p_module public.workflow_module, p_event public.workflow_trigger,
  p_record jsonb, p_old jsonb default null
) returns setof public.workflow_rules
language sql stable security invoker as $$
  select r.* from public.workflow_rules r
   where r.module = p_module and r.is_enabled and r.archived_at is null
     and public.workflow_rule_matches(r, p_event, p_record, p_old)
   order by r.priority, r.created_at
$$;
