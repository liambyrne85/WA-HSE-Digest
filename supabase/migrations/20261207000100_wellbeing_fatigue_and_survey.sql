-- Wellbeing: the daily fatigue check and the monthly wellbeing survey, from the
-- Staff Wellbeing and Fatigue Survey (December 2026).
--
-- Daily fatigue check (D1 to D6): answers stay private to the person. The result
-- (green, amber or red) is worked out here, not in the app. Red tells the line
-- manager and the safety team; amber tells the line manager (or the safety team
-- when there is no line manager). They get the name and the colour, never the answers.
--
-- Monthly wellbeing survey (M1 to M11): anonymous. Responses hold no name, no
-- person id and no time stamp. A separate table records only that a person has
-- done this month's survey, so nobody can answer twice. Results are reported only
-- for groups of 5 or more responses. Responses are never changed, so they carry
-- no change history (the history would record who answered).

-- -----------------------------------------------------------------------------
-- 1. Daily fatigue check
-- -----------------------------------------------------------------------------
alter table public.wellbeing_checkins
  add column if not exists sleep_24h    text check (sleep_24h in ('lt5', '5to7', '7plus')),
  add column if not exists sleep_48h    text check (sleep_48h in ('lt12', '12plus')),
  add column if not exists alertness    smallint check (alertness between 1 and 7),
  add column if not exists awake_longer boolean,
  add column if not exists other_factor boolean,
  add column if not exists causes       text[] not null default '{}',
  add column if not exists result       text check (result in ('green', 'amber', 'red'));

alter table public.wellbeing_checkins alter column fit_for_work set default true;

alter table public.wellbeing_checkins
  add constraint wellbeing_checkins_causes_ok check (
    cardinality(causes) <= 3 and causes <@ array['long_hours', 'shift_work', 'early_start', 'commute', 'demanding_work',
      'breaks_recovery', 'conditions', 'family', 'poor_sleep', 'illness']::text[]),
  add constraint wellbeing_checkins_fatigue_complete check (
    sleep_24h is null or (sleep_48h is not null and alertness is not null and awake_longer is not null and other_factor is not null));

-- Check-ins from before the fatigue check: fit = green, not fit = red.
update public.wellbeing_checkins set result = case when fit_for_work then 'green' else 'red' end where result is null;

-- The result, worked out from the answers. If answers fall in more than one row, the most serious applies.
create or replace function public.wellbeing_checkin_score()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.sleep_24h is null then
    -- the earlier quick check-in (fit or not fit)
    new.result := case when coalesce(new.fit_for_work, true) then 'green' else 'red' end;
  else
    new.result := case
      when new.sleep_24h = 'lt5' or new.sleep_48h = 'lt12' or new.alertness >= 6 or new.awake_longer then 'red'
      when new.sleep_24h = '5to7' or new.alertness >= 4 or new.other_factor then 'amber'
      else 'green' end;
    new.fit_for_work := new.result <> 'red';
  end if;
  if new.result = 'green' then
    new.causes := '{}';   -- D6 is for amber or red only
  end if;
  return new;
end $$;

drop trigger if exists wellbeing_checkin_score on public.wellbeing_checkins;
create trigger wellbeing_checkin_score before insert on public.wellbeing_checkins
  for each row execute function public.wellbeing_checkin_score();

alter table public.wellbeing_checkins alter column result set not null;

