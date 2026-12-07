-- Wellbeing tests: the daily fatigue check (scoring, alerts, privacy) and the
-- anonymous monthly survey (once a month, no names, results only for 5 or more).
-- Runs after ops_test.sql and reuses its org chart:
--   11 Admin · 12 safety lead · 71 Mia Manager → 72 Uma, 73 Ugo, 75 Max Manager → 76 Una · 13 internal PM
\set ON_ERROR_STOP 1
reset role;
select set_config('request.jwt.claims', '{}', false);
delete from public.notifications where title in ('Not fit for work', 'Fatigue check: amber');
delete from public.notification_outbox where subject in ('Not fit for work', 'Fatigue check: amber');

-- ---------------------------------------------------------------------------
-- Daily fatigue check: the result is worked out in the database
-- ---------------------------------------------------------------------------
set role authenticated;
select tests.login('73737373-7373-7373-7373-737373737373');
insert into public.wellbeing_checkins (sleep_24h, sleep_48h, alertness, awake_longer, other_factor, causes)
values ('7plus', '12plus', 2, false, false, '{early_start}');
select tests.assert_count($$select 1 from public.wellbeing_checkins where result = 'green' and fit_for_work and causes = '{}'$$, 1,
  'green: 7+ hours, alert, no to D4 and D5; causes are only kept for amber or red');

insert into public.wellbeing_checkins (sleep_24h, sleep_48h, alertness, awake_longer, other_factor, causes)
values ('7plus', '12plus', 2, false, false, '{}'), ('5to7', '12plus', 2, false, false, '{early_start,commute}'),
       ('7plus', '12plus', 4, false, false, '{}'), ('7plus', '12plus', 2, false, true, '{illness}');
select tests.assert_count($$select 1 from public.wellbeing_checkins where result = 'amber' and fit_for_work$$, 3,
  'amber: 5 to under 7 hours, alertness 4 or 5, or something else affecting work');

insert into public.wellbeing_checkins (sleep_24h, sleep_48h, alertness, awake_longer, other_factor)
values ('lt5', '12plus', 1, false, false), ('7plus', 'lt12', 1, false, false), ('7plus', '12plus', 6, false, false), ('7plus', '12plus', 1, true, false);
select tests.assert_count($$select 1 from public.wellbeing_checkins where result = 'red' and not fit_for_work$$, 4,
  'red: under 5 hours in 24, under 12 in 48, alertness 6 or 7, or awake longer than slept');
select tests.assert_count($$select 1 from public.wellbeing_checkins where result = 'red' and sleep_24h = 'lt5' and alertness = 1$$, 1,
  'the most serious row applies');
select tests.assert_fails($$insert into public.wellbeing_checkins (sleep_24h, alertness) values ('7plus', 2)$$, 'every fatigue question must be answered');
select tests.assert_fails($$insert into public.wellbeing_checkins (sleep_24h, sleep_48h, alertness, awake_longer, other_factor, causes)
  values ('lt5', 'lt12', 7, true, true, '{long_hours,shift_work,early_start,commute}')$$, 'up to 3 causes');
insert into public.wellbeing_checkins (sleep_24h, sleep_48h, alertness, awake_longer, other_factor, result, fit_for_work)
values ('lt5', 'lt12', 7, true, true, 'green', true);
select tests.assert_count($$select 1 from public.wellbeing_checkins where result = 'red' and not fit_for_work$$, 5,
  'the app cannot set its own result');

reset role;
select tests.assert_count($$select 1 from public.notifications where title = 'Fatigue check: amber'
  and user_id = '71717171-7171-7171-7171-717171717171' and body like 'Ugo User''s fatigue check is amber today%' and body not like '%illness%'$$, 3,
  'amber: the line manager is told the name and colour, not the answers');
select tests.assert_count($$select 1 from public.notifications where title = 'Fatigue check: amber'
  and user_id <> '71717171-7171-7171-7171-717171717171'$$, 0, '… and nobody else');
