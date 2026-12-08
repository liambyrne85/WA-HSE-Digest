-- Match the BCS SharePoint Health and Wellbeing page: one MATES Helpline (1300 642 111, 24/7)
-- for construction and mining workers and their families, with links to both MATES sites.
-- Safe to run more than once.
update public.wellbeing_resources
   set title = 'MATES Helpline',
       summary = 'Free, confidential and open 24 hours a day, 7 days a week. For construction and mining workers and their families. Calls are answered by counsellors who know the industry.',
       url = 'https://mates.org.au'
 where kind = 'support' and archived_at is null and title ~ '^MATES (in (Construction|Mining)|Helpline)$' and phone = '1300 642 111';

insert into public.wellbeing_resources (kind, title, summary, url, sort_order)
select 'support', v.title, v.summary, v.url, v.sort_order
  from (values
    ('MATES in Construction', 'MATES for construction workers and their families.', 'https://construction.mates.org.au/', 4),
    ('MATES in Mining', 'MATES for mining workers and their families.', 'https://mining.mates.org.au/', 5)
  ) v(title, summary, url, sort_order)
 where not exists (select 1 from public.wellbeing_resources r where r.kind = 'support' and r.archived_at is null and r.title = v.title and r.phone is null);

-- Monthly packs: the support line is the MATES Helpline, for construction and mining.
update public.wellbeing_resources
   set content = replace(replace(content::text,
         '"name": "MATES in Mining"', '"name": "MATES Helpline"'),
         '"Support for mining workers and their families, 24/7."', '"For construction and mining workers and their families, 24/7."')::jsonb
 where kind = 'pack' and archived_at is null and content::text like '%"MATES in Mining"%';
