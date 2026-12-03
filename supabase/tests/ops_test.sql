-- Ops platform tests: org chart, team access, standalone/asset actions,
-- line-manager approvals, plant compliance and services, wellbeing privacy.
-- Runs last (reuses the other suites' people, projects and vehicles):
--   11 admin (Director) · 12 HSET (full Safety) · 13 internal PM (P1)
-- New here:
--   71 Mia Manager (reports to 11) · 72 Uma User and 73 Ugo User (report to 71)
--   75 Max Manager (reports to 71) · 76 Una User (reports to 75)
\set ON_ERROR_STOP 1
select set_config('request.jwt.claims', '{}', false);

insert into public.user_invitations (email, full_name, role, organization_id, manager_id)
select x.email, x.name, x.role::public.app_role, (select id from public.organizations where type = 'internal'), x.mgr
  from (values
    ('mia@internal.test', 'Mia Manager', 'project_manager', '11111111-1111-1111-1111-111111111111'::uuid),
    ('uma@internal.test', 'Uma User', 'worker', null),
    ('ugo@internal.test', 'Ugo User', 'worker', null),
    ('max@internal.test', 'Max Manager', 'project_manager', null),
    ('una@internal.test', 'Una User', 'worker', null)) x(email, name, role, mgr);
insert into auth.users (id, email) values ('71717171-7171-7171-7171-717171717171', 'mia@internal.test');
select tests.assert_count($$select 1 from public.profiles where id = '71717171-7171-7171-7171-717171717171' and manager_id = '11111111-1111-1111-1111-111111111111'$$,
  1, 'the manager named on an invitation is set when the person joins');
update public.user_invitations set manager_id = '71717171-7171-7171-7171-717171717171' where email in ('uma@internal.test', 'ugo@internal.test', 'max@internal.test');
insert into auth.users (id, email) values
  ('72727272-7272-7272-7272-727272727272', 'uma@internal.test'),
  ('73737373-7373-7373-7373-737373737373', 'ugo@internal.test'),
  ('75757575-7575-7575-7575-757575757575', 'max@internal.test');
update public.user_invitations set manager_id = '75757575-7575-7575-7575-757575757575' where email = 'una@internal.test';
insert into auth.users (id, email) values ('76767676-7676-7676-7676-767676767676', 'una@internal.test');
insert into public.project_members (project_id, profile_id, is_primary) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '72727272-7272-7272-7272-727272727272', true);

-- ---------------------------------------------------------------------------
-- Org chart
-- ---------------------------------------------------------------------------
select tests.assert_count($$select 1 from public.team_ids('71717171-7171-7171-7171-717171717171')$$, 4, 'a manager''s team includes people further down the line');
select tests.assert_fails($$update public.profiles set manager_id = '76767676-7676-7676-7676-767676767676' where id = '71717171-7171-7171-7171-717171717171'$$,
  'reporting lines cannot loop');
select tests.assert_fails($$update public.profiles set manager_id = id where id = '72727272-7272-7272-7272-727272727272'$$, 'nobody reports to themselves');

set role authenticated;
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 from public.profiles where id in ('72727272-7272-7272-7272-727272727272', '73737373-7373-7373-7373-737373737373',
  '75757575-7575-7575-7575-757575757575', '76767676-7676-7676-7676-767676767676')$$, 4, 'a manager sees their whole team');
update public.profiles set employee_number = 'E-72', phone = '0400 111 222' where id = '72727272-7272-7272-7272-727272727272';
select tests.assert_count($$select 1 from public.profiles where id = '72727272-7272-7272-7272-727272727272' and employee_number = 'E-72'$$, 1, 'a manager updates a team member''s details');
select tests.assert_fails($$update public.profiles set role = 'admin' where id = '72727272-7272-7272-7272-727272727272'$$, 'only admins change roles');
select tests.assert_fails($$update public.profiles set manager_id = '13131313-1313-1313-1313-131313131313' where id = '73737373-7373-7373-7373-737373737373'$$,
  'a manager can only move people within their own team');
update public.profiles set manager_id = '75757575-7575-7575-7575-757575757575' where id = '73737373-7373-7373-7373-737373737373';
select tests.assert_count($$select 1 from public.profiles where id = '73737373-7373-7373-7373-737373737373' and manager_id = '75757575-7575-7575-7575-757575757575'$$,
  1, 'a manager moves someone within their team');
