-- Run once in Supabase Dashboard -> SQL Editor.
-- Opt-in "Explore" feed: a published project only appears on other people's
-- dashboards when its owner turns on is_public. Default is private.

alter table public.projects add column if not exists is_public boolean not null default false;

-- Only the owner may change visibility (collaborators with edit access cannot).
create or replace function public.projects_guard_is_public()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.is_public is distinct from old.is_public
     and auth.uid() is not null
     and auth.uid() <> old.user_id then
    raise exception 'Only the project owner can change visibility' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists projects_guard_is_public on public.projects;
create trigger projects_guard_is_public before update on public.projects
  for each row execute function public.projects_guard_is_public();

-- Safe public listing: only published + opted-in projects, no owner details.
create or replace function public.list_explore_projects(p_limit int default 12)
returns table (id uuid, name text, description text, product text, slug text, published_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.description, p.product, p.slug, p.published_at
  from public.projects p
  where p.is_public and p.published_at is not null and p.slug is not null
  order by p.published_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 24);
$$;

revoke all on function public.list_explore_projects(int) from public, anon;
grant execute on function public.list_explore_projects(int) to authenticated;
