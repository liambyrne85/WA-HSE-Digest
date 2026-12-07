-- Customisation tests: module switches, access levels, custom fields, locked
-- statuses, and workflow rules on every module (incl. scheduled checks).
-- Runs last (reuses the other suites' people, projects and records):
--   11 admin · 12 HSET · 13 internal PM (P1) · 22 internal worker (P1 primary)
\set ON_ERROR_STOP 1
select set_config('request.jwt.claims', '{}', false);

-- ---------------------------------------------------------------------------
-- Defaults reproduce the old role rules
-- ---------------------------------------------------------------------------
select tests.assert_count($$select 1 where public.module_level('scaffold', '11111111-1111-1111-1111-111111111111') = 4
  and public.module_level('scaffold', '12121212-1212-1212-1212-121212121212') = 4
  and public.module_level('scaffold', '13131313-1313-1313-1313-131313131313') = 3
  and public.module_level('scaffold', '22222222-2222-2222-2222-222222222222') = 2
  and public.module_level('audit', '22222222-2222-2222-2222-222222222222') = 2
  and public.module_level('investigation', '22222222-2222-2222-2222-222222222222') = 0
  and public.module_level('approvals', '22222222-2222-2222-2222-222222222222') = 0
  and public.module_level('vehicle', '22222222-2222-2222-2222-222222222222') = 1
  and public.module_level('vehicle', '13131313-1313-1313-1313-131313131313') = 4
  and public.module_level('wellbeing', '22222222-2222-2222-2222-222222222222') = 2$$, 1,
  'default levels: Admin full, Manager manage (plant/projects full), User contribute, no investigations or approvals');
select tests.assert_count($$select 1 from public.access_profiles where base_role is not null$$, 4, 'one editable default profile per non-admin role');

set role authenticated;
select tests.login('22222222-2222-2222-2222-222222222222');
create temp table seen as select count(*) as n from public.scaffolds;
select tests.assert_count($$select 1 from seen where n > 0$$, 1, 'worker sees the scaffolds on their project');
select tests.assert_fails($$insert into public.scaffolds (project_id, location, scaffold_type, duty_class) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'mobile', 'light')$$,
  'worker (contribute) cannot add a scaffold');
select tests.assert_fails($$update public.profiles set access_overrides = '{"scaffold": 4}' where id = auth.uid()$$, 'people cannot change their own access');
update public.access_profiles set levels = '{"scaffold": 4}' where base_role = 'worker';
select tests.assert_count($$select 1 from public.access_profiles where base_role = 'worker' and (levels->>'scaffold')::int = 2$$, 1, 'only admins edit access profiles');
reset role;

-- ---------------------------------------------------------------------------
-- Tweaks for one person: take away and grant
-- ---------------------------------------------------------------------------
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
update public.profiles set access_overrides = '{"scaffold": 0}' where id = '22222222-2222-2222-2222-222222222222';
select tests.assert_fails($$update public.profiles set access_overrides = '{"scaffold": 5}' where id = '22222222-2222-2222-2222-222222222222'$$, 'levels above 4 are rejected');
select tests.assert_fails($$update public.profiles set access_overrides = '{"payroll": 2}' where id = '22222222-2222-2222-2222-222222222222'$$, 'unknown modules are rejected');
select tests.login('22222222-2222-2222-2222-222222222222');
select tests.assert_count('select 1 from public.scaffolds', 0, 'no access: worker sees no scaffolds');
select tests.login('11111111-1111-1111-1111-111111111111');
update public.profiles set access_overrides = '{"scaffold": 3}' where id = '22222222-2222-2222-2222-222222222222';
select tests.login('22222222-2222-2222-2222-222222222222');
insert into public.scaffolds (project_id, location, scaffold_type, duty_class) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Granted by tweak', 'mobile', 'light');
select tests.assert_count($$select 1 from public.scaffolds where location = 'Granted by tweak'$$, 1, 'manage level granted: worker adds a scaffold on their project');
select tests.assert_fails($$insert into public.scaffolds (project_id, location, scaffold_type, duty_class) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Other project', 'mobile', 'light')$$,
  '…but only on their own project');

-- A custom profile
select tests.login('11111111-1111-1111-1111-111111111111');
update public.profiles set access_overrides = '{}' where id = '22222222-2222-2222-2222-222222222222';
insert into public.access_profiles (name, levels) values ('Leading hand', '{"scaffold": 3, "audit": 2, "investigation": 1}');
select tests.assert_fails($$insert into public.access_profiles (name, levels, base_role) values ('Sneaky', '{}', 'worker')$$, 'a second role default cannot be made');
update public.profiles set access_profile_id = (select id from public.access_profiles where name = 'Leading hand') where id = '22222222-2222-2222-2222-222222222222';
reset role;
select tests.assert_count($$select 1 where public.module_level('audit', '22222222-2222-2222-2222-222222222222') = 2
  and public.module_level('scaffold', '22222222-2222-2222-2222-222222222222') = 3
  and public.module_level('timesheet', '22222222-2222-2222-2222-222222222222') = 2$$, 1, 'profile levels apply; modules it leaves out fall back to the role default');

