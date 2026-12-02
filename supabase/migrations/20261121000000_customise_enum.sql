-- Customisation release, part 1: new workflow modules and the "due soon" trigger.
-- Enum values must be committed before they can be used, so they live in their own migration.
alter type public.workflow_module add value if not exists 'investigation';
alter type public.workflow_module add value if not exists 'action';
alter type public.workflow_module add value if not exists 'vehicle';
alter type public.workflow_module add value if not exists 'scaffold';
alter type public.workflow_trigger add value if not exists 'due_soon';
