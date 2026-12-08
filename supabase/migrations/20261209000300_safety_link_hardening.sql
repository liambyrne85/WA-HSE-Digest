-- Linked safety tool: tidy-ups from the security advisor.
alter function public.safety_ref_prefix(text) set search_path = public;
-- Trigger functions only: nobody needs to call these directly.
revoke all on function public.submission_link_record() from public, anon, authenticated;
revoke all on function public.submission_link_guard() from public, anon;
