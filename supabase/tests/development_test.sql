-- People › Development tests: catalogue, self-enrolment, assignments, pathway
-- fan-out, evidence and verification, due dates, withdrawals, reminders, events.
-- Runs after ops_test.sql and reuses its org chart:
--   11 Admin · 71 Mia Manager → 72 Uma, 73 Ugo, 75 Max Manager → 76 Una
--   13 internal PM (not in Mia's line)
\set ON_ERROR_STOP 1
reset role;
select set_config('request.jwt.claims', '{}', false);

create table tests.dev_ids (k text primary key, id uuid);
grant select, insert, update on tests.dev_ids to authenticated;
create or replace function tests.dev_course(p_title text) returns uuid language sql stable as $$
  select id from public.dev_courses where title = p_title
$$;
create or replace function tests.dev_tier(p_code text) returns uuid language sql stable as $$
  select id from public.dev_tiers where code = p_code
$$;
grant execute on function tests.dev_course(text), tests.dev_tier(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
select tests.assert_count('select 1 from public.dev_tiers', 3, 'three pathways are seeded');
select tests.assert_count('select 1 from public.dev_courses where is_active and provider = ''Alison''', 48, 'every course is seeded as an Alison link');
select tests.assert_count('select 1 from public.dev_pathway_courses', 48, 'every course is mapped to its pathway');
select tests.assert_count($$select 1 from public.dev_pathway_courses pc join public.dev_tiers t on t.id = pc.tier_id
  where t.code = 'LEADING_HAND' and pc.requirement = 'core'$$, 7, 'Leading Hand has 7 core courses');
select tests.assert_count($$select 1 from public.dev_pathway_courses pc join public.dev_tiers t on t.id = pc.tier_id
  where t.code = 'SUPERVISOR' and pc.requirement = 'core'$$, 11, 'Supervisor has 11 core courses');
select tests.assert_count($$select 1 from public.dev_pathway_courses pc join public.dev_tiers t on t.id = pc.tier_id
  where t.code = 'SUPERINTENDENT' and pc.requirement = 'core'$$, 9, 'Superintendent has 9 core courses');
select tests.assert_count($$select 1 from public.dev_courses where is_diploma$$, 9, 'diplomas are flagged');
select tests.assert_count($$select 1 from public.dev_courses where external_url !~ '^https://alison\.com/course/'$$, 0, 'links only go to Alison course pages');
select tests.assert_count($$select 1 from public.access_profiles where base_role = 'worker' and (levels->>'development')::int = 2$$, 1, 'Users can enrol themselves by default');

set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_count('select 1 from public.dev_courses', 48, 'everyone can browse the catalogue');
select tests.assert_fails($$insert into public.dev_courses (title, external_url) values ('Rogue', 'https://alison.com/course/rogue')$$, 'a User can''t add courses');
update public.dev_courses set is_active = false where title = 'Communication Essentials';
select tests.assert_count($$select 1 from public.dev_courses where title = 'Communication Essentials' and is_active$$, 1, 'a User''s change to a course does nothing');

select tests.login('11111111-1111-1111-1111-111111111111');
insert into public.dev_courses (title, external_url, focus_area_id, level)
values ('Test Course', 'https://alison.com/course/test-course', (select id from public.dev_focus_areas where name = 'Safety'), 'introductory');
insert into public.dev_pathway_courses (tier_id, course_id, requirement, sort_order)
values (tests.dev_tier('LEADING_HAND'), tests.dev_course('Test Course'), 'elective', 999);
update public.dev_courses set is_active = false where title = 'Test Course';
select tests.assert_count($$select 1 from public.dev_courses where title = 'Test Course' and not is_active$$, 1, 'Admin/HR add and deactivate courses');
select tests.assert_fails($$insert into public.dev_courses (title, external_url) values ('Bad link', 'http://alison.com/course/x')$$, 'course links must be https');
select tests.assert_fails($$delete from public.dev_courses where title = 'Test Course'$$, 'courses are never deleted');

-- ---------------------------------------------------------------------------
-- Self-enrolment and completion
-- ---------------------------------------------------------------------------
select tests.login('72727272-7272-7272-7272-727272727272');
insert into tests.dev_ids select 'uma_soft', public.dev_enrol_self(tests.dev_course('Introduction to Soft Skills'));
select tests.assert_count($$select 1 from tests.dev_ids where k = 'uma_soft' and id = public.dev_enrol_self(tests.dev_course('Introduction to Soft Skills'))$$, 1,
  'enrolling twice returns the same enrolment');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = auth.uid()$$, 1, 'a User sees their own enrolment');
select tests.assert_fails($$select public.dev_enrol_self(tests.dev_course('Test Course'))$$, 'inactive courses can''t be taken');
select tests.assert_fails($$insert into public.dev_enrolments (profile_id, course_id, source) values (auth.uid(), tests.dev_course('Writing Better E-Mails'), 'self')$$,
  'enrolments are only written through the app''s actions');
select tests.assert_fails($$update public.dev_enrolments set status = 'completed', completed_at = now()$$, '… so nobody marks themselves complete');

select public.dev_start((select id from tests.dev_ids where k = 'uma_soft'));
select tests.assert_fails($$select public.dev_submit((select id from tests.dev_ids where k = 'uma_soft'), null, null)$$, 'submitting needs evidence');
select tests.assert_fails($$select public.dev_submit((select id from tests.dev_ids where k = 'uma_soft'), 'http://alison.com/cert', null)$$, 'certificate links must be https');
select public.dev_submit((select id from tests.dev_ids where k = 'uma_soft'), 'https://alison.com/certification/check/abc', null, 'Finished on R&R');
select tests.assert_count($$select 1 from public.dev_enrolments where id = (select id from tests.dev_ids where k = 'uma_soft') and status = 'submitted'$$, 1, 'submitting sets the status to submitted');
select tests.assert_fails($$select public.dev_verify((select id from tests.dev_ids where k = 'uma_soft'), true)$$, 'an employee can''t verify their own completion');

select tests.login('75757575-7575-7575-7575-757575757575');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '72727272-7272-7272-7272-727272727272'$$, 0, 'a manager can''t see enrolments outside their line');
select tests.assert_fails($$select public.dev_verify((select id from tests.dev_ids where k = 'uma_soft'), true)$$, 'a manager can''t verify a non-report''s completion');
select tests.login('13131313-1313-1313-1313-131313131313');
select tests.assert_fails($$select public.dev_assign_courses(array['72727272-7272-7272-7272-727272727272']::uuid[], array[tests.dev_course('Writing Better E-Mails')], null)$$,
  'a manager can''t assign to a non-report');
