-- CloudNein: data Google Tasks can't hold, and each user's Google connection.

-- True parents for nesting deeper than Google's one level.
create table public.deep_parents (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  task_id text not null,
  parent_id text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

alter table public.deep_parents enable row level security;

create policy "Users read their own deep parents" on public.deep_parents
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add their own deep parents" on public.deep_parents
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users change their own deep parents" on public.deep_parents
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users remove their own deep parents" on public.deep_parents
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Google refresh tokens. Row level security is on with no policies, so only the
-- server function (service role) can read or write them; browsers never can.
create table public.google_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null,
  access_token text,
  access_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.google_tokens enable row level security;