update public.profiles set manager_id = '71717171-7171-7171-7171-717171717171' where id = '73737373-7373-7373-7373-737373737373';
select tests.login('75757575-7575-7575-7575-757575757575');
select tests.assert_count($$select 1 from public.profiles where id = '72727272-7272-7272-7272-727272727272'$$, 0, 'a manager does not see their peers'' teams');
select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_count('select 1 from public.profiles', 1, 'a User sees only their own full profile');
select tests.assert_count($$select 1 from public.profile_directory where id = '71717171-7171-7171-7171-717171717171' and manager_id = '11111111-1111-1111-1111-111111111111'$$,
  1, '… but the name list (with reporting lines) covers everyone at BCS');
select tests.assert_fails($$update public.profiles set manager_id = null where id = auth.uid()$$, 'people cannot change their own manager');
select tests.assert_fails($$insert into public.projects (code, name, status) values ('PX', 'Rogue', 'active')$$, 'Users cannot create projects');
select tests.login('71717171-7171-7171-7171-717171717171');
insert into public.projects (code, name, status) values ('P9', 'Karratha Gas Plant', 'active');
select tests.assert_count($$select 1 from public.projects where code = 'P9'$$, 1, 'Managers create projects');
reset role;

-- ---------------------------------------------------------------------------
-- Actions: standalone, against plant, and team visibility
-- ---------------------------------------------------------------------------
create temp table oa (k text primary key, id uuid);
grant select, insert on oa to authenticated;
set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
with x as (
  insert into public.actions (title, assignee_id, due_date, priority)
  values ('Replace frayed lanyard', '72727272-7272-7272-7272-727272727272', current_date + 3, 'high') returning id)
insert into oa select 'general', id from x;
select tests.assert_count($$select 1 from public.actions a join oa on oa.id = a.id and oa.k = 'general'
  where a.source_module = 'general' and a.reference like 'ACT-%' and a.status = 'open'$$, 1, 'a User raises an action on its own (no form)');
insert into public.actions (title, assignee_id, due_date) values ('Ask about rosters', '71717171-7171-7171-7171-717171717171', current_date + 3);
select tests.assert_count($$select 1 from public.actions where title = 'Ask about rosters'$$, 1, 'a User can raise an action for their manager');
select tests.assert_fails($$insert into public.actions (title, assignee_id, due_date) values ('x', '13131313-1313-1313-1313-131313131313', current_date)$$,
  'a User cannot assign to someone outside their team or project');
select tests.login('73737373-7373-7373-7373-737373737373');
select tests.assert_count($$select 1 from public.actions where id = (select id from oa where k = 'general')$$, 0, 'a team-mate does not see it');
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 from public.actions where id = (select id from oa where k = 'general')$$, 1, 'the manager sees their team''s actions');
update public.actions set due_date = current_date + 10 where id = (select id from oa where k = 'general');
select tests.assert_count($$select 1 from public.actions where id = (select id from oa where k = 'general') and due_date = current_date + 10$$,
  1, 'the manager can change a team member''s action');
with x as (
  insert into public.actions (title, assignee_id, due_date, vehicle_id)
  values ('Replace cracked mirror', '72727272-7272-7272-7272-727272727272', current_date + 2, 'bbbbbbbb-0000-0000-0000-000000000002') returning id)
insert into oa select 'plant', id from x;
select tests.login('75757575-7575-7575-7575-757575757575');
select tests.assert_count($$select 1 from public.actions where id = (select id from oa where k = 'general')$$, 0, 'other managers do not see it');
reset role;
select tests.assert_count($$select 1 from public.actions a join oa on oa.id = a.id and oa.k = 'plant'
  where a.source_module = 'vehicle' and a.source_reference = 'HIAB-02' and a.project_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  1, 'an action on a plant item takes its fleet number and project');

-- ---------------------------------------------------------------------------
-- Approvals by the line manager
-- ---------------------------------------------------------------------------
insert into public.workflow_rules (name, module, trigger_event, trigger_config, approval_chain, actions, priority)
values ('DFR to line manager', 'daily_field_report', 'status_changed', '{"to_status":"submitted"}',
        '[{"step":1,"role":"project_manager","approver":"line_manager"}]',
        '[{"type":"in_app","recipients":["manager"],"message":"A Daily Work Log needs your approval"}]', 10);
set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
insert into public.form_submissions (template_version_id, project_id, status, answers)
select (select current_version_id from public.form_templates where category = 'daily_field_report' limit 1),
       'aaaaaaaa-0000-0000-0000-000000000001', 'submitted', '{"q-shift":"Day"}';
insert into oa select 'dfr', id from public.form_submissions where submitted_by = auth.uid() order by created_at desc limit 1;
reset role;
select tests.assert_count($$select 1 from public.record_approvals where submission_id = (select id from oa where k = 'dfr')
  and approver_id = '71717171-7171-7171-7171-717171717171' and status = 'pending'$$, 1, 'the approval step goes to the submitter''s manager');
