-- Wellbeing information for the intranet: what anyone can read without signing in,
-- so the company intranet (SharePoint) can embed it. Only information meant for
-- everyone: support lines, this month's pack and upcoming sessions. Never dial-in
-- links, files, people or anything from the fatigue check or the survey.
-- Archived items are left out, so an Administrator controls what shows by archiving.
create or replace function public.wellbeing_public()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'support', coalesce((
      select jsonb_agg(jsonb_build_object('title', r.title, 'summary', r.summary, 'phone', r.phone, 'url', r.url, 'is_crisis', r.is_crisis)
                       order by r.is_crisis desc, r.sort_order, r.title)
        from public.wellbeing_resources r
       where r.kind = 'support' and r.archived_at is null), '[]'::jsonb),
    'pack', (
      select jsonb_build_object('month', r.month, 'title', r.title, 'summary', r.summary, 'url', r.url,
               'content', r.content - 'checked_on')
        from public.wellbeing_resources r
       where r.kind = 'pack' and r.archived_at is null and r.month is not null
       order by (r.month <= date_trunc('month', public.perth_today())::date) desc,
                case when r.month <= date_trunc('month', public.perth_today())::date then r.month end desc nulls last,
                r.month, r.created_at desc
       limit 1),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object('title', r.title, 'summary', r.summary, 'starts_at', r.starts_at, 'location', r.location,
               'url', r.url, 'mode', r.content->>'mode', 'host', r.content->>'host', 'minutes', r.content->'minutes',
               'cost', r.content->>'cost', 'region', r.content->>'region', 'family_welcome', r.content->'family_welcome')
               order by r.starts_at)
        from public.wellbeing_resources r
       where r.kind = 'session' and r.archived_at is null
         and r.starts_at >= now() and r.starts_at < now() + interval '60 days'), '[]'::jsonb))
$$;

revoke all on function public.wellbeing_public() from public;
grant execute on function public.wellbeing_public() to anon, authenticated;
