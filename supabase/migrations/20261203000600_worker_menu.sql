-- Users (the base User role) get a short, flat menu in the app. An Admin can add
-- items back to it; this holds the extra menu paths, in order. Access is unchanged:
-- an item only shows when the person can open that module.
alter table public.app_settings
  add column if not exists worker_menu jsonb not null default '[]'::jsonb
    check (jsonb_typeof(worker_menu) = 'array');

comment on column public.app_settings.worker_menu is
  'Menu paths an Admin added to the Users'' short menu (e.g. "/timesheets"). Access is still set by access profiles.';
