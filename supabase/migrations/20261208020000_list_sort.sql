-- Your own order within Today and This Week.
alter table public.list_entries add column if not exists sort text;