-- Alerts: red to the line manager and the safety team; amber to the line manager
-- (or the safety team if there isn't one). Name and colour only.
create or replace function public.wellbeing_checkin_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who   text;
  msg   text;
  ttl   text;
  lm    uuid := public.line_manager_of(new.profile_id);
  day   text := to_char(new.checkin_date, 'DD/MM/YYYY');
  link  text := '/people/' || new.profile_id;
  ids   uuid[];
begin
  if new.result = 'green' then
    return new;
  end if;
  select full_name into who from public.profiles where id = new.profile_id;
  who := coalesce(who, 'A team member');

  if new.result = 'red' then
    ttl := 'Not fit for work';
    msg := who || '''s fatigue check is red today (' || day || '). They should not start safety-critical work or drive. '
           || 'Talk to them now about rest, other duties or a lift home.';
    select array_agg(distinct x) into ids from (
      select lm as x
      union
      select p.id from public.profiles p where p.is_active and public.module_level('safety_event', p.id) >= 4) r
     where x is not null and x <> new.profile_id;
  else
    ttl := 'Fatigue check: amber';
    msg := who || '''s fatigue check is amber today (' || day || '). Agree controls before they start safety-critical work, '
           || 'such as extra breaks, task rotation, a buddy check or no long solo drives, and check again halfway through the shift.';
    if lm is not null and lm <> new.profile_id then
      ids := array[lm];
    else
      select array_agg(p.id) into ids from public.profiles p
       where p.is_active and p.id <> new.profile_id and public.module_level('safety_event', p.id) >= 4;
    end if;
  end if;

  insert into public.notifications (user_id, title, body, link)
  select x, ttl, msg, link from unnest(coalesce(ids, '{}')) x;
  insert into public.notification_outbox (channel, recipient, subject, body, payload)
  select 'email', p.email, ttl, msg, jsonb_build_object('link', link)
    from public.profiles p
   where p.id = any(coalesce(ids, '{}')) and p.is_active and coalesce(p.email, '') <> '';
  return new;
end $$;

-- Team figures for leaders: counts only, and only for teams of 5 or more.
drop function if exists public.team_wellbeing_summary();
create function public.team_wellbeing_summary()
returns table (team_size int, checked_in_today int, checked_in_7_days int, not_fit_7_days int,
               checks_30_days int, amber_30_days int, red_30_days int, top_causes text[])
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
           count(*) filter (where c.checkin_date > public.perth_today() - 7 and c.result = 'red'),
           count(*) filter (where c.checkin_date > public.perth_today() - 30),
           count(*) filter (where c.checkin_date > public.perth_today() - 30 and c.result = 'amber'),
           count(*) filter (where c.checkin_date > public.perth_today() - 30 and c.result = 'red')
      into checked_in_today, checked_in_7_days, not_fit_7_days, checks_30_days, amber_30_days, red_30_days
      from public.wellbeing_checkins c
     where c.profile_id in (select public.my_team_ids());
    select coalesce(array_agg(k order by cnt desc, k), '{}') into top_causes from (
      select k, count(*) cnt
        from public.wellbeing_checkins c, unnest(c.causes) k
       where c.profile_id in (select public.my_team_ids()) and c.checkin_date > public.perth_today() - 30
       group by k order by count(*) desc, k limit 3) t;
  end if;
  return next;
end $$;
revoke all on function public.team_wellbeing_summary() from public, anon;
grant execute on function public.team_wellbeing_summary() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Monthly wellbeing survey (anonymous)
-- -----------------------------------------------------------------------------
-- M1 work areas: the Admin keeps this list (Workflow Settings › Lists).
insert into public.lookup_lists (key, name, description, visible_to_contractors, is_system) values
  ('wellbeing_areas', 'Wellbeing survey work areas',
   'Areas people choose in the monthly wellbeing survey. Results only show for an area with 5 or more responses.', true, true)
on conflict (key) do nothing;
insert into public.lookup_values (list_key, label, sort_order) values
  ('wellbeing_areas', 'Field and site crews', 1),
  ('wellbeing_areas', 'Workshop and yard', 2),
  ('wellbeing_areas', 'Office and support', 3)
on conflict (list_key, label) do nothing;

create table public.wellbeing_survey_responses (
  id             uuid primary key default gen_random_uuid(),
  survey_month   date not null check (extract(day from survey_month) = 1),
  -- M1: a work area, or null for "Prefer not to say"
  area           text check (length(area) <= 120),
  -- M2
  work_patterns  text[] not null check (cardinality(work_patterns) >= 1 and work_patterns <@ array['standard', 'early', 'shift', 'on_call',
                   'overtime', 'driving', 'alone_remote', 'physical', 'public']::text[]),
  -- M3 a to j: 1 strongly disagree … 5 strongly agree
  m3             smallint[] not null check (cardinality(m3) = 10 and array_position(m3, null) is null and 1 <= all(m3) and 5 >= all(m3)),
  -- M4
  harms          text[] not null check (cardinality(harms) >= 1 and harms <@ array['bullying', 'harassment', 'discrimination', 'public_aggression',
                   'colleague_aggression', 'traumatic', 'conflict', 'none', 'prefer_not']::text[]),
  -- M5, M6: 1 never … 5 almost always · M7: 1 excellent … 5 poor
  stress         smallint not null check (stress between 1 and 5),
  drained        smallint not null check (drained between 1 and 5),
  health         smallint not null check (health between 1 and 5),
  -- M8 (up to 3)
  support_areas  text[] not null check (cardinality(support_areas) between 1 and 3 and support_areas <@ array['sleep', 'stress', 'activity',
                   'eating', 'alcohol', 'smoking', 'balance', 'financial', 'health_checks', 'none']::text[]),
  -- M9
  knows_support  text not null check (knows_support in ('yes', 'not_sure', 'no')),
  -- M10, M11
  one_change     text check (length(one_change) <= 1000),
  anything_else  text check (length(anything_else) <= 1000)
);
create index wellbeing_survey_month_idx on public.wellbeing_survey_responses (survey_month);
alter table public.wellbeing_survey_responses enable row level security;
revoke all on public.wellbeing_survey_responses from anon, authenticated;
-- No policies: nobody reads or writes responses directly. Only the functions below do.

create table public.wellbeing_survey_completions (
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  survey_month date not null check (extract(day from survey_month) = 1),
  primary key (profile_id, survey_month)
);
alter table public.wellbeing_survey_completions enable row level security;
revoke all on public.wellbeing_survey_completions from anon, authenticated;
grant select on public.wellbeing_survey_completions to authenticated;
create policy wellbeing_survey_completions_own on public.wellbeing_survey_completions for select to authenticated
  using (profile_id = auth.uid());

create or replace function public.wellbeing_survey_month()
returns date language sql stable set search_path = public as $$
  select date_trunc('month', public.perth_today())::date
$$;

-- Send this month's survey. Once per person per month; the response itself carries no name.
create or replace function public.submit_wellbeing_survey(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  m    date := public.wellbeing_survey_month();
  a    text := nullif(trim(p->>'area'), '');
  arr  text[];
begin
  if auth.uid() is null or public.module_level('wellbeing') < 2 then
    raise exception 'You don''t have access to the wellbeing survey';
  end if;
  if exists (select 1 from public.wellbeing_survey_completions c where c.profile_id = auth.uid() and c.survey_month = m) then
    raise exception 'You''ve already done this month''s survey. Thank you.';
  end if;
  if a is not null and not exists (select 1 from public.lookup_values v where v.list_key = 'wellbeing_areas' and v.label = a and v.is_active) then
    raise exception 'Choose a work area from the list';
  end if;

  insert into public.wellbeing_survey_completions (profile_id, survey_month) values (auth.uid(), m);
  insert into public.wellbeing_survey_responses (survey_month, area, work_patterns, m3, harms, stress, drained, health,
                                                 support_areas, knows_support, one_change, anything_else)
  values (
    m, a,
    array(select jsonb_array_elements_text(coalesce(p->'work_patterns', '[]'))),
    array(select x::smallint from jsonb_array_elements_text(coalesce(p->'m3', '[]')) with ordinality t(x, i) order by i),
    array(select jsonb_array_elements_text(coalesce(p->'harms', '[]'))),
    (p->>'stress')::smallint, (p->>'drained')::smallint, (p->>'health')::smallint,
    array(select jsonb_array_elements_text(coalesce(p->'support_areas', '[]'))),
    p->>'knows_support',
    nullif(trim(p->>'one_change'), ''), nullif(trim(p->>'anything_else'), ''));
end $$;

-- The responses one report covers: a month, and everyone or one work area.
create or replace function public.wellbeing_survey_group(p_month date, p_area text)
returns setof public.wellbeing_survey_responses language sql stable security definer set search_path = public as $$
  select * from public.wellbeing_survey_responses r
   where r.survey_month = date_trunc('month', p_month)::date
     and (p_area is null or coalesce(r.area, 'Prefer not to say') = p_area)
$$;

-- Results for Admin: counts only, and nothing for a group under 5 responses.
-- Work areas under 5 responses are merged into the whole-company figures and never shown on their own.
create or replace function public.wellbeing_survey_results(p_month date, p_area text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m      date := date_trunc('month', coalesce(p_month, public.wellbeing_survey_month()))::date;
  total  int;
  n      int;
  shown  jsonb;
  shown_n int;
  out    jsonb;
begin
  if public.module_level('wellbeing') < 4 then
    raise exception 'Only Admin can see the survey results';
  end if;
  select count(*) into total from public.wellbeing_survey_responses where survey_month = m;
  select coalesce(jsonb_agg(jsonb_build_object('area', a, 'responses', c) order by a), '[]'), coalesce(sum(c), 0)
    into shown, shown_n
    from (select coalesce(area, 'Prefer not to say') a, count(*) c from public.wellbeing_survey_responses
           where survey_month = m group by 1 having count(*) >= 5) x;
  if p_area is not null and not exists (select 1 from jsonb_array_elements(shown) e where e->>'area' = p_area) then
    p_area := null;   -- small groups are never shown on their own
  end if;
  select count(*) into n from public.wellbeing_survey_group(m, p_area);

  out := jsonb_build_object(
    'month', m, 'total', total, 'areas', shown, 'merged', total - shown_n,
    'group', coalesce(p_area, 'Everyone'), 'responses', n,
    'months', (select coalesce(jsonb_agg(jsonb_build_object('month', survey_month, 'responses', c) order by survey_month desc), '[]')
                 from (select survey_month, count(*) c from public.wellbeing_survey_responses group by 1) t));
  if n < 5 then
    return out || jsonb_build_object('hidden', true);
  end if;

  return out || jsonb_build_object(
    'hidden', false,
    'work_patterns', (select coalesce(jsonb_object_agg(k, c), '{}') from
                        (select k, count(*) c from public.wellbeing_survey_group(m, p_area) s, unnest(s.work_patterns) k group by k) t),
    'm3', (select coalesce(jsonb_agg(d order by i), '[]') from
             (select i, jsonb_object_agg(v::text, c) d from
                (select i, v, count(*) c from public.wellbeing_survey_group(m, p_area) s, unnest(s.m3) with ordinality u(v, i) group by i, v) t
               group by i) z),
    'harms', (select coalesce(jsonb_object_agg(k, c), '{}') from
                (select k, count(*) c from public.wellbeing_survey_group(m, p_area) s, unnest(s.harms) k group by k) t),
    'stress', (select coalesce(jsonb_object_agg(stress::text, c), '{}') from
                 (select stress, count(*) c from public.wellbeing_survey_group(m, p_area) group by 1) t),
    'drained', (select coalesce(jsonb_object_agg(drained::text, c), '{}') from
                  (select drained, count(*) c from public.wellbeing_survey_group(m, p_area) group by 1) t),
    'health', (select coalesce(jsonb_object_agg(health::text, c), '{}') from
                 (select health, count(*) c from public.wellbeing_survey_group(m, p_area) group by 1) t),
    'support_areas', (select coalesce(jsonb_object_agg(k, c), '{}') from
                        (select k, count(*) c from public.wellbeing_survey_group(m, p_area) s, unnest(s.support_areas) k group by k) t),
    'knows_support', (select coalesce(jsonb_object_agg(knows_support, c), '{}') from
                        (select knows_support, count(*) c from public.wellbeing_survey_group(m, p_area) group by 1) t),
    -- written answers in alphabetical order, so their order says nothing about who answered when
    'comments', (select coalesce(jsonb_agg(one_change order by one_change), '[]') from public.wellbeing_survey_group(m, p_area) where one_change is not null),
    'other', (select coalesce(jsonb_agg(anything_else order by anything_else), '[]') from public.wellbeing_survey_group(m, p_area) where anything_else is not null));
end $$;

revoke all on function public.wellbeing_survey_month(), public.submit_wellbeing_survey(jsonb),
  public.wellbeing_survey_group(date, text), public.wellbeing_survey_results(date, text) from public, anon;
grant execute on function public.wellbeing_survey_month(), public.submit_wellbeing_survey(jsonb),
  public.wellbeing_survey_results(date, text) to authenticated;
-- wellbeing_survey_group is internal: only the results function uses it.
revoke all on function public.wellbeing_survey_group(date, text) from authenticated;
