-- Linked safety tool: TK5 / HAZ / INC numbers, links between records, Unsure and critical risks.
-- Runs after rls_test.sql (reuses its users and projects).
\set ON_ERROR_STOP 1
select set_config('request.jwt.claims', '', false);

create temp table sv as
select (select current_version_id from public.form_templates where name = 'Take 5 / Step Back Risk Assessment') as t5,
       (select current_version_id from public.form_templates where name = 'Hazard Report') as hz,
       (select current_version_id from public.form_templates where name = 'Incident Report') as inc,
       (select current_version_id from public.form_templates where category = 'daily_field_report' limit 1) as dfr,
       to_char(public.perth_today(), 'YYYYMMDD') as d;
grant select on sv to authenticated;
create temp table sid (k text primary key, id uuid);
grant select, insert on sid to authenticated;

select tests.assert_count($$select 1 from sv where t5 is not null and hz is not null and inc is not null$$, 1, 'all three safety forms are published');
select tests.assert_count($$select 1 from public.form_template_versions v join sv on v.id = sv.t5
  where v.schema->'settings'->>'kind' = 'take5' and v.schema::text like '%q-t5-know%' and v.schema::text like '%critical_risks%'$$,
  1, 'Take 5 follows the Take 5 card (stop and think, critical risks)');
select tests.assert_count($$select 1 from public.form_template_versions v join sv on v.id = sv.hz where v.schema::text like '%q-hz-desc%' and v.schema::text like '%q-hz-sup%'$$,
  1, 'Hazard Report keeps its questions and adds the BCS lead');

set role authenticated;
select tests.login('22222222-2222-2222-2222-222222222222');

-- A Take 5 with every answer Yes.
insert into sid select 't5ok', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers)
select (select id from sid where k = 't5ok'), t5, 'aaaaaaaa-0000-0000-0000-000000000001', 'submitted',
       '{"q-t5-know":"yes","q-t5-read":"yes","q-t5-ticket":"yes","q-t5-fit":"yes","q-t5-permit":"yes","q-t5-cr":{"BCS-CR-01":"yes"},"q-t5-happened":"no","q-t5-decision":"Safe to start"}'
  from sv;
select tests.assert_count($$select 1 from public.form_submissions s, sv where s.id = (select id from sid where k = 't5ok')
  and s.reference = 'TK5-' || sv.d || '-001' and (s.summary->>'critical_failures')::int = 0 and s.summary->>'form_kind' = 'take5'$$,
  1, 'Take 5 gets TK5-YYYYMMDD-001 and no critical failures when all Yes');

-- A Take 5 with an Unsure and a critical risk whose controls are not in place.
insert into sid select 't5no', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers)
select (select id from sid where k = 't5no'), t5, 'aaaaaaaa-0000-0000-0000-000000000001', 'submitted',
       '{"q-t5-know":"yes","q-t5-read":"unsure","q-t5-ticket":"yes","q-t5-fit":"yes","q-t5-permit":"yes","q-t5-cr":{"BCS-CR-01":"no","BCS-CR-03":"yes","BCS-CR-07":"unsure"},"q-t5-happened":"no","q-t5-decision":"Stopped and told the BCS lead"}'
  from sv;
select tests.assert_count($$select 1 from public.form_submissions s, sv where s.id = (select id from sid where k = 't5no')
  and s.reference = 'TK5-' || sv.d || '-002' and (s.summary->>'critical_failures')::int = 3$$,
  1, 'second Take 5 is -002; Unsure and two missing critical controls count as 3 critical failures');

-- A hazard raised from it carries the Take 5 number.
insert into sid select 'hz', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers, linked_from_id)
select (select id from sid where k = 'hz'), hz, 'aaaaaaaa-0000-0000-0000-000000000001', 'submitted',
       '{"q-hz-desc":"Missing handrail on stair tower","q-hz-loc":"East stair","q-hz-sup":"Ger"}', (select id from sid where k = 't5no')
  from sv;
