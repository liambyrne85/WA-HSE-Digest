-- =============================================================================
-- People › Development (leadership pathways)
--   * Three pathways that stack: Leading Hand → Supervisor → Superintendent.
--     Each pathway lists courses as core or elective. Courses are links to an
--     outside provider (Alison by default); nothing is hosted or embedded here.
--   * Enrolments: a person enrols themselves, or their manager / an
--     Administrator assigns courses or a whole pathway with a due date.
--     Completion is self-reported with Alison's free proof of completion (link or file) and
--     verified by the manager. Nobody verifies their own completion.
--   * Every change to an enrolment writes an event (dev_enrolment_events).
--   * People can't write enrolments directly: every change goes through the
--     functions below, which check the rules in the database.
--   * Reminders: 7 days before the due date and once when overdue (pg_cron).
-- Levels (module 'development'):
--   1 view the catalogue and your own courses · 2 enrol yourself and submit
--   3 manage your reporting line (assign, verify, due dates, withdraw)
--   4 Admin/HR: everyone, plus the catalogue
-- Nothing is deleted: courses are deactivated, pathway links archived,
-- enrolments withdrawn.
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
-- Module and access
-- -----------------------------------------------------------------------------
alter table public.app_modules drop constraint app_modules_key_check;
alter table public.app_modules add constraint app_modules_key_check check (key in (
  'safety_event', 'investigation', 'action', 'audit', 'field_leadership', 'risk_assessment',
  'daily_field_report', 'timesheet', 'plant_prestart', 'vehicle', 'scaffold', 'training',
  'people', 'projects', 'approvals', 'wellbeing', 'development'));

insert into public.app_modules (key, label, description, sort_order)
values ('development', 'Development', 'Leadership pathways, courses and completions', 145)
on conflict (key) do nothing;

-- Role defaults already give User 2, Manager 3, Administrator 4.
update public.access_profiles
   set levels = levels || jsonb_build_object('development', public.role_default_level(base_role, 'development'))
 where base_role is not null and not levels ? 'development';
update public.access_profiles set levels = levels || '{"development":3}'::jsonb
 where base_role is null and lower(name) = 'hse manager' and not levels ? 'development';
update public.access_profiles set levels = levels || '{"development":2}'::jsonb
 where base_role is null and not levels ? 'development';

-- -----------------------------------------------------------------------------
-- Catalogue
-- -----------------------------------------------------------------------------
create table public.dev_tiers (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  name        text not null check (length(trim(name)) between 1 and 60),
  description text,
  sort_order  int not null default 100,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.dev_focus_areas (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (length(trim(name)) between 1 and 60),
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);

create table public.dev_courses (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(trim(title)) between 1 and 200),
  provider      text not null default 'Alison' check (length(trim(provider)) between 1 and 60),
  external_url  text not null unique check (external_url ~* '^https://[^[:space:]]+$'),
  focus_area_id uuid references public.dev_focus_areas(id) on delete set null,
  level         text check (level in ('introductory', 'intermediate', 'advanced')),
  est_hours_min numeric(5,1) check (est_hours_min is null or est_hours_min > 0),
  est_hours_max numeric(5,1) check (est_hours_max is null or est_hours_max > 0),
  is_diploma    boolean not null default false,
  description   text,
  is_active     boolean not null default true,
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint dev_courses_hours check (est_hours_min is null or est_hours_max is null or est_hours_min <= est_hours_max)
);
create index dev_courses_focus_idx on public.dev_courses (focus_area_id);

create table public.dev_pathway_courses (
  id          uuid primary key default gen_random_uuid(),
  tier_id     uuid not null references public.dev_tiers(id),
  course_id   uuid not null references public.dev_courses(id),
  requirement text not null check (requirement in ('core', 'elective')),
  sort_order  int not null default 100,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tier_id, course_id)
);
create index dev_pathway_courses_course_idx on public.dev_pathway_courses (course_id);

-- Target pathway for each person (optional).
alter table public.profiles add column leadership_tier_id uuid references public.dev_tiers(id) on delete set null;

