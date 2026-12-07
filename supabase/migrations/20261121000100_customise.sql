-- =============================================================================
-- Customisation release
--   * Modules & menus: every module can be renamed, reordered, hidden from the
--     menu or switched off (app_modules).
--   * Access profiles: each person gets a level per module (0 none, 1 view,
--     2 contribute, 3 manage on their projects, 4 full / all projects). Levels
--     come from the person's own tweaks, then their access profile, then the
--     editable default profile for their role. Admin is always 4.
--     Every module table's security rules now check the level, so a profile can
--     both take access away and grant more. Defaults match the old role rules.
--     Whatever is assigned to you (an action, an investigation you lead, a
--     defect you own, the vehicle you operate) stays visible to you.
--   * Custom fields on people, projects, vehicles, actions, investigations and
--     scaffolds (custom_fields + a custom jsonb column on each).
--   * Status labels/colours for investigations, actions, vehicles and scaffolds,
--     and default due times for actions, investigations and scaffold defects.
-- =============================================================================

-- Small helper used only while this migration runs: rewrite part of an
-- existing function and fail loudly if the text to change isn't there.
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
-- Modules & menus
-- -----------------------------------------------------------------------------
create table public.app_modules (
  key          text primary key check (key in (
                 'safety_event', 'investigation', 'action', 'audit', 'field_leadership', 'risk_assessment',
                 'daily_field_report', 'timesheet', 'plant_prestart', 'vehicle', 'scaffold', 'training',
                 'people', 'projects', 'approvals')),
  label        text not null check (length(trim(label)) between 1 and 40),
  description  text,
  enabled      boolean not null default true,
  show_in_menu boolean not null default true,
  sort_order   int not null default 100,
  updated_by   uuid references public.profiles(id) on delete set null,
  updated_at   timestamptz not null default now()
);
create trigger app_modules_updated before update on public.app_modules
  for each row execute function public.set_updated_at();

insert into public.app_modules (key, label, description, sort_order) values
  ('safety_event',       'Safety Events',        'Incidents, near misses and hazards', 10),
  ('investigation',      'Investigations',       'Incident investigations and review', 20),
  ('action',             'Actions',              'Corrective actions with close-out evidence', 30),
  ('audit',              'Audits & Inspections', 'Site audits and inspections', 40),
  ('field_leadership',   'Field Leadership',     'Toolbox talks, safety walks, CCVs', 50),
  ('risk_assessment',    'Risk Assessments',     'Take 5s, JHAs and risk assessments', 60),
  ('daily_field_report', 'Daily Field Reports',  'Crew, hours, plant and progress', 70),
  ('timesheet',          'Timesheets',           'Hours worked', 80),
  ('plant_prestart',     'Pre-Starts',           'Plant and vehicle pre-start checks', 90),
  ('vehicle',            'Vehicles & Plant',     'Vehicle and plant register', 100),
  ('scaffold',           'Scaffolds',            'Scaffold register, inspections, tags and defects', 110),
  ('training',           'Licences & Tickets',   'Licences, tickets and inductions', 120),
  ('people',             'People',               'People directory and teams', 130),
  ('projects',           'Projects & Sites',     'Projects and sites', 140),
  ('approvals',          'Approvals',            'Approval steps waiting for a decision', 150);

alter table public.app_modules enable row level security;
revoke all on public.app_modules from anon, authenticated;
grant select, update on public.app_modules to authenticated;
create policy app_modules_select on public.app_modules for select using (public.current_role_name() is not null);
create policy app_modules_admin_update on public.app_modules for update using (public.is_admin()) with check (public.is_admin());

-- Home screen tiles per role and default due times.
alter table public.app_settings
  add column home_tiles             jsonb not null default '{}'::jsonb check (jsonb_typeof(home_tiles) = 'object'),
  add column action_due_days        int not null default 7  check (action_due_days between 1 and 365),
  add column investigation_due_days int not null default 14 check (investigation_due_days between 1 and 365),
  add column defect_due_days        int not null default 7  check (defect_due_days between 1 and 365);

-- -----------------------------------------------------------------------------
-- Access profiles and levels
-- -----------------------------------------------------------------------------
-- The built-in defaults, used when nothing else sets a level. They reproduce
-- the access each role had before this release.
create or replace function public.role_default_level(p_role public.app_role, p_module text)
returns int language sql immutable as $$
  select case
    when p_role in ('admin', 'hset', 'leader') then 4
    when p_role in ('project_manager', 'supervisor') then 3
    when p_module in ('investigation', 'field_leadership', 'audit', 'people', 'approvals') then 0
    else 2
  end