select tests.assert_count($$select 1 from public.notifications where user_id = '71717171-7171-7171-7171-717171717171' and body like '%needs your approval%'$$,
  1, 'the manager is notified');
set role authenticated;
select tests.login('75757575-7575-7575-7575-757575757575');
select tests.assert_fails($$select public.decide_approval((select id from public.record_approvals where approver_id = '71717171-7171-7171-7171-717171717171' limit 1), 'approved')$$,
  'another manager cannot decide it');
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 from public.form_submissions where id = (select id from oa where k = 'dfr')$$, 1, 'the manager can open the record');
select public.decide_approval((select a.id from public.record_approvals a where a.approver_id = '71717171-7171-7171-7171-717171717171' and a.status = 'pending' limit 1), 'approved');
reset role;
select tests.assert_count($$select 1 from public.record_approvals where approver_id = '71717171-7171-7171-7171-717171717171' and status = 'approved'
  and decided_by = '71717171-7171-7171-7171-717171717171'$$, 1, 'the line manager approves');
update public.workflow_rules set is_enabled = false where name = 'DFR to line manager';

-- ---------------------------------------------------------------------------
-- Plant & Equipment: compliance and service records
-- ---------------------------------------------------------------------------
update public.vehicles set category = 'vehicle',
       compliance = jsonb_build_array(jsonb_build_object('kind', 'registration', 'label', 'Registration', 'due_date', (current_date + 5)::text))
 where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select tests.assert_count($$select 1 from public.vehicles where public.asset_next_due(compliance) = current_date + 5$$, 1, 'next compliance date is worked out');
select set_config('request.jwt.claims', '{}', false);
select public.run_scheduled_workflows();
select tests.assert_count($$select 1 from public.notifications where body like 'Registration for HIAB-02 is due on%'$$, 5,
  'compliance due soon alerts Admin and everyone with full plant access (HSET and Managers)');
set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_fails($$insert into public.asset_services (vehicle_id, kind) values ('bbbbbbbb-0000-0000-0000-000000000002', 'service')$$, 'Users cannot add service records');
select tests.login('71717171-7171-7171-7171-717171717171');
insert into public.asset_services (vehicle_id, kind, next_due, provider) values ('bbbbbbbb-0000-0000-0000-000000000002', 'service', current_date + 180, 'Pilbara Diesel');
select tests.assert_count($$select 1 from public.asset_services where provider = 'Pilbara Diesel'$$, 1, 'Managers log a service');
select tests.assert_fails($$delete from public.asset_services$$, 'service records cannot be deleted');
reset role;

-- ---------------------------------------------------------------------------
-- Wellbeing
-- ---------------------------------------------------------------------------
set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
insert into public.wellbeing_checkins (fit_for_work, fatigue, workload, mood, note) values (false, 2, 4, 2, 'Rough night with the baby');
select tests.assert_count('select 1 from public.wellbeing_checkins', 1, 'people see their own check-ins');
select tests.assert_fails($$insert into public.wellbeing_checkins (profile_id, fit_for_work) values ('73737373-7373-7373-7373-737373737373', true)$$,
  'nobody checks in for someone else');
select tests.assert_count($$select 1 from public.wellbeing_resources where title = 'MATES in Construction' and phone = '1300 642 111'$$, 1, 'MATES in Construction is listed');
select tests.assert_fails($$insert into public.wellbeing_resources (kind, title) values ('pack', 'x')$$, 'only Admin adds packs and sessions');
select tests.assert_fails($$select * from public.team_wellbeing_summary()$$, 'Users cannot see team figures');
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count('select 1 from public.wellbeing_checkins', 0, 'the manager cannot read anyone''s check-ins');
select tests.assert_count($$select 1 from public.team_wellbeing_summary() where team_size = 4 and checked_in_today is null$$, 1,
  'team figures are hidden for teams under 5');
reset role;
select tests.assert_count($$select 1 from public.notifications where title = 'Not fit for work'
  and user_id in ('71717171-7171-7171-7171-717171717171', '11111111-1111-1111-1111-111111111111', '12121212-1212-1212-1212-121212121212')
  and body like 'Uma User said they are not fit for work today%' and body not like '%baby%'$$, 3,
  'not fit for work: the manager and the safety team are told the name only');