-- -----------------------------------------------------------------------------
-- Enrolments
-- -----------------------------------------------------------------------------
create table public.dev_pathway_assignments (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles(id),
  tier_id       uuid not null references public.dev_tiers(id),
  assigned_by   uuid references public.profiles(id) on delete set null,
  due_date      date,
  note          text,
  courses_added int not null default 0,
  created_at    timestamptz not null default now()
);
create index dev_pathway_assignments_profile_idx on public.dev_pathway_assignments (profile_id);

create table public.dev_enrolments (
  id                    uuid primary key default gen_random_uuid(),
  profile_id            uuid not null references public.profiles(id),
  course_id             uuid not null references public.dev_courses(id),
  source                text not null check (source in ('self', 'manager', 'admin')),
  assigned_by           uuid references public.profiles(id) on delete set null,
  pathway_tier_id       uuid references public.dev_tiers(id) on delete set null,
  pathway_assignment_id uuid references public.dev_pathway_assignments(id) on delete set null,
  due_date              date,
  note_from_assigner    text,
  status                text not null default 'not_started'
                          check (status in ('not_started', 'in_progress', 'submitted', 'completed', 'withdrawn')),
  started_at            timestamptz,
  submitted_at          timestamptz,
  completed_at          timestamptz,
  certificate_url       text check (certificate_url is null or certificate_url ~* '^https://[^[:space:]]+$'),
  certificate_file      text,
  evidence_note         text,
  verified_by           uuid references public.profiles(id) on delete set null,
  verified_at           timestamptz,
  withdrawn_at          timestamptz,
  due_reminder_on       date,
  overdue_reminder_on   date,
  created_by            uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint dev_enrolments_evidence check (status not in ('submitted', 'completed') or certificate_url is not null or certificate_file is not null),
  constraint dev_enrolments_completed check (status <> 'completed' or completed_at is not null)
);
-- One live enrolment per person per course (withdrawn ones stay as history).
create unique index dev_enrolments_one_live on public.dev_enrolments (profile_id, course_id) where status <> 'withdrawn';
create index dev_enrolments_course_idx on public.dev_enrolments (course_id);
create index dev_enrolments_due_idx on public.dev_enrolments (due_date) where status in ('not_started', 'in_progress');