select tests.assert_fails($$select public.dev_assign_pathway(array['72727272-7272-7272-7272-727272727272']::uuid[], tests.dev_tier('LEADING_HAND'), null)$$,
  '… or assign them a pathway');

select tests.login('71717171-7171-7171-7171-717171717171');
select tests.assert_count($$select 1 from public.notifications where user_id = auth.uid() and title = 'Uma User finished a course'$$, 1, 'the manager is told when a report submits');
select tests.assert_fails($$select public.dev_verify((select id from tests.dev_ids where k = 'uma_soft'), false, ' ')$$, 'rejecting needs a comment');
select public.dev_verify((select id from tests.dev_ids where k = 'uma_soft'), false, 'The link shows a different course. Add the right certificate.');
select tests.assert_count($$select 1 from public.dev_enrolments where id = (select id from tests.dev_ids where k = 'uma_soft') and status = 'in_progress'$$, 1, 'rejecting sends it back to in progress');
reset role;
select set_config('request.jwt.claims', '{}', false);
set role authenticated;
select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_count($$select 1 from public.notifications where user_id = auth.uid() and title like 'Completion not accepted:%'$$, 1, 'the employee is told it was not accepted');
select public.dev_submit((select id from tests.dev_ids where k = 'uma_soft'), null, 'storage:form-uploads/org/' || (select id from tests.dev_ids where k = 'uma_soft') || '/cert.pdf');
select tests.login('71717171-7171-7171-7171-717171717171');
select public.dev_verify((select id from tests.dev_ids where k = 'uma_soft'), true);
select tests.assert_count($$select 1 from public.dev_enrolments where id = (select id from tests.dev_ids where k = 'uma_soft')
  and status = 'completed' and verified_by = auth.uid() and completed_at is not null$$, 1, 'the manager verifies a report''s completion');
