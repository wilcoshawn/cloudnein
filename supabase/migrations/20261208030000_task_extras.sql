-- Colour, links, image list and comments for each task (Google has no place for them).
create table public.task_extras (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  task_id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, task_id)
);
alter table public.task_extras enable row level security;
create policy "Users read their own task extras" on public.task_extras
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add their own task extras" on public.task_extras
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users change their own task extras" on public.task_extras
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users remove their own task extras" on public.task_extras
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Task pictures: a private bucket; each user can only reach files under their own id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-images', 'task-images', false, 10485760, array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
create policy "Users read their own task images" on storage.objects
  for select to authenticated using (bucket_id = 'task-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users add their own task images" on storage.objects
  for insert to authenticated with check (bucket_id = 'task-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users remove their own task images" on storage.objects
  for delete to authenticated using (bucket_id = 'task-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
