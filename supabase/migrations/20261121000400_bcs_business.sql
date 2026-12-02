-- BCS supplies scaffolders, riggers, doggers, licensed crane operators, labourers and site leadership.
-- Add the positions and the crane licence so crews can be set up without extra admin work.
insert into public.job_roles (name, classification, applies_to) values
  ('Rigger', 'Trade', array['internal','contractor']::public.org_type[]),
  ('Dogger', 'Trade', array['internal','contractor']::public.org_type[]),
  ('Crane Operator', 'Trade', array['internal','contractor']::public.org_type[])
on conflict (name) do nothing;

insert into public.lookup_values (list_key, label, code, sort_order, metadata) values
  ('ticket_types', 'HRW – Crane', 'CR', 11, '{"classes":["C2","C6","C1","C0","CN","CV","CB","CT","CS","CD","CP"]}')
on conflict (list_key, label) do nothing;