select tests.assert_count($$select event from public.dev_enrolment_events where enrolment_id = (select id from tests.dev_ids where k = 'uma_soft')
  and event in ('created', 'status_changed', 'cert_submitted', 'rejected', 'verified')$$, 6, 'every change writes an event');
select tests.assert_count($$select 1 from public.dev_enrolment_events where enrolment_id = (select id from tests.dev_ids where k = 'uma_soft')
  and event = 'rejected' and comment like 'The link shows%'$$, 1, '… with the comment');

-- ---------------------------------------------------------------------------
-- Assignments and pathways
-- ---------------------------------------------------------------------------
select tests.assert_fails($$select public.dev_assign_courses(array['72727272-7272-7272-7272-727272727272']::uuid[], array[tests.dev_course('Writing Better E-Mails')], current_date - 30)$$,
  'due dates can''t be in the past');
select tests.assert_count($$select 1 from public.dev_assign_courses(array['72727272-7272-7272-7272-727272727272', '76767676-7676-7676-7676-767676767676']::uuid[],
  array[tests.dev_course('Writing Better E-Mails')], current_date + 30, 'Before the next shutdown') r where (r->>'created')::int = 2$$, 1,
  'a manager assigns a course to reports, including further down the line');
select tests.assert_count($$select 1 from public.dev_assign_pathway(array['72727272-7272-7272-7272-727272727272']::uuid[], tests.dev_tier('LEADING_HAND'), current_date + 90) r
  where (r->>'created')::int = 6 and (r->>'skipped')::int = 1$$, 1, 'a pathway adds every core course the person doesn''t already hold');
select tests.assert_count($$select 1 from public.dev_assign_pathway(array['72727272-7272-7272-7272-727272727272']::uuid[], tests.dev_tier('LEADING_HAND'), current_date + 90) r
  where (r->>'created')::int = 0$$, 1, 'assigning the pathway again adds nothing');
select tests.assert_count($$select 1 from (select course_id from public.dev_enrolments where profile_id = '72727272-7272-7272-7272-727272727272' and status <> 'withdrawn'
  group by course_id having count(*) > 1) d$$, 0, 'a pathway assignment does not create duplicate enrolments');
select tests.assert_count($$select 1 from public.dev_enrolments e join public.dev_pathway_courses pc on pc.course_id = e.course_id and pc.tier_id = tests.dev_tier('LEADING_HAND')
  where e.profile_id = '72727272-7272-7272-7272-727272727272' and pc.requirement = 'core' and e.status <> 'withdrawn'$$, 7, 'Uma now holds all 7 Leading Hand core courses');
select tests.assert_count($$select 1 from public.profiles where id = '72727272-7272-7272-7272-727272727272' and leadership_tier_id = tests.dev_tier('LEADING_HAND')$$, 1,
  'assigning a pathway sets the person''s target pathway');
select tests.assert_count($$select 1 from public.dev_pathway_assignments where profile_id = '72727272-7272-7272-7272-727272727272'$$, 2, 'each pathway assignment is recorded');

select tests.login('72727272-7272-7272-7272-727272727272');
select tests.assert_count($$select 1 from public.notifications where user_id = auth.uid() and title in ('Course assigned: Writing Better E-Mails', 'Pathway assigned: Leading Hand')$$, 2,
  'the employee is told about assignments');
select tests.assert_fails($$select public.dev_assign_courses(array['73737373-7373-7373-7373-737373737373']::uuid[], array[tests.dev_course('Writing Better E-Mails')], null)$$,
  'a User can''t assign courses');
select tests.assert_fails($$select public.dev_set_due_date((select id from public.dev_enrolments where profile_id = auth.uid() and course_id = tests.dev_course('Writing Better E-Mails')), current_date + 60)$$,
  'an employee can''t move the due date on an assigned course');
select tests.assert_fails($$select public.dev_withdraw((select id from public.dev_enrolments where profile_id = auth.uid() and course_id = tests.dev_course('Writing Better E-Mails')))$$,
  '… or withdraw from it');