-- Changing a role's default changes everyone on it
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
update public.access_profiles set levels = levels || '{"vehicle": 1}' where base_role = 'hset';
select tests.login('12121212-1212-1212-1212-121212121212');
select tests.assert_fails($$insert into public.vehicles (fleet_number) values ('HSET-ADD')$$, 'HSET reduced to view cannot add vehicles');
select tests.login('11111111-1111-1111-1111-111111111111');
update public.access_profiles set levels = levels || '{"vehicle": 4}' where base_role = 'hset';
select tests.login('12121212-1212-1212-1212-121212121212');
insert into public.vehicles (fleet_number) values ('HSET-ADD');
select tests.assert_count($$select 1 from public.vehicles where fleet_number = 'HSET-ADD'$$, 1, 'restored: HSET adds a vehicle');

-- Switching a module off
select tests.login('11111111-1111-1111-1111-111111111111');
update public.app_modules set enabled = false where key = 'scaffold';
select tests.assert_count($$select 1 from public.scaffolds$$ || ' limit 1', 1, 'admin still sees a switched-off module''s records');
select tests.login('13131313-1313-1313-1313-131313131313');
select tests.assert_count('select 1 from public.scaffolds', 0, 'module switched off: PM sees nothing');
update public.app_modules set enabled = true where key = 'scaffold';
reset role;
select tests.assert_count($$select 1 from public.app_modules where key = 'scaffold' and not enabled$$, 1, 'only admins switch modules');
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
update public.app_modules set enabled = true, label = 'Scaff Register' where key = 'scaffold';
select tests.assert_fails($$update public.app_modules set label = '' where key = 'scaffold'$$, 'a module needs a name');
reset role;
select tests.assert_count($$select 1 from public.audit_log where table_name = 'app_modules' and changed_by is not null$$, 2, 'module changes are in the history');

-- ---------------------------------------------------------------------------
-- Custom fields
-- ---------------------------------------------------------------------------
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
insert into public.custom_fields (entity, key, label, field_type, self_editable) values
  ('person', 'shirt_size', 'Shirt size', 'select', true),
  ('person', 'payroll_id', 'Payroll ID', 'text', false),
  ('vehicle', 'fuel_card', 'Fuel card', 'text', false);
select tests.assert_fails($$insert into public.custom_fields (entity, key, label, field_type) values ('person', 'Bad Key', 'x', 'text')$$, 'field keys are lower-case codes');
update public.custom_fields set key = 'renamed', label = 'Payroll number' where key = 'payroll_id';
select tests.assert_count($$select 1 from public.custom_fields where key = 'payroll_id' and label = 'Payroll number'$$, 1, 'labels change, keys never do');
select tests.login('22222222-2222-2222-2222-222222222222');
update public.profiles set custom = custom || '{"shirt_size": "XL"}' where id = auth.uid();
select tests.assert_fails($$update public.profiles set custom = custom || '{"payroll_id": "999"}' where id = auth.uid()$$, 'people cannot fill in admin-only fields');
select tests.assert_fails($$update public.profiles set custom = '[]' where id = auth.uid()$$, 'custom values must be an object');
select tests.login('12121212-1212-1212-1212-121212121212');
select tests.assert_fails($$insert into public.custom_fields (entity, key, label, field_type) values ('payroll', 'x', 'x', 'text')$$, 'only known record types');
reset role;
select tests.assert_count($$select 1 from public.profiles where id = '22222222-2222-2222-2222-222222222222' and custom->>'shirt_size' = 'XL'$$, 1, 'self-editable field saved');

-- ---------------------------------------------------------------------------
-- Built-in statuses: rename and recolour only
-- ---------------------------------------------------------------------------
set role authenticated;
select tests.login('11111111-1111-1111-1111-111111111111');
update public.workflow_pipelines set statuses = jsonb_set(statuses, '{0,label}', '"To do"') where module = 'action';
select tests.assert_fails($$update public.workflow_pipelines set statuses = statuses - 2 where module = 'action'$$, 'built-in statuses cannot be removed');
reset role;
select tests.assert_count($$select 1 from public.workflow_pipelines where module = 'action' and statuses->0->>'label' = 'To do' and locked$$, 1, 'built-in status renamed');

