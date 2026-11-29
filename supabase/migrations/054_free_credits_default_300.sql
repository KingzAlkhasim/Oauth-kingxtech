-- Run once in Supabase Dashboard -> SQL Editor.
-- Every new account started with 200 free credits while the meter and the monthly
-- allowance are 300, so a brand-new account showed 33% used before any AI request.
-- Migration 021 raised the allowance to 300 and topped up existing rows, but the
-- column default stayed 200, so the signup trigger kept creating 200-credit rows.

alter table public.billing_profile alter column free_credits_remaining set default 300;

-- Give this month's affected free accounts the missing 100 (never above 300).
-- Rows from earlier months are untouched: they already reset to 300 on first use.
update public.billing_profile
set free_credits_remaining = least(300, free_credits_remaining + 100)
where plan = 'free'
  and free_credits_month = date_trunc('month', now())::date
  and free_credits_remaining <= 200;
