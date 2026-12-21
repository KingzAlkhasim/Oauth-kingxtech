-- 057: let admins read the website forms + waitlist, and show which product each account uses.
-- Safe to run more than once. Run in the Supabase SQL editor (project "KingxTech Ecosystem").

-- 1) Website forms and waitlist (table public.contact_submissions) ------------------------------
-- The table keeps its rules: the public website can only INSERT. Admins read and update it only
-- through these two functions, and both check is_admin() on the server.
create or replace function public.admin_list_forms(p_type text default 'all')
returns table(
  id uuid, created_at timestamptz, form_type text, name text, email text, message text,
  product text, issue text, company text, proposal text, status text
)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.created_at, c.form_type, c.name, c.email, c.message,
         c.product, c.issue, c.company, c.proposal, c.status
  from public.contact_submissions c
  where public.is_admin() and (p_type = 'all' or c.form_type = p_type)
  order by c.created_at desc
  limit 500;
$$;

create or replace function public.admin_set_form_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('new', 'read', 'replied', 'done') then
    raise exception 'bad status';
  end if;
  update public.contact_submissions set status = p_status where id = p_id;
end $$;

revoke all on function public.admin_list_forms(text) from public, anon;
revoke all on function public.admin_set_form_status(uuid, text) from public, anon;
grant execute on function public.admin_list_forms(text) to authenticated;
grant execute on function public.admin_set_form_status(uuid, text) to authenticated;

-- 2) Which product does each account use? ---------------------------------------------------------
-- AltroBots creates a row in altro_profiles the first time someone uses it. KingxTech use means at
-- least one project or one AI request. So:
--   no altro_profiles row                      -> 'kingxtech'
--   altro_profiles row, no KingxTech use       -> 'altrobots'
--   altro_profiles row and KingxTech use       -> 'both'
drop function if exists public.admin_list_accounts();
create function public.admin_list_accounts()
returns table(
  user_id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz,
  plan text, project_count bigint, ai_requests_30d bigint, suspended boolean,
  suspended_reason text, suspended_at timestamptz, product_use text, altrobots_plan text
)
language sql stable security definer set search_path to 'public' as $$
  select u.id, u.email::text, p.full_name, u.created_at, u.last_sign_in_at,
         coalesce(b.plan, 'free'),
         pc.n,
         ai.n,
         coalesce(s.suspended, false), s.reason, s.suspended_at,
         case
           when a.id is null then 'kingxtech'
           when pc.n > 0 or exists (select 1 from public.ai_usage_ledger l2 where l2.user_id = u.id) then 'both'
           else 'altrobots'
         end,
         case
           when a.id is null then null
           when a.pro_until is not null and a.pro_until > now() then 'PRO'
           when now() < a.trial_started_at + interval '14 days' then 'TRIAL'
           else 'FREE'
         end
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.billing_profile b on b.user_id = u.id
  left join public.account_status s on s.user_id = u.id
  left join public.altro_profiles a on a.id = u.id
  cross join lateral (select count(*) as n from public.projects pr where pr.user_id = u.id) pc
  cross join lateral (
    select count(*) as n from public.ai_usage_ledger l
    where l.user_id = u.id and l.created_at > now() - interval '30 days'
  ) ai
  where public.is_admin()
  order by coalesce(s.suspended, false) desc, u.created_at desc;
$$;

revoke all on function public.admin_list_accounts() from public, anon;
grant execute on function public.admin_list_accounts() to authenticated;
