-- HSE Manager keeps what HSET had.
--
-- The three-role model moved HSET people to the Manager role and gave them
-- full Safety access through the "HSE Manager" access profile. The old HSET
-- role saw everything and looked after templates, lookup lists and workflow.
-- Those powers now follow full Safety access instead of the role name:
-- an active internal person at level 4 in Incidents counts as a leader.
-- Subcontractor people never do, whatever their access.

create or replace function public.is_leader()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.profiles p
      join public.organizations o on o.id = p.organization_id
     where p.id = auth.uid() and p.is_active
       and (p.role in ('admin', 'hset')
            or (o.type = 'internal' and public.module_level('safety_event', p.id) >= 4))
  )
$$;

-- -----------------------------------------------------------------------------
-- Records carry their form kind (incident, hazard, ccv, inspection, prestart,
-- worklog) so the Safety register and Home can filter without reading the
-- template. Existing records are filled in once below.
-- -----------------------------------------------------------------------------
create or replace function pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text)
returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  if position(p_old in d) = 0 then
    raise exception 'patch_fn: % does not contain: %', p_fn, p_old;
  end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.patch_fn('public.submission_before_write()'::regprocedure,
  $p$jsonb_build_object('critical_failures', crit, 'failed_items', failed)$p$,
  $p$jsonb_build_object('critical_failures', crit, 'failed_items', failed)
                 || case when v.schema->'settings'->>'kind' is not null
                         then jsonb_build_object('form_kind', v.schema->'settings'->>'kind') else '{}'::jsonb end$p$);

alter table public.form_submissions disable trigger user;
update public.form_submissions s
   set summary = s.summary || jsonb_build_object('form_kind', v.schema->'settings'->>'kind')
  from public.form_template_versions v
 where v.id = s.template_version_id and v.schema->'settings'->>'kind' is not null
   and not s.summary ? 'form_kind';
alter table public.form_submissions enable trigger user;

-- Plant items open their own page now.
select pg_temp.patch_fn('public.workflow_record(public.workflow_module, jsonb)'::regprocedure,
  $p$jsonb_build_object('link', '/vehicles', 'reference', p_row->'fleet_number',$p$,
  $p$jsonb_build_object('link', '/plant/' || rid, 'reference', p_row->'fleet_number',$p$);
