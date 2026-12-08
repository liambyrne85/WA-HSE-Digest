-- BCS has no Employee Assistance Program. MATES in Mining (helpline 1300 642 111, 24/7)
-- is the support line staff are pointed to.
update public.wellbeing_resources
   set title = 'MATES in Mining',
       summary = 'Free, confidential support for mining workers and their families, 24 hours a day. Talk to someone who knows the industry.'
 where kind = 'support' and archived_at is null and title ~ '^MATES in (Construction|Mining)';

-- Packs: swap any EAP mention for MATES, and name MATES in Mining.
update public.wellbeing_resources
   set content = regexp_replace(regexp_replace(replace(replace(content::text,
         'like the EAP, their GP or a line below', 'like MATES, their GP or a line below'),
         'talk to your GP or the EAP.', 'talk to your GP or call MATES on 1300 642 111.'),
         '"name": "MATES in Construction( and MATES in Mining)?"', '"name": "MATES in Mining"', 'g'),
         '"Support for construction (and mining )?workers and their families, 24/7."', '"Support for mining workers and their families, 24/7."', 'g')::jsonb
 where kind = 'pack' and archived_at is null and content::text ~ 'EAP|"MATES in Construction';