select tests.assert_count($$select 1 from public.form_submissions s, sv where s.id = (select id from sid where k = 'hz')
  and s.reference = 'HAZ-' || sv.d || '-001' and s.linked_from_reference = 'TK5-' || sv.d || '-002' and s.summary->>'supervisor' = 'Ger'$$,
  1, 'hazard gets HAZ-YYYYMMDD-001 and stores the Take 5 number');
select tests.assert_count($$select 1 from public.record_links l, sv where l.from_id = (select id from sid where k = 't5no')
  and l.to_id = (select id from sid where k = 'hz') and l.to_reference = 'HAZ-' || sv.d || '-001'$$,
  1, 'the Take 5 is linked to the hazard (seen from the Take 5 side)');

-- The hazard escalated to an incident.
insert into sid select 'inc', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers, linked_from_id)
select (select id from sid where k = 'inc'), inc, 'aaaaaaaa-0000-0000-0000-000000000001', 'draft',
       '{"q-desc":"Worker slipped at the stair"}', (select id from sid where k = 'hz')
  from sv;
select tests.assert_count($$select 1 from public.form_submissions s, sv where s.id = (select id from sid where k = 'inc')
  and s.reference ~ ('^INC-' || sv.d || '-[0-9]{3}$') and s.linked_from_reference = 'HAZ-' || sv.d || '-001'$$,
  1, 'incident gets INC-YYYYMMDD-### and stores the hazard number');

-- The link can't be changed later, and a link to a record you can't see is dropped, not an error.
update public.form_submissions set linked_from_id = null, linked_from_reference = 'X' where id = (select id from sid where k = 'inc');
select tests.assert_count($$select 1 from public.form_submissions s, sv where s.id = (select id from sid where k = 'inc')
  and s.linked_from_id = (select id from sid where k = 'hz') and s.linked_from_reference = 'HAZ-' || sv.d || '-001'$$,
  1, 'a saved link cannot be changed');
insert into sid select 'hz2', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers, linked_from_id)
select (select id from sid where k = 'hz2'), hz, 'aaaaaaaa-0000-0000-0000-000000000001', 'draft', '{}', gen_random_uuid() from sv;
select tests.assert_count($$select 1 from public.form_submissions s where s.id = (select id from sid where k = 'hz2')
  and s.linked_from_id is null and s.linked_from_reference is null$$, 1, 'a link to a missing record is dropped and the report still saves');

-- Other forms keep their own numbers.
insert into sid select 'dfr', gen_random_uuid();
insert into public.form_submissions (id, template_version_id, project_id, status, answers)
select (select id from sid where k = 'dfr'), dfr, 'aaaaaaaa-0000-0000-0000-000000000001', 'draft', '{}' from sv;
select tests.assert_count($$select 1 from public.form_submissions where id = (select id from sid where k = 'dfr') and reference like 'DFR-%'$$,
  1, 'other forms keep their DFR- style numbers');

select tests.assert_fails($$select * from public.daily_reference_counters$$, 'workers cannot read or change the counters');
select tests.assert_fails($$select public.next_daily_reference('TK5')$$, 'workers cannot take a number directly');

-- Someone who can't see the records doesn't see the link.
select tests.login('33333333-3333-3333-3333-333333333333');
select tests.assert_count($$select 1 from public.record_links where from_id = (select id from sid where k = 't5no')$$, 0,
  'a subcontractor supervisor cannot see links between internal records');
reset role;

-- The count starts again each day.
insert into public.daily_reference_counters (prefix, day, last_value) values ('TK5', public.perth_today() - 1, 41);
select tests.assert_count($$select 1 from public.daily_reference_counters where prefix = 'TK5' and day = public.perth_today() and last_value = 2$$,
  1, 'yesterday''s count does not change today''s');
select tests.assert_count($$select 1 where public.next_daily_reference('ZZZ') = 'ZZZ-' || to_char(public.perth_today(), 'YYYYMMDD') || '-001'$$,
  1, 'a new prefix starts at 001');
