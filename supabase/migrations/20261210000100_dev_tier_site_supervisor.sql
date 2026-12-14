-- People Development: match the tier name to The BCS Pathway on the intranet (Leading Hand, then Site Supervisor).
-- Label only; the tier code, its courses and anyone on it are unchanged.
update public.dev_tiers set name = 'Site Supervisor', updated_at = now()
 where code = 'SUPERVISOR' and name = 'Supervisor';