select tests.assert_count($$select 1 from public.notification_outbox where subject = 'Not fit for work'$$, 3, '… by email as well');
select tests.assert_count($$select 1 from public.audit_log where table_name = 'wellbeing_checkins'$$, 0, 'check-ins are not copied into the history');
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
insert into public.wellbeing_resources (kind, title, month, url) values ('pack', 'December pack', '2026-12-01', 'https://example.com/pack.pdf');
insert into public.wellbeing_resources (kind, title, starts_at, dial_in) values ('session', 'Sleep and shift work', now() + interval '10 days', 'https://example.com/join');
select tests.assert_count($$select 1 from public.wellbeing_resources where kind in ('pack', 'session')$$, 2, 'Admin adds a monthly pack and a session');
select public.import_wellbeing_pack($${"month":"2027-01","main_topic":"Sleep and shift work","intro":"Sleep on swings.",
  "tips":["Keep the room dark"],"videos":[{"title":"Sleeping on nights","url":"https://example.com/v1","minutes":6}],
  "online_sessions":[{"title":"Sleep webinar","starts_at":"2027-01-14T18:30:00+08:00","dial_in":"https://example.com/join"}],
  "in_person_sessions":[{"title":"Dads group","starts_at":"2027-01-20T10:00:00+08:00","venue":"Community Hall","suburb":"Joondalup","state":"WA"}]}$$::jsonb);
select tests.assert_count($$select 1 from public.wellbeing_resources where kind = 'pack' and month = '2027-01-01' and archived_at is null
  and content->>'main_topic' = 'Sleep and shift work' and jsonb_array_length(content->'videos') = 1$$, 1, 'a whole pack imports in one go');
select tests.assert_count($$select 1 from public.wellbeing_resources where kind = 'session' and month = '2027-01-01' and archived_at is null
  and (location = 'Online' or location = 'Community Hall, Joondalup WA')$$, 2, '… with its online and in-person sessions');
select public.import_wellbeing_pack('{"month":"2027-01","main_topic":"Money","videos":[]}'::jsonb);
select tests.assert_count($$select 1 from public.wellbeing_resources where month = '2027-01-01' and archived_at is not null$$, 3,
  'importing a month again archives the earlier pack and its sessions');
select tests.assert_fails($$select public.import_wellbeing_pack('{"month":"2027-02","main_topic":"x","videos":[{"title":"v","url":"http://x.com"}]}'::jsonb)$$,
  'video links must be https');
select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_fails($$select public.import_wellbeing_pack('{"month":"2027-03","main_topic":"x"}'::jsonb)$$, 'Users cannot publish a pack');
reset role;

-- ---------------------------------------------------------------------------
-- Forms
-- ---------------------------------------------------------------------------
select tests.assert_count($$select 1 from public.form_templates t join public.form_template_versions v on v.id = t.current_version_id
  where t.category = 'field_leadership' and v.schema->'settings'->>'kind' = 'ccv' and v.schema->'settings'->>'criticalRisk' like 'BCS-CR-0_'$$, 8,
  'one CCV per critical risk');
select tests.assert_count($$select 1 from public.form_templates t join public.form_template_versions v on v.id = t.current_version_id
  where t.name = 'Incident Report' and t.current_version >= 2 and v.schema::text like '%"q-people"%'$$, 1, 'Safety Event Report is now Incident Report (new version)');
select tests.assert_count($$select 1 from public.form_templates where name = 'Safety Event Report'$$, 0, '… and keeps one template (no duplicate)');
select tests.assert_count($$select 1 from public.form_templates t join public.form_template_versions v on v.id = t.current_version_id
  where t.name = 'Vehicle Pre-Start' and v.schema->'settings'->>'assetCategory' = 'vehicle' and v.schema::text like '%q-v-tyres%'$$, 1,
  'Vehicle Pre-Start keeps its questions and is linked to the Vehicles category');
select tests.assert_count($$select 1 from public.form_templates where name in ('Hazard Report', 'General Workplace Inspection', 'Ladder Pre-Use Check',
  'Electrical Equipment Pre-Use Check', 'Daily Work Log') and status = 'published'$$, 5, 'new forms are published');

-- ---------------------------------------------------------------------------
-- HSE Manager: full Safety access carries the old HSET powers
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', false);
update public.profiles set role = 'project_manager', access_profile_id = (select id from public.access_profiles where name = 'HSE Manager')
 where id = '12121212-1212-1212-1212-121212121212';
set role authenticated;
select tests.login('12121212-1212-1212-1212-121212121212');
select tests.assert_count($$select 1 where public.is_leader()$$, 1, '… and with full Safety access they still see everything');
update public.workflow_rules set description = coalesce(description, '') where module = 'safety_event';
select tests.assert_count($$select 1 where exists (select 1 from public.workflow_rules where module = 'safety_event')$$, 1, '… and look after workflow rules');
select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 where public.is_leader()$$, 0, 'a Manager without full Safety access is not a leader');
select tests.assert_count($$select 1 from public.workflow_rules$$, 0, '… and cannot see workflow rules');
reset role;
select tests.assert_count($$select 1 from public.form_submissions where id = (select id from oa where k = 'dfr') and summary->>'form_kind' = 'worklog'$$, 1,
  'records note their form kind');
