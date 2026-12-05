-- Opt-in auto deploy: when on, saved changes re-publish the live site and restart the project server by themselves.
alter table public.projects add column if not exists auto_deploy boolean not null default false;
