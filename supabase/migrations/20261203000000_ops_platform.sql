-- =============================================================================
-- Ops platform
--   * Three roles in the app: User (worker), Manager (project_manager) and
--     Administrator (admin). HSET and Supervisor people become Managers; HSET
--     people keep full Safety access through the "HSE Manager" access profile.
--   * Org chart: every person can have a direct manager. Managers see and act
--     on their whole reporting line (team actions, team records, approvals).
--   * Actions can be raised on their own, or against a plant item or scaffold.
--   * Plant & Equipment: categories, compliance due dates, service records.
--   * Wellbeing: private fit-for-work check-ins, support and resources.
-- No rows are deleted.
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
-- Modules: add Wellbeing, rename to the new menu (only names nobody changed)
-- -----------------------------------------------------------------------------
alter table public.app_modules drop constraint app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check check (key in (
  'safety_event', 'investigation', 'action', 'audit', 'field_leadership', 'risk_assessment',
  'daily_field_report', 'timesheet', 'plant_prestart', 'vehicle', 'scaffold', 'training',
  'people', 'projects', 'approvals', 'wellbeing'));

insert into public.app_modules (key, label, description, sort_order)
values ('wellbeing', 'Wellbeing', 'Fit-for-work check-ins, support and resources', 160)
on conflict (key) do nothing;

update public.app_modules m
   set label = v.new_label, description = v.new_description
  from (values
    ('safety_event',       'Safety Events',        'Incidents',             'Incidents, near misses and hazards'),
    ('audit',              'Audits & Inspections', 'Inspections',           'Site and workplace inspections'),
    ('field_leadership',   'Field Leadership',     'Field Leadership',      'Safety walks and critical control verifications (CCVs)'),
    ('daily_field_report', 'Daily Field Reports',  'Daily Work Log',        'Shift, crew, plant, task progress and delays'),
    ('vehicle',            'Vehicles & Plant',     'Plant & Equipment',     'Mobile plant, vehicles, ladders and electrical equipment'),
    ('scaffold',           'Scaffolds',            'Scaffolding',           'Scaffold register, handovers, inspections and tags'),
    ('training',           'Licences & Tickets',   'Training & Competency', 'Tickets, licences, inductions and VOCs')
  ) v(key, old_label, new_label, new_description)
 where m.key = v.key and m.label = v.old_label;

-- -----------------------------------------------------------------------------
-- Role defaults
--   Manager: manage (3) everywhere in their projects and team; full (4) for
--            plant and projects so they can add assets and set up jobs.
--   User:    contribute (2): complete pre-starts, log safety forms, work their
--            own actions; view (1) plant, projects and people; no investigations
--            or approvals.
-- -----------------------------------------------------------------------------
create or replace function public.role_default_level(p_role public.app_role, p_module text)
returns int language sql immutable set search_path = public as $$
  select case
    when p_role in ('admin', 'hset', 'leader') then 4
    when p_role in ('project_manager', 'supervisor') then
      case when p_module in ('vehicle', 'projects') then 4 else 3 end
    when p_module in ('investigation', 'approvals') then 0
    when p_module in ('vehicle', 'projects', 'people') then 1
    else 2
  end
$$;

update public.access_profiles
   set name = 'Default – Manager',
       description = 'Starting access for everyone with the Manager role',
       levels = (select jsonb_object_agg(m.key, public.role_default_level('project_manager', m.key)) from public.app_modules m)
 where base_role = 'project_manager';
update public.access_profiles
   set name = 'Default – User',
       description = 'Starting access for everyone with the User role',
       levels = (select jsonb_object_agg(m.key, public.role_default_level('worker', m.key)) from public.app_modules m)
 where base_role = 'worker';
update public.access_profiles
   set levels = levels || jsonb_build_object('wellbeing', public.role_default_level(base_role, 'wellbeing'))
 where base_role in ('hset', 'supervisor') and not levels ? 'wellbeing';
update public.access_profiles set levels = levels || '{"wellbeing":2}'::jsonb
 where base_role is null and not levels ? 'wellbeing';

-- HSE Managers: full access to Safety, Actions, Training and Wellbeing; manage elsewhere.
insert into public.access_profiles (name, description, levels, created_by)
select 'HSE Manager', 'Manager with full access to every safety record, action, approval, training record and wellbeing resource',
       (select jsonb_object_agg(m.key, case
                 when m.key in ('safety_event', 'investigation', 'action', 'audit', 'field_leadership', 'risk_assessment',
                                'approvals', 'training', 'wellbeing', 'vehicle', 'projects') then 4
                 else 3 end)
          from public.app_modules m), null
 where not exists (select 1 from public.access_profiles where lower(name) = 'hse manager' and archived_at is null);

