-- Tighten the customisation release: signed-out visitors can't call the access checks,
-- and every new function runs with a fixed search path.
revoke execute on function public.module_level(text, uuid), public.my_module_levels(), public.module_full(text),
  public.module_manage(text), public.pipeline_status_is_terminal(public.workflow_module, text) from public, anon;
grant execute on function public.module_level(text, uuid), public.my_module_levels(), public.module_full(text),
  public.module_manage(text), public.pipeline_status_is_terminal(public.workflow_module, text) to authenticated;

alter function public.role_default_level(public.app_role, text) set search_path = public;
alter function public.workflow_rule_matches(public.workflow_rules, public.workflow_trigger, jsonb, jsonb) set search_path = public;
alter function public.test_workflow_rules(public.workflow_module, public.workflow_trigger, jsonb, jsonb) set search_path = public;
alter function public.custom_field_before_update() set search_path = public;
alter function public.pipeline_before_update() set search_path = public;
alter function public.workflow_condition_holds(jsonb, jsonb) set search_path = public;
alter function public.workflow_message(text, jsonb) set search_path = public;
alter function public.new_status_changed(jsonb, jsonb) set search_path = public;
