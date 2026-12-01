-- Run once in Supabase Dashboard -> SQL Editor.
-- Opt-in "Explore" feed: a published project only appears on other people's
-- dashboards when its owner turns on is_public. Default is private.

alter table public.projects add column if not exists is_public boolean not null default false;
-- Second, separate opt-in: let other people read (never edit) the project's source files.
alter table public.projects add column if not exists code_public boolean not null default false;

-- Only the owner may change visibility (collaborators with edit access cannot).
create or replace function public.projects_guard_is_public()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if (new.is_public is distinct from old.is_public or new.code_public is distinct from old.code_public)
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
returns table (id uuid, name text, description text, product text, slug text, published_at timestamptz, code_public boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.description, p.product, p.slug, p.published_at, p.code_public
  from public.projects p
  where p.is_public and p.published_at is not null and p.slug is not null
  order by p.published_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 24);
$$;

revoke all on function public.list_explore_projects(int) from public, anon;
grant execute on function public.list_explore_projects(int) to authenticated;

-- Read-only code viewing. Works only when the owner switched on BOTH is_public and code_public.
-- Never returns environment variables (separate tables), key files, or build folders, and
-- hides values that look like secrets inside files.
create or replace function public.explore_project_header(p_project_id uuid)
returns table (id uuid, name text, description text, product text, slug text, code_public boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.description, p.product, p.slug, p.code_public
  from public.projects p
  where p.id = p_project_id and p.is_public and p.published_at is not null;
$$;

create or replace function public.explore_project_files(p_project_id uuid)
returns table (path text, size int)
language sql stable security definer set search_path = public as $$
  select f.path, length(coalesce(f.content, ''))::int
  from public.project_files f
  join public.projects p on p.id = f.project_id
  where p.id = p_project_id and p.is_public and p.code_public and p.published_at is not null
    and not f.is_folder
    and f.path !~* '(^|/)(\.env[^/]*|\.git|node_modules|dist|build|\.next|\.vercel|secrets?|credentials?)(/|$)'
    and f.path !~* '\.(pem|key|p12|pfx|keystore|jks|crt|sqlite|db)$'
    and f.path !~* '(^|/)id_(rsa|ed25519|ecdsa)'
    and length(coalesce(f.content, '')) <= 200000
  order by f.path
  limit 500;
$$;

create or replace function public.explore_project_file(p_project_id uuid, p_path text)
returns text
language sql stable security definer set search_path = public as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(f.content,
    '(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}',
    '[hidden]', 'g'),
    'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}', '[hidden]', 'g'),
    '((api[_-]?key|secret|token|password|passwd|private[_-]?key)[A-Za-z0-9_]*["'']?\s*[:=]\s*["''])[^"'']{8,}(["''])', '\1[hidden]\3', 'gi'),
    '(postgres(ql)?|mysql|mongodb(\+srv)?|redis)://[^\s"'']+', '[hidden connection string]', 'g')
  from public.project_files f
  join public.projects p on p.id = f.project_id
  where p.id = p_project_id and f.path = p_path and p.is_public and p.code_public and p.published_at is not null
    and not f.is_folder
    and f.path !~* '(^|/)(\.env[^/]*|\.git|node_modules|dist|build|\.next|\.vercel|secrets?|credentials?)(/|$)'
    and f.path !~* '\.(pem|key|p12|pfx|keystore|jks|crt|sqlite|db)$'
    and f.path !~* '(^|/)id_(rsa|ed25519|ecdsa)'
    and length(coalesce(f.content, '')) <= 200000;
$$;

revoke all on function public.explore_project_header(uuid), public.explore_project_files(uuid), public.explore_project_file(uuid, text) from public, anon;
grant execute on function public.explore_project_header(uuid), public.explore_project_files(uuid), public.explore_project_file(uuid, text) to authenticated;