select tests.assert_count($$select distinct user_id from public.notifications where title = 'Not fit for work'$$, 3,
  'red: the line manager and the safety team are told');
select tests.assert_count($$select 1 from public.notification_outbox where subject = 'Fatigue check: amber'$$, 3, 'amber alerts go by email too');
select tests.assert_count($$select 1 from public.audit_log where table_name = 'wellbeing_checkins'$$, 0, 'fatigue answers are not copied into the history');

set role authenticated;
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 from public.wellbeing_checkins where profile_id = '73737373-7373-7373-7373-737373737373'$$, 0,
  'the manager cannot read the answers');

-- ---------------------------------------------------------------------------
-- Monthly wellbeing survey: anonymous, once a month
-- ---------------------------------------------------------------------------
create or replace function pg_temp.survey(p_area text, p_stress int, p_m3a int) returns jsonb language sql as $$
  select jsonb_build_object('area', p_area, 'work_patterns', jsonb_build_array('standard', 'early'),
    'm3', jsonb_build_array(p_m3a, 4, 4, 5, 4, 3, 3, 4, 4, 5), 'harms', jsonb_build_array('none'),
    'stress', p_stress, 'drained', 2, 'health', 2, 'support_areas', jsonb_build_array('sleep', 'balance'),
    'knows_support', 'yes', 'one_change', 'More notice of roster changes', 'anything_else', '')
$$;

select tests.login('72727272-7272-7272-7272-727272727272');
select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 4, 2));
select tests.assert_fails($$select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 4, 2))$$, 'one survey per person per month');
select tests.assert_count($$select 1 from public.wellbeing_survey_completions where profile_id = auth.uid()$$, 1, 'a person can see they''ve done it');
select tests.assert_fails($$select * from public.wellbeing_survey_responses$$, 'nobody reads responses directly');
select tests.assert_fails($$select public.wellbeing_survey_results(current_date)$$, 'only Admin sees results');
select tests.assert_fails($$select * from public.wellbeing_survey_group(current_date, null)$$, 'the grouping function is internal');

select tests.login('73737373-7373-7373-7373-737373737373');
select tests.assert_fails($$select public.submit_wellbeing_survey(pg_temp.survey('Somewhere made up', 3, 4))$$, 'work areas come from the Admin''s list');
select tests.assert_fails($$select public.submit_wellbeing_survey(pg_temp.survey(null, 9, 4))$$, 'answers must be on the scale');
select tests.assert_count($$select 1 from public.wellbeing_survey_completions$$, 0, 'a failed survey isn''t counted as done');
select tests.assert_count($$select 1 from public.wellbeing_survey_completions$$, 0, 'people can''t see who else has done it');
select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 2, 4));

reset role;
select tests.assert_count($$select 1 from information_schema.columns where table_name = 'wellbeing_survey_responses'
  and column_name in ('profile_id', 'created_by', 'created_at', 'submitted_at')$$, 0, 'responses hold no name, person or time');
select tests.assert_count($$select 1 from public.audit_log where table_name like 'wellbeing_survey%'$$, 0, 'survey answers are not copied into the history');

set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
select tests.assert_count($$select 1 where (public.wellbeing_survey_results(current_date)->>'hidden')::boolean
  and (public.wellbeing_survey_results(current_date)->>'total')::int = 2$$, 1, 'under 5 responses: no figures, only the count');

select tests.login('75757575-7575-7575-7575-757575757575');
select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 5, 1));
select tests.login('76767676-7676-7676-7676-767676767676');
select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 3, 4));
select tests.login('71717171-7171-7171-7171-717171717171');
select public.submit_wellbeing_survey(pg_temp.survey('Field and site crews', 4, 2));
select tests.login('13131313-1313-1313-1313-131313131313');
select public.submit_wellbeing_survey(pg_temp.survey('Workshop and yard', 1, 5));

