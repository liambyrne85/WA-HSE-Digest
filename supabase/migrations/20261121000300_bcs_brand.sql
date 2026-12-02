-- BCS brand kit (2 December 2026): colours are fixed in the app; keep the stored settings in step.
-- Only the name is replaced when it is still the old placeholder, so a name an Admin chose is kept.
alter table public.app_settings
  alter column company_name set default 'BCS',
  alter column primary_color set default '#1b1f24',
  alter column accent_color  set default '#ff5f1f',
  alter column dark_color    set default '#1b1f24';

update public.app_settings
   set company_name  = case when company_name in ('Access & Site Services', 'Field Safety', '') then 'BCS' else company_name end,
       primary_color = '#1b1f24',
       accent_color  = '#ff5f1f',
       dark_color    = '#1b1f24'
 where id = 1;