$$;

create table public.access_profiles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 60),
  description text,
  -- The editable default for a role (one per role); custom profiles have none.
  base_role   public.app_role unique,
  levels      jsonb not null default '{}'::jsonb,
  archived_at timestamptz,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint levels_is_object check (jsonb_typeof(levels) = 'object'),
  constraint no_admin_profile check (base_role is distinct from 'admin')
);
create unique index access_profiles_name on public.access_profiles (lower(name)) where archived_at is null;
create trigger access_profiles_updated before update on public.access_profiles
  for each row execute function public.set_updated_at();

-- Levels must be 0-4 for known modules.
create or replace function public.valid_levels(p jsonb)
returns boolean language sql stable set search_path = public as $$
  select jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_each(p) e
     where not exists (select 1 from public.app_modules m where m.key = e.key)
        or jsonb_typeof(e.value) <> 'number'
        or e.value::text !~ '^[0-4]$')
$$;

create or replace function public.access_profile_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.valid_levels(new.levels) then
    raise exception 'Access levels must be 0 to 4 for known modules';
  end if;
  if tg_op = 'UPDATE' then
    new.base_role := old.base_role;
    if old.base_role is not null and new.archived_at is not null then
      raise exception 'The default profile for a role can''t be archived';
    end if;
  end if;
  return new;
end $$;
create trigger access_profile_before_write before insert or update on public.access_profiles
  for each row execute function public.access_profile_before_write();

insert into public.access_profiles (name, description, base_role, levels, created_by)
select 'Default – ' || r.label, 'Starting access for everyone with the ' || r.label || ' role', r.role,
       (select jsonb_object_agg(m.key, public.role_default_level(r.role, m.key)) from public.app_modules m), null
  from (values ('hset'::public.app_role, 'HSET'), ('project_manager', 'Project Manager'),
               ('supervisor', 'Supervisor'), ('worker', 'Worker')) r(role, label);

alter table public.profiles
  add column access_profile_id uuid references public.access_profiles(id) on delete set null,
  add column access_overrides  jsonb not null default '{}'::jsonb,
  add column custom            jsonb not null default '{}'::jsonb,
  add constraint access_overrides_is_object check (jsonb_typeof(access_overrides) = 'object'),
  add constraint profiles_custom_is_object check (jsonb_typeof(custom) = 'object');

-- A person's level in a module: own tweaks → chosen profile → role default
-- profile → built-in default. Admin is always 4; a switched-off module is 0.
create or replace function public.module_level(p_module text, p_user uuid default auth.uid())
returns int language sql stable security definer set search_path = public as $$
  select case
    when p.id is null or not p.is_active then 0
    when p.role = 'admin' then 4
    when not coalesce(m.enabled, true) then 0
    else least(4, greatest(0, coalesce(
           (p.access_overrides->>p_module)::int,
           (ap.levels->>p_module)::int,
           (sp.levels->>p_module)::int,
           public.role_default_level(p.role, p_module))))
  end
  from (select 1) one
  left join public.profiles p on p.id = p_user
  left join public.app_modules m on m.key = p_module
  left join public.access_profiles ap on ap.id = p.access_profile_id and ap.archived_at is null
  left join public.access_profiles sp on sp.base_role = p.role
$$;

-- All of the current user's levels at once (one lookup per query in row rules).
create or replace function public.my_module_levels()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(m.key, public.module_level(m.key)), '{}'::jsonb) from public.app_modules m
$$;