-- ---------------------------------------------------------------------------
-- Workflow rules on the non-form modules
-- ---------------------------------------------------------------------------
insert into public.workflow_rules (name, module, trigger_event, trigger_config, actions) values
  ('New action', 'action', 'record_created', '{}', '[{"type":"in_app","recipients":["assignee","creator"],"message":"{title} is due {due_date}"}]'),
  ('High priority action', 'action', 'field_condition', '{"field":"priority","operator":"eq","value":"high"}', '[{"type":"in_app","recipients":["role:hset"]}]'),
  ('Scaffold dismantled', 'scaffold', 'status_changed', '{"to_status":"dismantled"}', '[{"type":"email","recipients":["email:yard@example.com"],"message":"{reference} at {title} dismantled"}]'),
  ('Action due soon', 'action', 'due_soon', '{"days":3}', '[{"type":"in_app","recipients":["assignee"],"message":"Due {due_date}"}]'),
  ('Investigation overdue', 'investigation', 'record_overdue', '{}', '[{"type":"in_app","recipients":["role:hset"]}]');

set role authenticated;
select tests.login('13131313-1313-1313-1313-131313131313');
insert into public.actions (submission_id, title, priority, assignee_id, due_date)
select (select id from public.form_submissions where module = 'safety_event' and record_date = '2026-11-10' limit 1),
       'Rule test action', 'low', '22222222-2222-2222-2222-222222222222', public.perth_today() + 2;
reset role;
select tests.assert_count($$select 1 from public.notifications where title = 'New action' and body like 'ACT-%: Rule test action is due __/__/____'$$, 2,
  'record_created rule: assignee and creator told, message placeholders filled');
update public.actions set priority = 'high' where title = 'Rule test action';
update public.actions set description = 'still high' where title = 'Rule test action';
select tests.assert_count($$select 1 from public.notifications where title = 'High priority action'$$, 1, 'field condition fires once when it becomes true');

update public.scaffolds set status = 'dismantled' where location = 'Granted by tweak';
select tests.assert_count($$select 1 from public.notification_outbox where recipient = 'yard@example.com' and body like 'SCF-%at Granted by tweak dismantled'$$, 1,
  'scaffold status rule emails a fixed address');

-- Scheduled checks (service context)
select set_config('request.jwt.claims', '{}', false);
update public.investigations set due_date = public.perth_today() - 3, status = 'in_progress', archived_at = null
 where id = (select id from public.investigations order by created_at limit 1);
insert into public.worker_tickets (profile_id, organization_id, ticket_type, expires_on)
values ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-00000000000a', 'Expiring soon test', public.perth_today() + 10);
select public.run_scheduled_workflows();
select tests.assert_count($$select 1 from public.notifications where title = 'Action due soon' and user_id = '22222222-2222-2222-2222-222222222222'$$, 1, 'due soon: assignee told');
select tests.assert_count($$select 1 from public.notifications where title = 'Investigation overdue' and user_id = '12121212-1212-1212-1212-121212121212'$$, 1, 'overdue investigation: HSET told');
select tests.assert_count($$select 1 from public.notifications n join public.workflow_rules r on r.id = n.rule_id
  where r.trigger_event = 'ticket_expiring' and n.user_id = '22222222-2222-2222-2222-222222222222' and n.body like '%Expiring soon test%'$$, 1,
  'built-in ticket expiry rule now runs: ticket holder told');
create temp table before_rerun as select count(*) as n from public.notifications;
select tests.assert_count($$select 1 where public.run_scheduled_workflows() = 0$$, 1, 'running again fires nothing');
select tests.assert_count($$select 1 from before_rerun where n = (select count(*) from public.notifications)$$, 1, 'running again does not repeat alerts');
update public.actions set due_date = public.perth_today() + 1 where title = 'Rule test action';
select public.run_scheduled_workflows();
select tests.assert_count($$select 1 from public.notifications where title = 'Action due soon' and user_id = '22222222-2222-2222-2222-222222222222'$$, 2, 'a new due date alerts again');

-- Role recipients only get modules they can see
update public.access_profiles set levels = levels || '{"action": 0}' where base_role = 'hset';
update public.actions set priority = 'low' where title = 'Rule test action';
update public.actions set priority = 'high' where title = 'Rule test action';
select tests.assert_count($$select 1 from public.notifications where title = 'High priority action'$$, 1, 'no alert to HSET once they have no access to actions');
update public.access_profiles set levels = levels || '{"action": 4}' where base_role = 'hset';

set role authenticated;
select tests.login('22222222-2222-2222-2222-222222222222');
select tests.assert_fails('select public.run_scheduled_workflows()', 'workers cannot run the scheduled checks');
select tests.assert_count('select 1 from public.workflow_rule_runs', 0, 'workers cannot see the run log');
select tests.login('12121212-1212-1212-1212-121212121212');
select tests.assert_count($$select 1 from public.test_workflow_rules('action', 'field_condition', '{"priority":"high"}')$$, 1, 'dry run understands new modules');
reset role;