create table public.dev_enrolment_events (
  id           uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.dev_enrolments(id),
  event        text not null check (event in ('created', 'status_changed', 'due_date_changed', 'cert_submitted', 'verified', 'rejected', 'withdrawn')),
  from_value   text,
  to_value     text,
  comment      text,
  actor_id     uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index dev_enrolment_events_enrolment_idx on public.dev_enrolment_events (enrolment_id, created_at);

-- -----------------------------------------------------------------------------
-- Rules
-- -----------------------------------------------------------------------------
-- Admin/HR (full) for anyone; Managers (manage) for their whole reporting line.
create or replace function public.dev_can_manage(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.module_level('development') >= 4
    or (public.module_level('development') >= 3 and public.in_my_team(p_profile)))
$$;

create or replace function public.dev_can_see(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profile = auth.uid() and public.module_level('development') >= 1
      or public.dev_can_manage(p_profile)
$$;

-- In the app and by email (queued; sent by the email service). Never to the person acting.
create or replace function public.dev_notify(p_user uuid, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare
  em text;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  select email into em from public.profiles where id = p_user and is_active;
  if not found then return; end if;
  insert into public.notifications (user_id, title, body, link) values (p_user, p_title, p_body, p_link);
  if coalesce(em, '') <> '' then
    insert into public.notification_outbox (channel, recipient, subject, body, payload)
    values ('email', em, p_title, p_body, jsonb_build_object('link', p_link, 'kind', 'development'));
  end if;
end $$;

create or replace function public.dev_name(p uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select full_name from public.profiles where id = p), 'Someone')
$$;

create or replace function public.dev_date(d date)
returns text language sql immutable as $$ select to_char(d, 'DD/MM/YYYY') $$;

-- Keeps reminders right when the due date moves; timestamps.
create or replace function public.dev_enrolment_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.due_date is distinct from old.due_date then
      new.due_reminder_on := null;
      new.overdue_reminder_on := null;
    end if;
    new.profile_id := old.profile_id;
    new.course_id := old.course_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger dev_enrolments_before_write before insert or update on public.dev_enrolments
  for each row execute function public.dev_enrolment_before_write();

-- Every change writes an event. A comment can be passed in with set_config('app.dev_comment', …, true).
create or replace function public.dev_enrolment_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c  text := nullif(current_setting('app.dev_comment', true), '');
  ev text;
begin
  if tg_op = 'INSERT' then
    insert into public.dev_enrolment_events (enrolment_id, event, to_value, comment, actor_id)
    values (new.id, 'created', new.status, coalesce(c, new.note_from_assigner), auth.uid());
    return new;
  end if;
  if new.status is distinct from old.status then
    ev := case
      when new.status = 'withdrawn' then 'withdrawn'
      when new.status = 'submitted' then 'cert_submitted'
      when old.status = 'submitted' and new.status = 'completed' then 'verified'
      when old.status = 'submitted' and new.status = 'in_progress' then 'rejected'
      else 'status_changed' end;
    insert into public.dev_enrolment_events (enrolment_id, event, from_value, to_value, comment, actor_id)
    values (new.id, ev, old.status, new.status, c, auth.uid());
  elsif new.certificate_url is distinct from old.certificate_url or new.certificate_file is distinct from old.certificate_file then
    insert into public.dev_enrolment_events (enrolment_id, event, from_value, to_value, comment, actor_id)
    values (new.id, 'cert_submitted', old.status, new.status, c, auth.uid());
  end if;
  if new.due_date is distinct from old.due_date then
    insert into public.dev_enrolment_events (enrolment_id, event, from_value, to_value, comment, actor_id)
    values (new.id, 'due_date_changed', old.due_date::text, new.due_date::text, c, auth.uid());
  end if;
  return new;
end $$;
create trigger dev_enrolments_after_write after insert or update on public.dev_enrolments
  for each row execute function public.dev_enrolment_after_write();

create trigger dev_tiers_updated before update on public.dev_tiers for each row execute function public.set_updated_at();
create trigger dev_courses_updated before update on public.dev_courses for each row execute function public.set_updated_at();
create trigger dev_pathway_courses_updated before update on public.dev_pathway_courses for each row execute function public.set_updated_at();

create or replace function public.dev_course_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  new.title := trim(new.title);
  new.provider := trim(new.provider);
  new.external_url := trim(new.external_url);
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, auth.uid()); end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
create trigger dev_courses_before_write before insert or update on public.dev_courses
  for each row execute function public.dev_course_before_write();

-- Change history for the catalogue and enrolments.
create trigger dev_tiers_audit after insert or update or delete on public.dev_tiers for each row execute function public.audit_row();
create trigger dev_focus_areas_audit after insert or update or delete on public.dev_focus_areas for each row execute function public.audit_row();
create trigger dev_courses_audit after insert or update or delete on public.dev_courses for each row execute function public.audit_row();
create trigger dev_pathway_courses_audit after insert or update or delete on public.dev_pathway_courses for each row execute function public.audit_row();
create trigger dev_enrolments_audit after insert or update or delete on public.dev_enrolments for each row execute function public.audit_row();

-- -----------------------------------------------------------------------------
-- Row rules
-- -----------------------------------------------------------------------------
alter table public.dev_tiers enable row level security;
alter table public.dev_focus_areas enable row level security;
alter table public.dev_courses enable row level security;
alter table public.dev_pathway_courses enable row level security;
alter table public.dev_pathway_assignments enable row level security;
alter table public.dev_enrolments enable row level security;
alter table public.dev_enrolment_events enable row level security;

revoke all on public.dev_tiers, public.dev_focus_areas, public.dev_courses, public.dev_pathway_courses,
  public.dev_pathway_assignments, public.dev_enrolments, public.dev_enrolment_events from anon, authenticated;
grant select on public.dev_tiers, public.dev_focus_areas, public.dev_courses, public.dev_pathway_courses,
  public.dev_pathway_assignments, public.dev_enrolments, public.dev_enrolment_events to authenticated;
-- Catalogue: Admin/HR edit it directly. Enrolments: only through the functions below.
grant insert, update on public.dev_tiers, public.dev_focus_areas, public.dev_courses, public.dev_pathway_courses to authenticated;

create policy dev_tiers_select on public.dev_tiers for select to authenticated using ((select public.module_level('development')) >= 1);
create policy dev_tiers_insert on public.dev_tiers for insert to authenticated with check ((select public.module_level('development')) >= 4);
create policy dev_tiers_update on public.dev_tiers for update to authenticated
  using ((select public.module_level('development')) >= 4) with check ((select public.module_level('development')) >= 4);

create policy dev_focus_areas_select on public.dev_focus_areas for select to authenticated using ((select public.module_level('development')) >= 1);
create policy dev_focus_areas_insert on public.dev_focus_areas for insert to authenticated with check ((select public.module_level('development')) >= 4);
create policy dev_focus_areas_update on public.dev_focus_areas for update to authenticated
  using ((select public.module_level('development')) >= 4) with check ((select public.module_level('development')) >= 4);

create policy dev_courses_select on public.dev_courses for select to authenticated using ((select public.module_level('development')) >= 1);
create policy dev_courses_insert on public.dev_courses for insert to authenticated with check ((select public.module_level('development')) >= 4);
create policy dev_courses_update on public.dev_courses for update to authenticated
  using ((select public.module_level('development')) >= 4) with check ((select public.module_level('development')) >= 4);

create policy dev_pathway_courses_select on public.dev_pathway_courses for select to authenticated using ((select public.module_level('development')) >= 1);
create policy dev_pathway_courses_insert on public.dev_pathway_courses for insert to authenticated with check ((select public.module_level('development')) >= 4);
create policy dev_pathway_courses_update on public.dev_pathway_courses for update to authenticated
  using ((select public.module_level('development')) >= 4) with check ((select public.module_level('development')) >= 4);

create policy dev_pathway_assignments_select on public.dev_pathway_assignments for select to authenticated using (public.dev_can_see(profile_id));
create policy dev_enrolments_select on public.dev_enrolments for select to authenticated using (public.dev_can_see(profile_id));
create policy dev_enrolment_events_select on public.dev_enrolment_events for select to authenticated
  using (exists (select 1 from public.dev_enrolments e where e.id = enrolment_id and public.dev_can_see(e.profile_id)));

-- Target tier on a person: Administrators, or the person's manager (through dev_set_tier).
select pg_temp.patch_fn('public.guard_profile_update()'::regprocedure,
  $p$    if not mgr and (new.job_role_id is distinct from old.job_role_id$p$,
  $p$    if new.leadership_tier_id is distinct from old.leadership_tier_id
       and (old.id = auth.uid() or not public.dev_can_manage(old.id)) then
      raise exception 'Only an Administrator or the person''s manager can set their leadership pathway';
    end if;
    if not mgr and (new.job_role_id is distinct from old.job_role_id$p$);

-- Certificates uploaded as evidence: {org}/{enrolment}/file in form-uploads.
select pg_temp.patch_fn('public.can_see_upload(text)'::regprocedure,
  $p$     and (public.can_see_submission(((storage.foldername(p_name))[2])::uuid)$p$,
  $p$     and (public.can_see_submission(((storage.foldername(p_name))[2])::uuid)
          or exists (select 1 from public.dev_enrolments de
                      where de.id = ((storage.foldername(p_name))[2])::uuid and public.dev_can_see(de.profile_id))$p$);

-- -----------------------------------------------------------------------------
-- Actions (security definer: every rule is checked here)
-- -----------------------------------------------------------------------------
create or replace function public.dev_require(p_level int)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or public.module_level('development') < p_level then
    raise exception 'You don''t have access to do that in Development';
  end if;
end $$;

create or replace function public.dev_check_due(p_due date)
returns void language plpgsql stable set search_path = public as $$
begin
  if p_due is not null and p_due < public.perth_today() then
    raise exception 'The due date can''t be in the past';
  end if;
end $$;

-- Enrol yourself. Returns the enrolment (the one you already have, if any).
create or replace function public.dev_enrol_self(p_course uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
begin
  perform public.dev_require(2);
  if not exists (select 1 from public.dev_courses where id = p_course and is_active) then
    raise exception 'That course isn''t available';
  end if;
  select id into eid from public.dev_enrolments where profile_id = auth.uid() and course_id = p_course and status <> 'withdrawn';
  if eid is not null then return eid; end if;
  insert into public.dev_enrolments (profile_id, course_id, source)
  values (auth.uid(), p_course, 'self') returning id into eid;
  return eid;
end $$;

-- Assign courses to people (reports for Managers; anyone for Admin/HR). Existing enrolments are skipped.
create or replace function public.dev_assign_courses(p_profiles uuid[], p_courses uuid[], p_due date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pid     uuid;
  cid     uuid;
  added   int := 0;
  skipped int := 0;
  titles  text[];
  n       int;
  src     text;
begin
  perform public.dev_require(3);
  perform public.dev_check_due(p_due);
  if coalesce(array_length(p_profiles, 1), 0) = 0 or coalesce(array_length(p_courses, 1), 0) = 0 then
    raise exception 'Pick at least one person and one course';
  end if;
  foreach pid in array p_profiles loop
    if not public.dev_can_manage(pid) then
      raise exception 'You can only assign courses to people in your reporting line';
    end if;
    if not exists (select 1 from public.profiles where id = pid and is_active) then
      raise exception 'That person''s account is not active';
    end if;
  end loop;
  if exists (select 1 from unnest(p_courses) c where not exists (select 1 from public.dev_courses d where d.id = c and d.is_active)) then
    raise exception 'One of those courses isn''t available';
  end if;
  perform set_config('app.dev_comment', coalesce(p_note, ''), true);
  foreach pid in array p_profiles loop
    src := case when public.in_my_team(pid) then 'manager' else 'admin' end;
    titles := '{}';
    foreach cid in array p_courses loop
      insert into public.dev_enrolments (profile_id, course_id, source, assigned_by, due_date, note_from_assigner)
      values (pid, cid, src, auth.uid(), p_due, nullif(trim(p_note), ''))
      on conflict (profile_id, course_id) where status <> 'withdrawn' do nothing;
      get diagnostics n = row_count;
      if n > 0 then
        added := added + 1;
        titles := titles || (select title from public.dev_courses where id = cid);
      else
        skipped := skipped + 1;
      end if;
    end loop;
    if array_length(titles, 1) > 0 then
      perform public.dev_notify(pid,
        case when array_length(titles, 1) = 1 then 'Course assigned: ' || titles[1]
             else array_length(titles, 1) || ' courses assigned to you' end,
        public.dev_name(auth.uid()) || ' assigned ' || array_to_string(titles, ', ')
          || coalesce('. Due ' || public.dev_date(p_due), '') || '.'
          || coalesce(' Note: ' || nullif(trim(p_note), ''), ''),
        '/development');
    end if;
  end loop;
  perform set_config('app.dev_comment', '', true);
  return jsonb_build_object('created', added, 'skipped', skipped);
end $$;

-- Assign a whole pathway: an enrolment for every active core course the person doesn't already hold.
create or replace function public.dev_assign_pathway(p_profiles uuid[], p_tier uuid, p_due date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pid     uuid;
  aid     uuid;
  n       int;
  added   int := 0;
  skipped int := 0;
  core    int;
  tname   text;
  src     text;
begin
  perform public.dev_require(3);
  perform public.dev_check_due(p_due);
  select name into tname from public.dev_tiers where id = p_tier;
  if tname is null then raise exception 'Pathway not found'; end if;
  if coalesce(array_length(p_profiles, 1), 0) = 0 then raise exception 'Pick at least one person'; end if;
  foreach pid in array p_profiles loop
    if not public.dev_can_manage(pid) then
      raise exception 'You can only assign a pathway to people in your reporting line';
    end if;
  end loop;
  select count(*) into core
    from public.dev_pathway_courses pc join public.dev_courses c on c.id = pc.course_id and c.is_active
   where pc.tier_id = p_tier and pc.requirement = 'core' and pc.archived_at is null;
  perform set_config('app.dev_comment', coalesce(p_note, ''), true);
  foreach pid in array p_profiles loop
    src := case when public.in_my_team(pid) then 'manager' else 'admin' end;
    insert into public.dev_pathway_assignments (profile_id, tier_id, assigned_by, due_date, note)
    values (pid, p_tier, auth.uid(), p_due, nullif(trim(p_note), '')) returning id into aid;
    insert into public.dev_enrolments (profile_id, course_id, source, assigned_by, pathway_tier_id, pathway_assignment_id, due_date, note_from_assigner)
    select pid, pc.course_id, src, auth.uid(), p_tier, aid, p_due, nullif(trim(p_note), '')
      from public.dev_pathway_courses pc join public.dev_courses c on c.id = pc.course_id and c.is_active
     where pc.tier_id = p_tier and pc.requirement = 'core' and pc.archived_at is null
     order by pc.sort_order
    on conflict (profile_id, course_id) where status <> 'withdrawn' do nothing;
    get diagnostics n = row_count;
    update public.dev_pathway_assignments set courses_added = n where id = aid;
    added := added + n;
    skipped := skipped + (core - n);
    update public.profiles set leadership_tier_id = p_tier where id = pid and id <> auth.uid() and leadership_tier_id is null;
    if n > 0 then
      perform public.dev_notify(pid, 'Pathway assigned: ' || tname,
        public.dev_name(auth.uid()) || ' assigned you the ' || tname || ' pathway (' || n || case when n = 1 then ' course' else ' courses' end || ')'
          || coalesce('. Due ' || public.dev_date(p_due), '') || '.'
          || coalesce(' Note: ' || nullif(trim(p_note), ''), ''),
        '/development');
    end if;
  end loop;
  perform set_config('app.dev_comment', '', true);
  return jsonb_build_object('created', added, 'skipped', skipped);
end $$;

create or replace function public.dev_get_enrolment(p_enrolment uuid)
returns public.dev_enrolments language plpgsql stable security definer set search_path = public as $$
declare
  e public.dev_enrolments;
begin
  select * into e from public.dev_enrolments where id = p_enrolment;
  if e.id is null or not public.dev_can_see(e.profile_id) then
    raise exception 'Enrolment not found';
  end if;
  return e;
end $$;

-- The person starts the course.
create or replace function public.dev_start(p_enrolment uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.dev_enrolments := public.dev_get_enrolment(p_enrolment);
begin
  perform public.dev_require(2);
  if e.profile_id <> auth.uid() then raise exception 'Only the person doing the course can mark it as started'; end if;
  if e.status <> 'not_started' then return; end if;
  update public.dev_enrolments set status = 'in_progress', started_at = now() where id = e.id;
end $$;

-- Submit completion evidence: your own, or anyone's for Admin/HR.
create or replace function public.dev_submit(p_enrolment uuid, p_certificate_url text, p_certificate_file text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e   public.dev_enrolments := public.dev_get_enrolment(p_enrolment);
  url text := nullif(trim(p_certificate_url), '');
  f   text := nullif(trim(p_certificate_file), '');
  mgr uuid;
  ttl text;
begin
  perform public.dev_require(2);
  if e.profile_id <> auth.uid() and public.module_level('development') < 4 then
    raise exception 'You can only submit your own completions';
  end if;
  if e.status not in ('not_started', 'in_progress') then
    raise exception 'This course can''t be submitted (it is %)', replace(e.status, '_', ' ');
  end if;
  if url is null and f is null then raise exception 'Add the link to your proof of completion, or upload it'; end if;
  if url is not null and url !~* '^https://[^[:space:]]+$' then raise exception 'The link must start with https://'; end if;
  if f is not null and f !~ '^storage:form-uploads/' then raise exception 'Upload the proof of completion through the app'; end if;
  perform set_config('app.dev_comment', coalesce(p_note, ''), true);
  update public.dev_enrolments
     set status = 'submitted', submitted_at = now(), started_at = coalesce(started_at, now()),
         certificate_url = url, certificate_file = f, evidence_note = nullif(trim(p_note), '')
   where id = e.id;
  perform set_config('app.dev_comment', '', true);

  select title into ttl from public.dev_courses where id = e.course_id;
  mgr := public.line_manager_of(e.profile_id);
  if mgr is not null then
    perform public.dev_notify(mgr, public.dev_name(e.profile_id) || ' finished a course',
      public.dev_name(e.profile_id) || ' sent proof of completion for ' || ttl || '. Check it and verify it.', '/development/team');
  else
    perform public.dev_notify(p.id, public.dev_name(e.profile_id) || ' finished a course',
      public.dev_name(e.profile_id) || ' sent proof of completion for ' || ttl || '. Check it and verify it.', '/development/all')
      from public.profiles p where p.is_active and public.module_level('development', p.id) >= 4 and p.id <> e.profile_id;
  end if;
end $$;

-- Verify (completed) or reject (back to in progress, with a comment). Never your own.
create or replace function public.dev_verify(p_enrolment uuid, p_approve boolean, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e   public.dev_enrolments := public.dev_get_enrolment(p_enrolment);
  ttl text;
begin
  if e.profile_id = auth.uid() then raise exception 'You can''t verify your own completion'; end if;
  if not public.dev_can_manage(e.profile_id) then raise exception 'You can only verify completions for people in your reporting line'; end if;
  if e.status <> 'submitted' then raise exception 'Only submitted completions can be verified'; end if;
  if not p_approve and coalesce(trim(p_comment), '') = '' then raise exception 'Say why it wasn''t accepted'; end if;
  select title into ttl from public.dev_courses where id = e.course_id;
  perform set_config('app.dev_comment', coalesce(p_comment, ''), true);
  if p_approve then
    update public.dev_enrolments set status = 'completed', completed_at = now(), verified_by = auth.uid(), verified_at = now() where id = e.id;
    perform public.dev_notify(e.profile_id, 'Course completed: ' || ttl,
      public.dev_name(auth.uid()) || ' verified your completion of ' || ttl || '.' || coalesce(' ' || nullif(trim(p_comment), ''), ''), '/development');
  else
    update public.dev_enrolments set status = 'in_progress', submitted_at = null where id = e.id;
    perform public.dev_notify(e.profile_id, 'Completion not accepted: ' || ttl,
      public.dev_name(auth.uid()) || ' sent back ' || ttl || ': ' || trim(p_comment), '/development');
  end if;
  perform set_config('app.dev_comment', '', true);
end $$;

-- Change the due date: your own self-enrolments, your reports', or anyone's for Admin/HR.
create or replace function public.dev_set_due_date(p_enrolment uuid, p_due date, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.dev_enrolments := public.dev_get_enrolment(p_enrolment);
  ttl text;
begin
  if not ((e.profile_id = auth.uid() and e.source = 'self' and public.module_level('development') >= 2)
          or public.dev_can_manage(e.profile_id)) then
    raise exception 'Only your manager can change the due date on a course they assigned';
  end if;
  if e.status in ('completed', 'withdrawn') then raise exception 'This course is already closed'; end if;
  if p_due is distinct from e.due_date then perform public.dev_check_due(p_due); end if;
  perform set_config('app.dev_comment', coalesce(p_comment, ''), true);
  update public.dev_enrolments set due_date = p_due where id = e.id;
  perform set_config('app.dev_comment', '', true);
  select title into ttl from public.dev_courses where id = e.course_id;
  perform public.dev_notify(e.profile_id, 'New due date: ' || ttl,
    public.dev_name(auth.uid()) || ' changed the due date to ' || coalesce(public.dev_date(p_due), 'no due date') || '.', '/development');
end $$;

-- Withdraw: same rule as the due date. The record stays.
create or replace function public.dev_withdraw(p_enrolment uuid, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.dev_enrolments := public.dev_get_enrolment(p_enrolment);
  ttl text;
begin
  if not ((e.profile_id = auth.uid() and e.source = 'self' and public.module_level('development') >= 2)
          or public.dev_can_manage(e.profile_id)) then
    raise exception 'Only your manager can withdraw a course they assigned';
  end if;
  if e.status in ('completed', 'withdrawn') then raise exception 'This course is already closed'; end if;
  perform set_config('app.dev_comment', coalesce(p_comment, ''), true);
  update public.dev_enrolments set status = 'withdrawn', withdrawn_at = now() where id = e.id;
  perform set_config('app.dev_comment', '', true);
  select title into ttl from public.dev_courses where id = e.course_id;
  perform public.dev_notify(e.profile_id, 'Course withdrawn: ' || ttl,
    public.dev_name(auth.uid()) || ' withdrew ' || ttl || '.' || coalesce(' ' || nullif(trim(p_comment), ''), ''), '/development');
end $$;

-- Set the pathway a person is working towards.
create or replace function public.dev_set_tier(p_profile uuid, p_tier uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_profile = auth.uid() and public.module_level('development') < 4 or not public.dev_can_manage(p_profile) then
    raise exception 'Only an Administrator or the person''s manager can set their leadership pathway';
  end if;
  update public.profiles set leadership_tier_id = p_tier where id = p_profile;
end $$;

-- Daily: 7 days before the due date, and once when overdue (WA time).
create or replace function public.dev_due_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  r     record;
  n     int := 0;
  today date := public.perth_today();
begin
  for r in
    select e.id, e.profile_id, e.due_date, c.title
      from public.dev_enrolments e join public.dev_courses c on c.id = e.course_id
     where e.status in ('not_started', 'in_progress') and e.due_date = today + 7 and e.due_reminder_on is null
  loop
    perform public.dev_notify(r.profile_id, 'Course due in 7 days: ' || r.title,
      'Due ' || public.dev_date(r.due_date) || '. Finish it on Alison, then send your proof of completion in the app.', '/development');
    update public.dev_enrolments set due_reminder_on = today where id = r.id;
    n := n + 1;
  end loop;
  for r in
    select e.id, e.profile_id, e.due_date, c.title
      from public.dev_enrolments e join public.dev_courses c on c.id = e.course_id
     where e.status in ('not_started', 'in_progress') and e.due_date < today and e.overdue_reminder_on is null
  loop
    perform public.dev_notify(r.profile_id, 'Course overdue: ' || r.title,
      'It was due ' || public.dev_date(r.due_date) || '. Finish it, or talk to your manager about a new date.', '/development');
    update public.dev_enrolments set overdue_reminder_on = today where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'development-reminders') then
      -- 08:20 WA time
      perform cron.schedule('development-reminders', '20 0 * * *', 'select public.dev_due_reminders()');
    end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke execute on function public.dev_can_manage(uuid), public.dev_can_see(uuid), public.dev_notify(uuid, text, text, text),
  public.dev_name(uuid), public.dev_require(int), public.dev_check_due(date), public.dev_get_enrolment(uuid),
  public.dev_enrol_self(uuid), public.dev_assign_courses(uuid[], uuid[], date, text), public.dev_assign_pathway(uuid[], uuid, date, text),
  public.dev_start(uuid), public.dev_submit(uuid, text, text, text), public.dev_verify(uuid, boolean, text),
  public.dev_set_due_date(uuid, date, text), public.dev_withdraw(uuid, text), public.dev_set_tier(uuid, uuid),
  public.dev_due_reminders(), public.dev_enrolment_after_write(), public.dev_enrolment_before_write(),
  public.dev_course_before_write() from public, anon;
revoke execute on function public.dev_notify(uuid, text, text, text), public.dev_due_reminders(), public.dev_get_enrolment(uuid),
  public.dev_enrolment_after_write(), public.dev_enrolment_before_write(), public.dev_course_before_write() from authenticated;
grant execute on function public.dev_can_manage(uuid), public.dev_can_see(uuid), public.dev_name(uuid), public.dev_require(int),
  public.dev_check_due(date), public.dev_enrol_self(uuid), public.dev_assign_courses(uuid[], uuid[], date, text),
  public.dev_assign_pathway(uuid[], uuid, date, text), public.dev_start(uuid), public.dev_submit(uuid, text, text, text),
  public.dev_verify(uuid, boolean, text), public.dev_set_due_date(uuid, date, text), public.dev_withdraw(uuid, text),
  public.dev_set_tier(uuid, uuid) to authenticated;