create or replace function public.module_full(p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.module_level(p_module) >= 4
$$;
create or replace function public.module_manage(p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.module_level(p_module) >= 3
$$;
grant execute on function public.module_level(text, uuid), public.my_module_levels(), public.module_full(text), public.module_manage(text) to authenticated;

alter table public.access_profiles enable row level security;
revoke all on public.access_profiles from anon, authenticated;
grant select, insert, update on public.access_profiles to authenticated;
create policy access_profiles_select on public.access_profiles for select using (public.current_role_name() is not null);
create policy access_profiles_admin_insert on public.access_profiles for insert with check (public.is_admin() and base_role is null);
create policy access_profiles_admin_update on public.access_profiles for update using (public.is_admin()) with check (public.is_admin());

-- Only admins change access; people may edit their own "self-editable" custom fields.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_service_context() and not public.is_admin() then
    if new.role is distinct from old.role
       or new.organization_id is distinct from old.organization_id
       or new.job_role_id is distinct from old.job_role_id
       or new.employee_number is distinct from old.employee_number
       or new.start_date is distinct from old.start_date
       or new.is_scaffold_inspector is distinct from old.is_scaffold_inspector
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.access_profile_id is distinct from old.access_profile_id
       or new.access_overrides is distinct from old.access_overrides then
      raise exception 'Only admins can change role, company, position, employee ID, start date, inspector status, access or account status';
    end if;
    if new.custom is distinct from old.custom and exists (
         select 1 from (select key from jsonb_each(new.custom) union select key from jsonb_each(old.custom)) k
          where (new.custom->k.key) is distinct from (old.custom->k.key)
            and not exists (select 1 from public.custom_fields f
                             where f.entity = 'person' and f.key = k.key and f.self_editable and f.archived_at is null)) then
      raise exception 'Only admins can change those details';
    end if;
  end if;
  if new.access_overrides is distinct from old.access_overrides and not public.valid_levels(new.access_overrides) then
    raise exception 'Access levels must be 0 to 4 for known modules';
  end if;

  if old.role = 'admin' and old.is_active
     and (new.role <> 'admin' or not new.is_active)
     and (select count(*) from public.profiles where role = 'admin' and is_active and id <> old.id) = 0 then
    raise exception 'Cannot remove the last active admin';
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Custom fields
-- -----------------------------------------------------------------------------
create table public.custom_fields (
  id              uuid primary key default gen_random_uuid(),
  entity          text not null check (entity in ('person', 'project', 'vehicle', 'action', 'investigation', 'scaffold')),
  key             text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label           text not null check (length(trim(label)) between 1 and 60),
  field_type      text not null check (field_type in ('text', 'long_text', 'number', 'date', 'yes_no', 'select', 'multi_select', 'email', 'phone', 'url')),
  options         jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  lookup_list_key text references public.lookup_lists(key) on delete set null,
  required        boolean not null default false,
  help_text       text,
  self_editable   boolean not null default false,
  sort_order      int not null default 100,
  archived_at     timestamptz,
  created_by      uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (entity, key)
);
create trigger custom_fields_updated before update on public.custom_fields
  for each row execute function public.set_updated_at();
create or replace function public.custom_field_before_update()
returns trigger language plpgsql as $$
begin
  -- The key is what stored values point at, so it never changes.
  new.entity := old.entity;
  new.key := old.key;
  return new;
end $$;
create trigger custom_field_before_update before update on public.custom_fields
  for each row execute function public.custom_field_before_update();

alter table public.custom_fields enable row level security;
revoke all on public.custom_fields from anon, authenticated;
grant select, insert, update on public.custom_fields to authenticated;
create policy custom_fields_select on public.custom_fields for select using (public.current_role_name() is not null);
create policy custom_fields_leader_insert on public.custom_fields for insert with check (public.is_leader());
create policy custom_fields_leader_update on public.custom_fields for update using (public.is_leader()) with check (public.is_leader());

alter table public.projects      add column custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');
alter table public.vehicles      add column custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');
alter table public.actions       add column custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');
alter table public.investigations add column custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');
alter table public.scaffolds     add column custom jsonb not null default '{}'::jsonb check (jsonb_typeof(custom) = 'object');

-- -----------------------------------------------------------------------------
-- Records (forms): levels per module
-- -----------------------------------------------------------------------------
create or replace function public.can_see_submission(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.form_submissions s
     where s.id = p_id and (
           public.module_level(s.module::text) >= 4
        or (s.submitted_by = auth.uid() and public.module_level(s.module::text) >= 1)
        or (public.module_level(s.module::text) >= 3
            and s.project_id in (select public.my_project_ids())
            and (public.is_internal_user() or s.organization_id = public.current_org_id()))))
$$;

drop policy submissions_select on public.form_submissions;
create policy submissions_select on public.form_submissions for select using (
     coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 4
  or (submitted_by = auth.uid() and coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 1)
  or (coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 3
      and project_id in (select public.my_project_ids())
      and (public.is_internal_user() or organization_id = public.current_org_id())));

drop policy submissions_insert on public.form_submissions;
create policy submissions_insert on public.form_submissions for insert with check (
      public.current_role_name() is not null
  and coalesce(submitted_by, auth.uid()) = auth.uid()
  and (organization_id is null or organization_id = public.current_org_id())
  and (project_id is null or public.can_access_project(project_id))
  and coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 2);

drop policy submissions_update on public.form_submissions;
create policy submissions_update on public.form_submissions for update using (
     coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 4
  or (submitted_by = auth.uid() and status in ('draft', 'rejected', 'returned')
      and coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 2))
with check (
     coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 4
  or (submitted_by = auth.uid() and organization_id = public.current_org_id()
      and coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 2));

-- Status moves beyond draft/submitted: full access in that module (was Admin/HSET).
select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
  $p$privileged boolean := public.is_service_context() or public.is_leader()$p$,
  $p$privileged boolean := public.is_service_context()$p$);
select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
  $p$  if (tg_op = 'INSERT' or new.status is distinct from old.status) and not privileged$p$,
  $p$  privileged := privileged or public.module_full(new.module::text);
  if (tg_op = 'INSERT' or new.status is distinct from old.status) and not privileged$p$);