select tests.assert_fails($$update public.profiles set leadership_tier_id = tests.dev_tier('SUPERINTENDENT') where id = auth.uid()$$, 'people can''t set their own pathway');
insert into tests.dev_ids select 'uma_neg', public.dev_enrol_self(tests.dev_course('Negotiation Skills for Business Success'));
select public.dev_set_due_date((select id from tests.dev_ids where k = 'uma_neg'), current_date + 14);
select public.dev_withdraw((select id from tests.dev_ids where k = 'uma_neg'), 'Too much on this swing');
select tests.assert_count($$select 1 from public.dev_enrolments where id = (select id from tests.dev_ids where k = 'uma_neg') and status = 'withdrawn' and due_date is not null$$, 1,
  'an employee changes and withdraws their own self-enrolment (the record stays)');
select tests.assert_count($$select 1 from public.dev_enrolment_events where enrolment_id = (select id from tests.dev_ids where k = 'uma_neg') and event in ('due_date_changed', 'withdrawn')$$, 2,
  '… and both changes are in the history');
select tests.assert_count($$select 1 where public.dev_enrol_self(tests.dev_course('Negotiation Skills for Business Success')) <> (select id from tests.dev_ids where k = 'uma_neg')$$, 1,
  'after withdrawing, they can enrol again');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '73737373-7373-7373-7373-737373737373'$$, 0, 'a User can''t see a colleague''s courses');

select tests.login('75757575-7575-7575-7575-757575757575');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '76767676-7676-7676-7676-767676767676'$$, 1, 'a manager sees their reports'' courses');
select public.dev_set_due_date((select id from public.dev_enrolments where profile_id = '76767676-7676-7676-7676-767676767676'), current_date + 45, 'Moved for the shutdown');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '76767676-7676-7676-7676-767676767676' and due_date = current_date + 45$$, 1,
  'a manager moves a report''s due date');
select tests.assert_fails($$select public.dev_set_tier('72727272-7272-7272-7272-727272727272', tests.dev_tier('SUPERVISOR'))$$, 'a manager can''t set a non-report''s pathway');
select public.dev_set_tier('76767676-7676-7676-7676-767676767676', tests.dev_tier('SUPERVISOR'));
select tests.assert_count($$select 1 from public.profiles where id = '76767676-7676-7676-7676-767676767676' and leadership_tier_id = tests.dev_tier('SUPERVISOR')$$, 1,
  'a manager sets a report''s pathway');

-- Admin/HR: anyone, and submit on someone's behalf.
select tests.login('11111111-1111-1111-1111-111111111111');
select tests.assert_count($$select 1 from public.dev_assign_courses(array['13131313-1313-1313-1313-131313131313']::uuid[], array[tests.dev_course('Achieving Negotiation Mastery')], null) r
  where (r->>'created')::int = 1$$, 1, 'Admin/HR assign to anyone');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '13131313-1313-1313-1313-131313131313' and source = 'admin'$$, 1, '… recorded as an admin assignment');
select public.dev_submit((select id from public.dev_enrolments where profile_id = '13131313-1313-1313-1313-131313131313'), 'https://alison.com/certification/check/pm', null, 'Entered for them');
select tests.assert_count($$select 1 from public.dev_enrolments where profile_id = '13131313-1313-1313-1313-131313131313' and status = 'submitted'$$, 1, 'Admin/HR submit on someone''s behalf');
select tests.assert_count('select 1 from public.dev_enrolments', 12, 'Admin/HR see every enrolment');

-- ---------------------------------------------------------------------------
-- Reminders (daily job)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', false);
update public.dev_enrolments set due_date = public.perth_today() + 7
 where profile_id = '72727272-7272-7272-7272-727272727272' and course_id = tests.dev_course('Writing Better E-Mails');
update public.dev_enrolments set due_date = public.perth_today() - 1
 where profile_id = '72727272-7272-7272-7272-727272727272' and course_id = tests.dev_course('Communication Essentials');
select tests.assert_count('select 1 where public.dev_due_reminders() = 2', 1, 'the daily job sends a 7-day reminder and an overdue notice');
select tests.assert_count('select 1 where public.dev_due_reminders() = 0', 1, '… once each');
select tests.assert_count($$select 1 from public.notifications where user_id = '72727272-7272-7272-7272-727272727272'
  and title in ('Course due in 7 days: Writing Better E-Mails', 'Course overdue: Communication Essentials')$$, 2, 'the employee gets both');
select tests.assert_count($$select 1 from public.notification_outbox where recipient = 'uma@internal.test' and subject like 'Course overdue:%' and channel = 'email'$$, 1,
  '… by email too');
