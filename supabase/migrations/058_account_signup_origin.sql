-- 058: also show where each account first signed up (set by the sign-up screens from now on).
-- The KingxTech sign-up page and the AltroBots apps save signup_origin in the user's metadata.
-- Older accounts have no value, so the admin shows nothing for them (it never guesses).
-- Safe to run more than once.
drop function if exists public.admin_list_accounts();
create function public.admin_list_accounts()
returns table(
  user_id uuid, email text, full_name text, created_at timestamptz, last_sign_in_at timestamptz,
  plan text, project_count bigint, ai_requests_30d bigint, suspended boolean,
  suspended_reason text, suspended_at timestamptz, product_use text, altrobots_plan text,
  signup_origin text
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
         end,
         case when u.raw_user_meta_data->>'signup_origin' in ('kingxtech', 'altrobots')
              then u.raw_user_meta_data->>'signup_origin' end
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