-- Approvals: needs the Approvals module; full access in the record's module can decide any step.
select pg_temp.patch_fn('public.decide_approval(uuid, text, text)'::regprocedure,
  $p$  if not (public.is_leader()
          or (public.current_role_name() = a.approver_role$p$,
  $p$  if public.module_level('approvals') < 2 then
    raise exception 'You don''t have access to approvals';
  end if;
  if not (public.module_full((select module::text from public.form_submissions where id = a.submission_id))
          or (public.current_role_name() = a.approver_role$p$);

-- -----------------------------------------------------------------------------
-- Investigations
-- -----------------------------------------------------------------------------
drop policy investigations_select on public.investigations;
create policy investigations_select on public.investigations for select using (
     (select public.module_level('investigation')) >= 4
  or lead_id = auth.uid()
  or ((select public.module_level('investigation')) >= 1 and public.can_see_submission(incident_id)));
drop policy investigations_insert on public.investigations;
create policy investigations_insert on public.investigations for insert with check (
     (select public.module_level('investigation')) >= 4
  or ((select public.module_level('investigation')) >= 3 and public.can_see_submission(incident_id)));
drop policy investigations_update on public.investigations;
create policy investigations_update on public.investigations for update using (
     (select public.module_level('investigation')) >= 4
  or lead_id = auth.uid()
  or ((select public.module_level('investigation')) >= 3 and public.can_see_submission(incident_id)))
with check (
     (select public.module_level('investigation')) >= 4
  or lead_id = auth.uid()
  or ((select public.module_level('investigation')) >= 3 and public.can_see_submission(incident_id)));

select pg_temp.patch_fn('public.investigation_before_write()'::regprocedure,
  $p$public.is_leader() or (public.is_project_lead() and public.can_see_submission(old.incident_id))$p$,
  $p$public.module_full('investigation') or (public.module_manage('investigation') and public.can_see_submission(old.incident_id))$p$);
select pg_temp.patch_fn('public.investigation_before_write()'::regprocedure,
  $p$if not public.is_leader() then raise exception 'Only Admin or HSET can reopen$p$,
  $p$if not public.module_full('investigation') then raise exception 'Only Admin or HSET can reopen$p$);
select pg_temp.patch_fn('public.investigation_before_write()'::regprocedure,
  $p$coalesce(inc.record_date, public.perth_today()) + 14$p$,
  $p$coalesce(inc.record_date, public.perth_today()) + coalesce((select investigation_due_days from public.app_settings where id = 1), 14)$p$);

-- -----------------------------------------------------------------------------
-- Actions
-- -----------------------------------------------------------------------------
drop policy actions_select on public.actions;
create policy actions_select on public.actions for select using (
     (select public.module_level('action')) >= 4
  or assignee_id = auth.uid() or raised_by = auth.uid()
  or ((select public.module_level('action')) >= 1 and (
        (submission_id is not null and public.can_see_submission(submission_id))
     or (investigation_id is not null and exists (select 1 from public.investigations i where i.id = actions.investigation_id)))));
drop policy actions_insert on public.actions;
create policy actions_insert on public.actions for insert with check (
  (select public.module_level('action')) >= 2 and (
       (select public.module_level('action')) >= 4
    or (submission_id is not null and public.can_see_submission(submission_id))
    or (investigation_id is not null and exists (select 1 from public.investigations i where i.id = actions.investigation_id))));
drop policy actions_update on public.actions;
create policy actions_update on public.actions for update using (
     (select public.module_level('action')) >= 4
  or assignee_id = auth.uid() or raised_by = auth.uid()
  or ((select public.module_level('action')) >= 3 and project_id in (select public.my_project_ids())))
with check (true);

select pg_temp.patch_fn('public.action_before_write()'::regprocedure,
  $p$manager := public.is_leader() or old.raised_by = me
             or (public.is_project_lead() and old.project_id in (select public.my_project_ids()));$p$,
  $p$manager := public.module_full('action') or old.raised_by = me
             or (public.module_manage('action') and old.project_id in (select public.my_project_ids()));$p$);
select pg_temp.patch_fn('public.can_assign_action(uuid, uuid)'::regprocedure,
  $p$public.is_leader()$p$, $p$public.module_full('action')$p$);
select pg_temp.patch_fn('public.can_see_action(uuid)'::regprocedure,
  $p$public.is_leader()$p$, $p$public.module_full('action')$p$);

-- -----------------------------------------------------------------------------
-- Vehicles & plant
-- -----------------------------------------------------------------------------
drop policy vehicles_select on public.vehicles;
create policy vehicles_select on public.vehicles for select using (
     (select public.module_level('vehicle')) >= 4
  or operator_id = auth.uid()
  or ((select public.module_level('vehicle')) >= 1
      and project_id is not null and public.can_access_project(project_id)
      and (public.is_internal_user() or (operator_id is not null and public.can_see_person(operator_id)))));
drop policy vehicles_insert on public.vehicles;
create policy vehicles_insert on public.vehicles for insert with check ((select public.module_level('vehicle')) >= 4);
drop policy vehicles_update on public.vehicles;
create policy vehicles_update on public.vehicles for update using (
     (select public.module_level('vehicle')) >= 4
  or ((select public.module_level('vehicle')) >= 3 and project_id in (select public.my_project_ids())
      and (public.is_internal_user() or (operator_id is not null and public.can_see_person(operator_id)))))
with check (
     (select public.module_level('vehicle')) >= 4
  or ((select public.module_level('vehicle')) >= 3 and project_id in (select public.my_project_ids())
      and (public.is_internal_user() or (operator_id is not null and public.can_see_person(operator_id)))));

-- -----------------------------------------------------------------------------
-- Scaffolds
-- -----------------------------------------------------------------------------
drop policy scaffolds_select on public.scaffolds;
create policy scaffolds_select on public.scaffolds for select using (
     (select public.module_level('scaffold')) >= 4
  or ((select public.module_level('scaffold')) >= 1 and project_id in (select public.my_project_ids())));
drop policy scaffolds_insert on public.scaffolds;
create policy scaffolds_insert on public.scaffolds for insert with check (
     (select public.module_level('scaffold')) >= 4
  or ((select public.module_level('scaffold')) >= 3 and project_id in (select public.my_project_ids())));
drop policy scaffolds_update on public.scaffolds;
create policy scaffolds_update on public.scaffolds for update using (
     (select public.module_level('scaffold')) >= 4
  or ((select public.module_level('scaffold')) >= 3 and project_id in (select public.my_project_ids())))
with check (
     (select public.module_level('scaffold')) >= 4
  or ((select public.module_level('scaffold')) >= 3 and project_id in (select public.my_project_ids())));

drop policy scaffold_inspections_insert on public.scaffold_inspections;
create policy scaffold_inspections_insert on public.scaffold_inspections for insert with check (
  (select public.module_level('scaffold')) >= 2 and public.can_inspect_scaffolds()
  and exists (select 1 from public.scaffolds s where s.id = scaffold_inspections.scaffold_id and s.archived_at is null));

drop policy scaffold_defects_select on public.scaffold_defects;
create policy scaffold_defects_select on public.scaffold_defects for select using (
  owner_id = auth.uid() or exists (select 1 from public.scaffolds s where s.id = scaffold_defects.scaffold_id));
drop policy scaffold_defects_update on public.scaffold_defects;
create policy scaffold_defects_update on public.scaffold_defects for update using (
     (select public.module_level('scaffold')) >= 4 or owner_id = auth.uid()
  or ((select public.module_level('scaffold')) >= 3 and project_id in (select public.my_project_ids())))
with check (
     (select public.module_level('scaffold')) >= 4 or owner_id = auth.uid()
  or ((select public.module_level('scaffold')) >= 3 and project_id in (select public.my_project_ids())));

drop policy scaffold_tag_prints_insert on public.scaffold_tag_prints;
create policy scaffold_tag_prints_insert on public.scaffold_tag_prints for insert with check (
  (select public.module_level('scaffold')) >= 2
  and exists (select 1 from public.scaffolds s where s.id = scaffold_tag_prints.scaffold_id));

select pg_temp.patch_fn('public.scaffold_before_write()'::regprocedure,
  $p$if new.project_id is distinct from old.project_id and not public.is_leader() then$p$,
  $p$if new.project_id is distinct from old.project_id and not public.module_full('scaffold') then$p$);
select pg_temp.patch_fn('public.scaffold_inspection_after_insert()'::regprocedure,
  $p$(new.signed_at at time zone 'Australia/Perth')::date + 7)$p$,
  $p$(new.signed_at at time zone 'Australia/Perth')::date + coalesce((select defect_due_days from public.app_settings where id = 1), 7))$p$);

-- -----------------------------------------------------------------------------
-- Licences & tickets
-- -----------------------------------------------------------------------------
drop policy tickets_select on public.worker_tickets;
drop policy tickets_write on public.worker_tickets;
create policy tickets_select on public.worker_tickets for select using (
     (select public.module_level('training')) >= 4
  or (profile_id = auth.uid() and (select public.module_level('training')) >= 1)
  or ((select public.module_level('training')) >= 3 and public.can_see_person(profile_id)));
create policy tickets_insert on public.worker_tickets for insert with check (
     (select public.module_level('training')) >= 4
  or (profile_id = auth.uid() and public.current_role_name() is not null and (select public.module_level('training')) >= 2));
create policy tickets_update on public.worker_tickets for update using (
     (select public.module_level('training')) >= 4
  or (profile_id = auth.uid() and (select public.module_level('training')) >= 2))
with check (
     (select public.module_level('training')) >= 4
  or (profile_id = auth.uid() and public.current_role_name() is not null and (select public.module_level('training')) >= 2));

select pg_temp.patch_fn('public.worker_ticket_set_org()'::regprocedure,
  $p$not public.is_leader()$p$, $p$not public.module_full('training')$p$);

-- -----------------------------------------------------------------------------
-- Status labels and colours for the fixed-status modules (keys can't change)
-- -----------------------------------------------------------------------------
alter table public.workflow_pipelines add column locked boolean not null default false;

insert into public.workflow_pipelines (module, statuses, locked) values
  ('investigation', '[{"key":"open","label":"Open","color":"red","is_terminal":false},
                      {"key":"in_progress","label":"In progress","color":"amber","is_terminal":false},
                      {"key":"review","label":"In review","color":"blue","is_terminal":false},
                      {"key":"closed","label":"Closed","color":"green","is_terminal":true}]', true),
  ('action',        '[{"key":"open","label":"Open","color":"blue","is_terminal":false},
                      {"key":"closed","label":"Closed","color":"green","is_terminal":true},
                      {"key":"cancelled","label":"Cancelled","color":"slate","is_terminal":true}]', true),
  ('vehicle',       '[{"key":"in_service","label":"In service","color":"green","is_terminal":false},
                      {"key":"out_of_service","label":"Out of service","color":"red","is_terminal":false}]', true),
  ('scaffold',      '[{"key":"safe","label":"Safe for Use","color":"green","is_terminal":false},
                      {"key":"restricted","label":"Restricted Use","color":"amber","is_terminal":false},
                      {"key":"unsafe","label":"Unsafe – Do Not Use","color":"red","is_terminal":false},
                      {"key":"dismantled","label":"Dismantled","color":"slate","is_terminal":true}]', true)
on conflict (module) do nothing;
update public.workflow_pipelines set locked = true where module = 'training';

create or replace function public.pipeline_before_update()
returns trigger language plpgsql as $$
begin
  if old.locked then
    new.locked := true;
    if (select array_agg(x->>'key' order by x->>'key') from jsonb_array_elements(new.statuses) x)
       is distinct from (select array_agg(x->>'key' order by x->>'key') from jsonb_array_elements(old.statuses) x) then
      raise exception 'These statuses are built in: you can rename and recolour them, but not add or remove them';
    end if;
  end if;
  return new;
end $$;
create trigger pipeline_before_update before update on public.workflow_pipelines
  for each row execute function public.pipeline_before_update();

-- -----------------------------------------------------------------------------
-- Change history for the new settings tables
-- -----------------------------------------------------------------------------
create trigger app_modules_audit after insert or update on public.app_modules
  for each row execute function public.audit_row();
create trigger access_profiles_audit after insert or update on public.access_profiles
  for each row execute function public.audit_row();
create trigger custom_fields_audit after insert or update on public.custom_fields
  for each row execute function public.audit_row();

revoke execute on function public.role_default_level(public.app_role, text) from public, anon;
grant execute on function public.role_default_level(public.app_role, text) to authenticated;