-- Move people and pending invitations onto the three roles.
update public.profiles
   set access_profile_id = (select id from public.access_profiles where lower(name) = 'hse manager' and archived_at is null limit 1)
 where role = 'hset' and access_profile_id is null;
update public.profiles set role = 'project_manager' where role in ('hset', 'supervisor');
update public.user_invitations set role = 'project_manager' where role in ('hset', 'supervisor') and status = 'pending';

-- Workflow recipients and approval steps follow the same move.
--   role:hset       → module_full (everyone with full access in the rule's module)
--   role:supervisor → role:project_manager
update public.workflow_rules
   set actions = replace(replace(actions::text, '"role:hset"', '"module_full"'), '"role:supervisor"', '"role:project_manager"')::jsonb,
       approval_chain = replace(replace(approval_chain::text, '"role": "hset"', '"role": "admin"'), '"role": "supervisor"', '"role": "project_manager"')::jsonb
 where actions::text ~ '"role:(hset|supervisor)"' or approval_chain::text ~ '"role": "(hset|supervisor)"';
update public.record_approvals
   set approver_role = case approver_role when 'hset' then 'admin' else 'project_manager' end::public.app_role
 where approver_role in ('hset', 'supervisor') and status in ('waiting', 'pending');

-- -----------------------------------------------------------------------------
-- Org chart
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column manager_id uuid references public.profiles(id) on delete set null,
  add constraint profiles_manager_not_self check (manager_id is distinct from id);
create index profiles_manager_idx on public.profiles (manager_id);
alter table public.user_invitations
  add column manager_id uuid references public.profiles(id) on delete set null;

-- Everyone who reports to p_user, directly or further down the line.
create or replace function public.team_ids(p_user uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  with recursive t(id, depth) as (
    select p.id, 1 from public.profiles p where p.manager_id = p_user
    union
    select p.id, t.depth + 1 from public.profiles p join t on p.manager_id = t.id where t.depth < 25
  )
  select distinct id from t where id <> p_user
$$;
create or replace function public.my_team_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select public.team_ids(auth.uid())
$$;
create or replace function public.in_my_team(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.team_ids(auth.uid()) t where t = p_profile_id)
$$;
create or replace function public.line_manager_of(p_profile_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select m.id from public.profiles p join public.profiles m on m.id = p.manager_id and m.is_active
   where p.id = p_profile_id
$$;

create or replace function public.profile_manager_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.manager_id is not null and (tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id) then
    if new.manager_id = new.id or exists (select 1 from public.team_ids(new.id) t where t = new.manager_id) then
      raise exception 'That manager reports to this person. Pick someone higher in the reporting line.';
    end if;
    if not exists (select 1 from public.profiles where id = new.manager_id and is_active) then
      raise exception 'Pick an active person as the manager';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_manager_check before insert or update of manager_id on public.profiles
  for each row execute function public.profile_manager_check();

-- Managers see their whole reporting line.
create or replace function public.can_see_person(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profile_id = auth.uid()
      or public.is_leader()
      or public.in_my_team(p_profile_id)
      or (public.is_project_lead() and exists (
            select 1
              from public.project_members m
              join public.profiles them on them.id = m.profile_id
             where m.profile_id = p_profile_id
               and m.project_id in (select public.my_project_ids())
               and (m.end_date is null or m.end_date >= public.perth_today())
               and (public.is_internal_user() or them.organization_id = public.current_org_id())))
$$;

-- The directory: names and roles only. Everyone at BCS sees every active BCS
-- person (for pickers and the org chart); subcontractors see their own company,
-- people on their projects and their own manager.
create or replace view public.profile_directory
with (security_invoker = false) as
  select p.id, p.full_name, p.role, p.organization_id, p.job_role_id, p.is_active, p.manager_id
    from public.profiles p
   where public.is_leader()
      or public.can_see_person(p.id)
      or p.id = public.line_manager_of(auth.uid())
      or (p.is_active and public.is_internal_user()
          and exists (select 1 from public.organizations o where o.id = p.organization_id and o.type = 'internal'))
      or (p.is_active and exists (
            select 1 from public.project_members m
             where m.profile_id = p.id
               and (m.end_date is null or m.end_date >= public.perth_today())
               and m.project_id in (select pm.project_id from public.project_members pm
                                     where pm.profile_id = auth.uid()
                                       and (pm.end_date is null or pm.end_date >= public.perth_today())))
          and (public.is_internal_user() or p.organization_id = public.current_org_id()));

-- Managers (People: manage) may update people in their reporting line.
create policy profiles_manager_update on public.profiles for update to authenticated
  using ((select public.module_level('people')) >= 3 and public.in_my_team(id))
  with check ((select public.module_level('people')) >= 3 and public.in_my_team(id));

create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  mgr boolean;
begin
  if not public.is_service_context() and not public.is_admin() then
    mgr := old.id <> auth.uid() and public.module_level('people') >= 3 and public.in_my_team(old.id);
    if new.role is distinct from old.role
       or new.organization_id is distinct from old.organization_id
       or new.is_scaffold_inspector is distinct from old.is_scaffold_inspector
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.access_profile_id is distinct from old.access_profile_id
       or new.access_overrides is distinct from old.access_overrides then
      raise exception 'Only admins can change role, company, inspector status, access or account status';
    end if;
    if not mgr and (new.job_role_id is distinct from old.job_role_id
                    or new.employee_number is distinct from old.employee_number
                    or new.start_date is distinct from old.start_date
                    or new.manager_id is distinct from old.manager_id) then
      raise exception 'Only admins or the person''s manager can change position, employee ID, start date or reporting manager';
    end if;
    if mgr and new.manager_id is distinct from old.manager_id
       and new.manager_id is not null
       and not (new.manager_id = auth.uid() or public.in_my_team(new.manager_id)) then
      raise exception 'Pick a manager from your own team';
    end if;
    if not mgr and new.custom is distinct from old.custom and exists (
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

-- Invited people start with the manager named on the invitation.
select pg_temp.patch_fn('public.handle_new_user()'::regprocedure,
  $p$    update public.user_invitations
       set status = 'accepted', accepted_at = now(), user_id = new.id$p$,
  $p$    if inv.manager_id is not null and exists (select 1 from public.profiles where id = inv.manager_id and is_active) then
      update public.profiles set manager_id = inv.manager_id where id = new.id;
    end if;
    update public.user_invitations
       set status = 'accepted', accepted_at = now(), user_id = new.id$p$);

-- Managers see their team's records in the modules they manage.
-- (approval steps can name one person: the submitter's line manager)
alter table public.record_approvals
  add column approver_id uuid references public.profiles(id) on delete set null;
create index record_approvals_approver_idx on public.record_approvals (approver_id) where status = 'pending';
create or replace function public.can_see_submission(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.form_submissions s
     where s.id = p_id and (
           public.module_level(s.module::text) >= 4
        or (s.submitted_by = auth.uid() and public.module_level(s.module::text) >= 1)
        or (public.module_level(s.module::text) >= 3 and s.submitted_by in (select public.my_team_ids()))
        or exists (select 1 from public.record_approvals a
                    where a.submission_id = s.id and a.approver_id = auth.uid() and a.status in ('pending', 'approved', 'rejected'))
        or (public.module_level(s.module::text) >= 3
            and s.project_id in (select public.my_project_ids())
            and (public.is_internal_user() or s.organization_id = public.current_org_id()))))
$$;

drop policy submissions_select on public.form_submissions;
create policy submissions_select on public.form_submissions for select using (
     coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 4
  or (submitted_by = auth.uid() and coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 1)
  or (coalesce(((select public.my_module_levels()) ->> module::text)::int, 0) >= 3
      and (project_id in (select public.my_project_ids()) and (public.is_internal_user() or organization_id = public.current_org_id())
           or submitted_by in (select public.my_team_ids())))
  or exists (select 1 from public.record_approvals a
              where a.submission_id = form_submissions.id and a.approver_id = auth.uid() and a.status in ('pending', 'approved', 'rejected')));

-- -----------------------------------------------------------------------------
-- Projects: Managers set up projects and run the teams on their own projects
-- -----------------------------------------------------------------------------
drop policy projects_leader_write on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check ((select public.module_level('projects')) >= 4);
create policy projects_update on public.projects for update to authenticated
  using ((select public.module_level('projects')) >= 4
         or ((select public.module_level('projects')) >= 3 and id in (select public.my_project_ids())))
  with check ((select public.module_level('projects')) >= 4
         or ((select public.module_level('projects')) >= 3 and id in (select public.my_project_ids())));
create policy projects_delete on public.projects for delete to authenticated using (public.is_admin());

-- Whoever sets up a project joins its team (so a Manager can run it straight away).
create or replace function public.project_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_service_context() and not public.is_leader()
     and not exists (select 1 from public.project_members where project_id = new.id and profile_id = auth.uid()) then
    insert into public.project_members (project_id, profile_id, is_primary, created_by)
    values (new.id, auth.uid(), false, auth.uid());
  end if;
  return new;
end $$;
create trigger projects_add_creator after insert on public.projects
  for each row execute function public.project_after_insert();
revoke execute on function public.project_after_insert() from public, anon, authenticated;

drop policy project_orgs_leader_write on public.project_organizations;
create policy project_orgs_write on public.project_organizations for all to authenticated
  using ((select public.module_level('projects')) >= 4
         or ((select public.module_level('projects')) >= 3 and project_id in (select public.my_project_ids())))
  with check ((select public.module_level('projects')) >= 4
         or ((select public.module_level('projects')) >= 3 and project_id in (select public.my_project_ids())));

alter policy project_members_admin_insert on public.project_members
  with check (public.is_admin() or (select public.module_level('projects')) >= 4
              or ((select public.module_level('projects')) >= 3 and project_id in (select public.my_project_ids())));
alter policy project_members_admin_update on public.project_members
  using (public.is_admin() or (select public.module_level('projects')) >= 4
         or ((select public.module_level('projects')) >= 3 and project_id in (select public.my_project_ids())))
  with check (public.is_admin() or (select public.module_level('projects')) >= 4
              or ((select public.module_level('projects')) >= 3 and project_id in (select public.my_project_ids())));

-- -----------------------------------------------------------------------------
-- Actions: raised on their own or against a plant item or scaffold; Managers
-- see and manage their team's actions
-- -----------------------------------------------------------------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.actions'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%submission_id IS NOT NULL%investigation_id IS NOT NULL%' loop
    execute format('alter table public.actions drop constraint %I', c);
  end loop;
end $$;
alter table public.actions
  add column vehicle_id  uuid references public.vehicles(id) on delete set null,
  add column scaffold_id uuid references public.scaffolds(id) on delete set null;
create index actions_vehicle_idx on public.actions (vehicle_id) where vehicle_id is not null;
create index actions_scaffold_idx on public.actions (scaffold_id) where scaffold_id is not null;

select pg_temp.patch_fn('public.action_before_write()'::regprocedure,
  $p$    else
      select * into inv from public.investigations where id = new.investigation_id;$p$,
  $p$    elsif new.investigation_id is not null then
      select * into inv from public.investigations where id = new.investigation_id;$p$);
select pg_temp.patch_fn('public.action_before_write()'::regprocedure,
  $p$      new.organization_id := inv.organization_id;
    end if;$p$,
  $p$      new.organization_id := inv.organization_id;
    elsif new.vehicle_id is not null then
      select v.project_id, v.fleet_number into new.project_id, new.source_reference
        from public.vehicles v where v.id = new.vehicle_id;
      if not found then raise exception 'Plant item not found'; end if;
      new.scaffold_id := null;
      new.source_module := 'vehicle';
      new.organization_id := coalesce(public.current_org_id(), new.organization_id);
    elsif new.scaffold_id is not null then
      select s.project_id, s.scaffold_number into new.project_id, new.source_reference
        from public.scaffolds s where s.id = new.scaffold_id;
      if not found then raise exception 'Scaffold not found'; end if;
      new.source_module := 'scaffold';
      new.organization_id := coalesce(public.current_org_id(), new.organization_id);
    else
      new.source_module := 'general';
      new.source_reference := null;
      new.organization_id := coalesce(public.current_org_id(), new.organization_id);
    end if;$p$);
select pg_temp.patch_fn('public.action_before_write()'::regprocedure,
  $p$  new.investigation_id := old.investigation_id;$p$,
  $p$  new.investigation_id := old.investigation_id;
  new.vehicle_id := old.vehicle_id;
  new.scaffold_id := old.scaffold_id;$p$);
select pg_temp.patch_fn('public.action_before_write()'::regprocedure,
  $p$manager := public.module_full('action') or old.raised_by = me$p$,
  $p$manager := public.module_full('action') or old.raised_by = me
             or (public.module_manage('action') and old.assignee_id in (select public.my_team_ids()))$p$);

create or replace function public.can_assign_action(p_assignee uuid, p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(exists (select 1 from public.profiles where id = p_assignee and is_active)
     and (public.module_full('action')
          or p_assignee = auth.uid()
          or public.in_my_team(p_assignee)
          or p_assignee is not distinct from public.line_manager_of(auth.uid())
          or public.can_see_person(p_assignee)
          or exists (select 1 from public.profiles where id = p_assignee and role = 'admin')
          or public.module_level('action', p_assignee) >= 4
          or (p_project is not null and exists (
                select 1 from public.project_members m
                 where m.profile_id = p_assignee and m.project_id = p_project
                   and m.start_date <= public.perth_today() and (m.end_date is null or m.end_date >= public.perth_today())))), false)
$$;

select pg_temp.patch_fn('public.can_see_action(uuid)'::regprocedure,
  $p$public.module_full('action') or a.assignee_id = auth.uid() or a.raised_by = auth.uid()$p$,
  $p$public.module_full('action') or a.assignee_id = auth.uid() or a.raised_by = auth.uid()
        or (public.module_manage('action') and a.assignee_id in (select public.my_team_ids()))
        or (public.module_manage('action') and a.submission_id is null and a.investigation_id is null
            and a.project_id in (select public.my_project_ids()))$p$);

drop policy actions_select on public.actions;
create policy actions_select on public.actions for select using (
     (select public.module_level('action')) >= 4
  or assignee_id = auth.uid() or raised_by = auth.uid()
  or ((select public.module_level('action')) >= 3 and assignee_id in (select public.my_team_ids()))
  or ((select public.module_level('action')) >= 3 and submission_id is null and investigation_id is null
      and project_id in (select public.my_project_ids()))
  or ((select public.module_level('action')) >= 1 and (
        (submission_id is not null and public.can_see_submission(submission_id))
     or (investigation_id is not null and exists (select 1 from public.investigations i where i.id = actions.investigation_id)))));
drop policy actions_insert on public.actions;
create policy actions_insert on public.actions for insert with check (
  (select public.module_level('action')) >= 2 and (
       (select public.module_level('action')) >= 4
    or (submission_id is not null and public.can_see_submission(submission_id))
    or (investigation_id is not null and exists (select 1 from public.investigations i where i.id = actions.investigation_id))
    or (submission_id is null and investigation_id is null
        and (project_id is null or public.can_access_project(project_id)
             or (vehicle_id is not null and exists (select 1 from public.vehicles v where v.id = actions.vehicle_id))
             or (scaffold_id is not null and exists (select 1 from public.scaffolds s where s.id = actions.scaffold_id))))));
drop policy actions_update on public.actions;
create policy actions_update on public.actions for update using (
     (select public.module_level('action')) >= 4
  or assignee_id = auth.uid() or raised_by = auth.uid()
  or ((select public.module_level('action')) >= 3 and assignee_id in (select public.my_team_ids()))
  or ((select public.module_level('action')) >= 3 and project_id in (select public.my_project_ids())))
with check (true);

-- -----------------------------------------------------------------------------
-- Approvals by the submitter's line manager
--   An approval step written as {"step":1,"role":"project_manager","approver":"line_manager"}
--   goes to the person's direct manager; with no manager it falls back to the role.
-- -----------------------------------------------------------------------------

select pg_temp.patch_fn('public.fire_workflow_rule(public.workflow_rules, jsonb)'::regprocedure,
  $p$      insert into public.record_approvals (submission_id, rule_id, step, approver_role, job_role_id, status, due_at)
      values (rec_id, r.id, (stp->>'step')::int, (stp->>'role')::public.app_role,$p$,
  $p$      insert into public.record_approvals (submission_id, rule_id, step, approver_role, approver_id, job_role_id, status, due_at)
      values (rec_id, r.id, (stp->>'step')::int, (stp->>'role')::public.app_role,
              case when stp->>'approver' = 'line_manager'
                   then public.line_manager_of(nullif(p_record->>'submitted_by', '')::uuid) end,$p$);

select pg_temp.patch_fn('public.decide_approval(uuid, text, text)'::regprocedure,
  $p$          or (public.current_role_name() = a.approver_role$p$,
  $p$          or (a.approver_id is not null and a.approver_id = auth.uid())
          or (a.approver_id is null and public.current_role_name() = a.approver_role$p$);

alter policy approvals_select on public.record_approvals
  using (public.can_see_submission(submission_id) or approver_id = auth.uid());

-- New recipients:
--   manager     – the direct manager of the person on the record
--   module_full – everyone (not Admin) with full access in the rule's module, e.g. the safety team
create or replace function public.workflow_recipient_ids(p_module public.workflow_module, p_recip text, p_record jsonb)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
   where p.is_active and (
         (p_recip like 'role:%' and p.role::text = substring(p_recip from 6)
          and public.person_sees_project_record(p.id, nullif(p_record->>'project_id', '')::uuid, nullif(p_record->>'organization_id', '')::uuid)
          and public.module_level(p_module::text, p.id) >= 1)
      or (p_recip = 'module_full' and p.role <> 'admin' and public.module_level(p_module::text, p.id) >= 4)
      or (p_recip = 'manager' and p.id = public.line_manager_of(
            coalesce(nullif(p_record->>'submitted_by', ''), nullif(p_record->>'_creator', ''), nullif(p_record->>'_assignee', ''))::uuid))
      or (p_recip in ('submitter', 'creator')
          and p.id::text = coalesce(nullif(p_record->>'submitted_by', ''), nullif(p_record->>'_creator', '')))
      or (p_recip = 'assignee' and p.id::text = nullif(p_record->>'_assignee', ''))
      or (p_recip like 'user:%' and p.id::text = substring(p_recip from 6)))
$$;
revoke execute on function public.workflow_recipient_ids(public.workflow_module, text, jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Plant & Equipment: categories, compliance due dates and service records
-- -----------------------------------------------------------------------------
alter table public.vehicles
  add column category      text not null default 'mobile_plant'
                           check (category in ('mobile_plant', 'vehicle', 'ladder', 'electrical')),
  add column make_model    text,
  add column serial_number text,
  -- [{"kind":"registration","label":"Registration","due_date":"2027-03-01","last_done":"2026-03-01"}]
  add column compliance    jsonb not null default '[]'::jsonb check (jsonb_typeof(compliance) = 'array');
update public.vehicles
   set category = 'vehicle'
 where coalesce(vehicle_type, '') ~* '(ute|car|van|truck|bus|wagon|4wd|vehicle)';
create index vehicles_category_idx on public.vehicles (category) where archived_at is null;

-- The next compliance date on an asset (for sorting and the register).
create or replace function public.asset_next_due(p_compliance jsonb)
returns date language sql immutable set search_path = public as $$
  select min((c->>'due_date')::date) from jsonb_array_elements(coalesce(p_compliance, '[]'::jsonb)) c
   where coalesce(c->>'due_date', '') ~ '^\d{4}-\d{2}-\d{2}$'
$$;

create table public.asset_services (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references public.vehicles(id) on delete cascade,
  kind         text not null check (kind in ('service', 'repair', 'inspection', 'test_tag')),
  service_date date not null default public.perth_today(),
  next_due     date,
  result       text check (result in ('pass', 'fail')),
  provider     text,
  reference    text,
  notes        text,
  files        text[] not null default '{}',
  archived_at  timestamptz,
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index asset_services_vehicle_idx on public.asset_services (vehicle_id, service_date desc);
create trigger asset_services_updated before update on public.asset_services
  for each row execute function public.set_updated_at();
create trigger asset_services_audit after insert or update or delete on public.asset_services
  for each row execute function public.audit_row();

alter table public.asset_services enable row level security;
revoke all on public.asset_services from anon, authenticated;
grant select, insert, update on public.asset_services to authenticated;
create policy asset_services_select on public.asset_services for select to authenticated
  using (exists (select 1 from public.vehicles v where v.id = asset_services.vehicle_id));
create policy asset_services_insert on public.asset_services for insert to authenticated
  with check ((select public.module_level('vehicle')) >= 3
              and exists (select 1 from public.vehicles v where v.id = asset_services.vehicle_id));
create policy asset_services_update on public.asset_services for update to authenticated
  using ((select public.module_level('vehicle')) >= 3
         and exists (select 1 from public.vehicles v where v.id = asset_services.vehicle_id))
  with check ((select public.module_level('vehicle')) >= 3);

alter policy audit_log_select on public.audit_log
  using (public.is_leader()
         or (table_name = 'profiles' and record_id = auth.uid()::text)
         or (table_name = 'form_submissions' and public.can_see_submission(record_id::uuid))
         or (table_name = 'vehicles' and exists (select 1 from public.vehicles v where v.id::text = audit_log.record_id))
         or (table_name = 'asset_services' and exists (select 1 from public.asset_services s where s.id::text = audit_log.record_id))
         or (table_name = 'investigations' and exists (select 1 from public.investigations i where i.id::text = audit_log.record_id))
         or (table_name = 'scaffolds' and exists (select 1 from public.scaffolds s where s.id::text = audit_log.record_id))
         or (table_name = 'scaffold_defects' and exists (select 1 from public.scaffold_defects d where d.id::text = audit_log.record_id))
         or (table_name = 'actions' and exists (select 1 from public.actions a where a.id::text = audit_log.record_id)));

-- Compliance dates feed the scheduled checks: a Plant & Equipment rule with
-- trigger "due soon" or "overdue" and {"applies_to":"compliance"}.
select pg_temp.patch_fn('public.workflow_scheduled_items(public.workflow_rules)'::regprocedure,
  $p$  elsif r.module = 'vehicle' then
    if ev = 'record_overdue'$p$,
  $p$  elsif r.module = 'vehicle' and cfg->>'applies_to' = 'compliance' then
    return query
      select public.workflow_record('vehicle', to_jsonb(v))
             || jsonb_build_object('title', (c->>'label') || ' – ' || v.fleet_number, 'compliance', c->>'label',
                                   'due_date', c->>'due_date', 'category', v.category),
             ev::text || ':' || coalesce(c->>'kind', c->>'label') || ':' || (c->>'due_date')
        from public.vehicles v, jsonb_array_elements(v.compliance) c
       where v.is_active and v.archived_at is null
         and coalesce(c->>'due_date', '') ~ '^\d{4}-\d{2}-\d{2}$'
         and (c->>'due_date')::date <= hi and (lo is null or (c->>'due_date')::date >= lo);
  elsif r.module = 'vehicle' then
    if ev = 'record_overdue'$p$);

insert into public.workflow_rules (name, description, module, trigger_event, trigger_config, approval_chain, actions, priority)
select 'Plant compliance due', 'Registration, service, inspection and test & tag dates due in the next 14 days.',
       'vehicle', 'due_soon', '{"applies_to":"compliance","days":14}'::jsonb, '[]'::jsonb,
       '[{"type":"in_app","recipients":["module_full","role:admin"],"message":"{compliance} for {fleet_number} is due on {due_date}"}]'::jsonb, 60
where not exists (select 1 from public.workflow_rules where module = 'vehicle' and trigger_config->>'applies_to' = 'compliance');

-- -----------------------------------------------------------------------------
-- Training & Competency: verification of competency (VOC) types
-- -----------------------------------------------------------------------------
insert into public.lookup_values (list_key, label, code, sort_order) values
  ('ticket_types', 'VOC – Scaffolding', 'VOC-SC', 20),
  ('ticket_types', 'VOC – Rigging', 'VOC-RG', 21),
  ('ticket_types', 'VOC – Dogging', 'VOC-DG', 22),
  ('ticket_types', 'VOC – Crane', 'VOC-CR', 23),
  ('ticket_types', 'VOC – Mobile Plant', 'VOC-MP', 24),
  ('ticket_types', 'VOC – Boom Type EWP', 'VOC-WP', 25)
on conflict (list_key, label) do nothing;

-- -----------------------------------------------------------------------------
-- Wellbeing
-- -----------------------------------------------------------------------------
-- Check-ins are private to the person. When someone says they're not fit for
-- work, their manager and the safety team get the person's name only.
create table public.wellbeing_checkins (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  checkin_date date not null default public.perth_today(),
  fit_for_work boolean not null,
  fatigue      smallint check (fatigue between 1 and 5),
  workload     smallint check (workload between 1 and 5),
  mood         smallint check (mood between 1 and 5),
  sleep_hours  numeric(3,1) check (sleep_hours between 0 and 24),
  note         text check (length(note) <= 1000),
  project_id   uuid references public.projects(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index wellbeing_checkins_person_idx on public.wellbeing_checkins (profile_id, checkin_date desc);
create index wellbeing_checkins_date_idx on public.wellbeing_checkins (checkin_date);

alter table public.wellbeing_checkins enable row level security;
revoke all on public.wellbeing_checkins from anon, authenticated;
grant select, insert on public.wellbeing_checkins to authenticated;
create policy wellbeing_checkins_own_select on public.wellbeing_checkins for select to authenticated
  using (profile_id = auth.uid());
create policy wellbeing_checkins_own_insert on public.wellbeing_checkins for insert to authenticated
  with check (profile_id = auth.uid() and (select public.module_level('wellbeing')) >= 2);

create or replace function public.wellbeing_checkin_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who  text;
  msg  text;
begin
  if new.fit_for_work then
    return new;
  end if;
  select full_name into who from public.profiles where id = new.profile_id;
  msg := coalesce(who, 'A team member') || ' said they are not fit for work today (' || to_char(new.checkin_date, 'DD/MM/YYYY')
         || '). Contact them before they start work.';
  insert into public.notifications (user_id, title, body, link)
  select r.id, 'Not fit for work', msg, '/people/' || new.profile_id
    from (select public.line_manager_of(new.profile_id) as id
          union
          select p.id from public.profiles p
           where p.is_active and public.module_level('safety_event', p.id) >= 4) r
   where r.id is not null and r.id <> new.profile_id;
  insert into public.notification_outbox (channel, recipient, subject, body, payload)
  select 'email', p.email, 'Not fit for work', msg, jsonb_build_object('link', '/people/' || new.profile_id)
    from public.profiles p
   where p.is_active and p.id <> new.profile_id and coalesce(p.email, '') <> ''
     and (p.id = public.line_manager_of(new.profile_id) or public.module_level('safety_event', p.id) >= 4);
  return new;
end $$;
create trigger wellbeing_checkin_alert after insert on public.wellbeing_checkins
  for each row execute function public.wellbeing_checkin_after_insert();

-- Team figures for leaders: counts only, and only for teams of 5 or more.
create or replace function public.team_wellbeing_summary()
returns table (team_size int, checked_in_today int, checked_in_7_days int, not_fit_7_days int)
language plpgsql stable security definer set search_path = public as $$
declare
  n int;
begin
  if public.module_level('wellbeing') < 3 then
    raise exception 'You don''t have access to team wellbeing figures';
  end if;
  select count(*) into n from public.profiles p where p.is_active and p.id in (select public.my_team_ids());
  team_size := n;
  if n >= 5 then
    select count(distinct c.profile_id) filter (where c.checkin_date = public.perth_today()),
           count(distinct c.profile_id) filter (where c.checkin_date > public.perth_today() - 7),
           count(*) filter (where c.checkin_date > public.perth_today() - 7 and not c.fit_for_work)
      into checked_in_today, checked_in_7_days, not_fit_7_days
      from public.wellbeing_checkins c
     where c.profile_id in (select public.my_team_ids());
  end if;
  return next;
end $$;

-- Support lines, monthly information packs and upcoming sessions (Admin managed).
create table public.wellbeing_resources (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('support', 'pack', 'session')),
  title       text not null check (length(trim(title)) between 1 and 120),
  summary     text,
  phone       text,
  url         text check (url is null or url ~* '^https?://'),
  file_path   text,
  month       date,
  starts_at   timestamptz,
  location    text,
  dial_in     text check (dial_in is null or dial_in ~* '^https?://'),
  is_crisis   boolean not null default false,
  sort_order  int not null default 100,
  archived_at timestamptz,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger wellbeing_resources_updated before update on public.wellbeing_resources
  for each row execute function public.set_updated_at();
create trigger wellbeing_resources_audit after insert or update or delete on public.wellbeing_resources
  for each row execute function public.audit_row();

alter table public.wellbeing_resources enable row level security;
revoke all on public.wellbeing_resources from anon, authenticated;
grant select, insert, update on public.wellbeing_resources to authenticated;
create policy wellbeing_resources_select on public.wellbeing_resources for select to authenticated
  using ((archived_at is null and public.current_role_name() is not null) or (select public.module_level('wellbeing')) >= 4);
create policy wellbeing_resources_insert on public.wellbeing_resources for insert to authenticated
  with check ((select public.module_level('wellbeing')) >= 4);
create policy wellbeing_resources_update on public.wellbeing_resources for update to authenticated
  using ((select public.module_level('wellbeing')) >= 4) with check ((select public.module_level('wellbeing')) >= 4);

insert into public.wellbeing_resources (kind, title, summary, phone, url, is_crisis, sort_order, created_by) values
  ('support', 'MATES in Construction',
   'Free, confidential support for construction workers and their families, 24 hours a day. Talk to someone who knows the industry.',
   '1300 642 111', 'https://mates.org.au', false, 1, null),
  ('support', 'Emergency', 'If someone is in immediate danger, call 000.', '000', null, true, 2, null),
  ('support', 'Lifeline', 'Crisis support, 24 hours a day.', '13 11 14', 'https://www.lifeline.org.au', true, 3, null);

-- Uploaded packs are readable by everyone signed in.
select pg_temp.patch_fn('public.can_see_upload(text)'::regprocedure,
  $p$     and (public.can_see_submission(((storage.foldername(p_name))[2])::uuid)$p$,
  $p$     and (public.can_see_submission(((storage.foldername(p_name))[2])::uuid)
          or exists (select 1 from public.wellbeing_resources w
                      where w.id = ((storage.foldername(p_name))[2])::uuid and w.archived_at is null)
          or exists (select 1 from public.asset_services a
                      where a.id = ((storage.foldername(p_name))[2])::uuid)$p$);

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke execute on function public.team_ids(uuid), public.my_team_ids(), public.in_my_team(uuid),
  public.line_manager_of(uuid), public.team_wellbeing_summary(), public.asset_next_due(jsonb) from public, anon;
grant execute on function public.my_team_ids(), public.in_my_team(uuid), public.line_manager_of(uuid),
  public.team_wellbeing_summary(), public.asset_next_due(jsonb) to authenticated;
revoke execute on function public.team_ids(uuid) from authenticated;
revoke execute on function public.profile_manager_check() from public, anon, authenticated;
revoke execute on function public.wellbeing_checkin_after_insert() from public, anon, authenticated;
revoke execute on function public.role_default_level(public.app_role, text) from public, anon;
grant execute on function public.role_default_level(public.app_role, text) to authenticated;
