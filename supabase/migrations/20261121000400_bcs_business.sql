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

-- BCS critical risks (BCS-CR-01 to 08), word for word from the brand kit, for forms and custom fields to pick from.
insert into public.lookup_lists (key, name, description, visible_to_contractors, is_system) values
  ('critical_risks', 'Critical Risks', 'BCS critical risks BCS-CR-01 to 08', true, true)
on conflict (key) do nothing;
insert into public.lookup_values (list_key, label, code, sort_order) values
  ('critical_risks', 'Falls from Height', 'BCS-CR-01', 1),
  ('critical_risks', 'Temporary Structural Collapse', 'BCS-CR-02', 2),
  ('critical_risks', 'Dropped or Uncontrolled Objects', 'BCS-CR-03', 3),
  ('critical_risks', 'Electricity', 'BCS-CR-04', 4),
  ('critical_risks', 'Vehicles and Mobile Plant', 'BCS-CR-05', 5),
  ('critical_risks', 'Confined Spaces', 'BCS-CR-06', 6),
  ('critical_risks', 'Heat Illness', 'BCS-CR-07', 7),
  ('critical_risks', 'Isolation and Unexpected Plant Start-up', 'BCS-CR-08', 8)
on conflict (list_key, label) do nothing;