select tests.login('11111111-1111-1111-1111-111111111111');
create temp table r as select public.wellbeing_survey_results(current_date) j;
select tests.assert_count($$select 1 from r where (j->>'hidden')::boolean = false and (j->>'responses')::int = 6$$, 1, '6 responses: figures show for everyone');
select tests.assert_count($$select 1 from r where j->'m3'->0->>'2' = '2' and j->'m3'->0->>'1' = '1' and j->'m3'->0->>'4' = '2' and j->'m3'->0->>'5' = '1'$$, 1,
  'M3 statements are counted per answer');
select tests.assert_count($$select 1 from r where j->'stress'->>'4' = '2' and j->'knows_support'->>'yes' = '6' and j->'work_patterns'->>'early' = '6'$$, 1,
  'scales and choose-all questions are counted');
select tests.assert_count($$select 1 from r where jsonb_array_length(j->'areas') = 1 and j->'areas'->0->>'area' = 'Field and site crews' and (j->>'merged')::int = 1$$, 1,
  'an area with under 5 responses is merged, never shown on its own');
select tests.assert_count($$select 1 from r where jsonb_array_length(j->'comments') = 6 and jsonb_array_length(j->'other') = 0$$, 1,
  'written answers are listed, blank ones dropped');
select tests.assert_count($$select 1 where (public.wellbeing_survey_results(current_date, 'Workshop and yard')->>'group') = 'Everyone'$$, 1,
  'asking for a small area shows everyone instead');
select tests.assert_count($$select 1 where (public.wellbeing_survey_results(current_date, 'Field and site crews')->>'responses')::int = 5$$, 1,
  'an area with 5 responses shows on its own');
reset role;

-- ---------------------------------------------------------------------------
-- Intranet page: anyone can read it, and it holds only information meant for everyone
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', false);
insert into public.wellbeing_resources (kind, title, phone, is_crisis, sort_order) values ('support', 'Test crisis line', '13 11 14', true, 1);
insert into public.wellbeing_resources (kind, title, phone, archived_at) values ('support', 'Old line', '1800 000 000', now());
insert into public.wellbeing_resources (kind, title, month, content, file_path)
values ('pack', 'Test pack', date_trunc('month', public.perth_today())::date, '{"main_topic":"Sleep","tips":["Rest"],"checked_on":"2026-12-01"}', 'storage:x/y.pdf');
insert into public.wellbeing_resources (kind, title, starts_at, location, dial_in, content)
values ('session', 'Test session', now() + interval '3 days', 'Online', 'https://example.com/secret-join', '{"mode":"online"}'),
       ('session', 'Past session', now() - interval '3 days', 'Online', null, '{}');
set role anon;
select tests.assert_count($$select 1 from jsonb_array_elements(public.wellbeing_public()->'support') e where e->>'title' = 'Test crisis line'$$, 1,
  'signed-out visitors can read the support lines');
select tests.assert_count($$select 1 from jsonb_array_elements(public.wellbeing_public()->'support') e where e->>'title' = 'Old line'$$, 0,
  'archived support lines are left out');
select tests.assert_count($$select 1 where public.wellbeing_public()->'pack'->'content'->>'main_topic' = 'Sleep'$$, 1,
  'this month''s pack is included');
select tests.assert_count($$select 1 where public.wellbeing_public()::text like '%secret-join%' or public.wellbeing_public()::text like '%storage:%'
  or public.wellbeing_public()::text like '%checked_on%'$$, 0, 'no dial-in links, files or internal notes');
select tests.assert_count($$select 1 from jsonb_array_elements(public.wellbeing_public()->'sessions') e where e->>'title' = 'Past session'$$, 0,
  'only upcoming sessions');
select tests.assert_fails($$select * from public.wellbeing_resources$$, 'signed-out visitors still cannot read the table');
reset role;
