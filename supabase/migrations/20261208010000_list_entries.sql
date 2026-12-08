-- Today / This Week membership. Each entry belongs to one day (Today) or one
-- week (This Week, keyed by its Monday); older entries stop counting, which is
-- how the midnight reset works without a server timer.
create table public.list_entries (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  task_id text not null,
  list text not null check (list in ('today', 'week')),
  period date not null,
  hidden boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, task_id, list, period)
);
alter table public.list_entries enable row level security;
create policy "Users read their own list entries" on public.list_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add their own list entries" on public.list_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users change their own list entries" on public.list_entries
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users remove their own list entries" on public.list_entries
  for delete to authenticated using ((select auth.uid()) = user_id);
