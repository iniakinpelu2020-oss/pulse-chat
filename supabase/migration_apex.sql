-- Apex Chat · migration for Status, Groups, Channels, ticks, presence
-- Run in Supabase SQL Editor after the base schema.sql.

create extension if not exists pgcrypto;

-- ---------- conversation_members: delivered tracking + role ----------
alter table public.conversation_members
  add column if not exists last_delivered_at timestamptz not null default 'epoch';
alter table public.conversation_members
  add column if not exists role text not null default 'member'
  check (role in ('owner', 'admin', 'member'));

-- ---------- conversations: kind / title / avatar ----------
alter table public.conversations
  add column if not exists kind text not null default 'dm'
  check (kind in ('dm', 'group', 'channel'));
alter table public.conversations
  add column if not exists title text;
alter table public.conversations
  add column if not exists avatar_path text;

-- ---------- statuses ----------
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('text', 'image', 'video')),
  body text not null default '' check (char_length(body) <= 500),
  media_path text,
  media_type text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists statuses_user_created_idx on public.statuses (user_id, created_at desc);
create index if not exists statuses_expires_idx on public.statuses (expires_at);

-- ---------- RLS for statuses ----------
alter table public.statuses enable row level security;

drop policy if exists "statuses_select_signed_in" on public.statuses;
create policy "statuses_select_signed_in" on public.statuses
  for select to authenticated using (expires_at > now());

drop policy if exists "statuses_insert_own" on public.statuses;
create policy "statuses_insert_own" on public.statuses
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "statuses_delete_own" on public.statuses;
create policy "statuses_delete_own" on public.statuses
  for delete to authenticated using (user_id = auth.uid());

-- ---------- mark_delivered RPC ----------
create or replace function public.mark_delivered(conv uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.conversation_members
  set last_delivered_at = greatest(last_delivered_at, now())
  where conversation_id = conv and user_id = auth.uid();
$$;
revoke all on function public.mark_delivered(uuid) from public;
grant execute on function public.mark_delivered(uuid) to authenticated;

-- ---------- create_group RPC ----------
create or replace function public.create_group(title text, member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  conv uuid;
  mid uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if title is null or char_length(trim(title)) = 0 then raise exception 'title required'; end if;
  insert into public.conversations (kind, title) values ('group', trim(title)) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id, role)
    values (conv, me, 'owner');
  if member_ids is not null then
    foreach mid in array member_ids loop
      if mid is null or mid = me then continue; end if;
      if not exists (select 1 from public.profiles p where p.id = mid) then continue; end if;
      insert into public.conversation_members (conversation_id, user_id, role)
        values (conv, mid, 'member')
      on conflict (conversation_id, user_id) do nothing;
    end loop;
  end if;
  return conv;
end;
$$;
revoke all on function public.create_group(text, uuid[]) from public;
grant execute on function public.create_group(text, uuid[]) to authenticated;

-- ---------- create_channel RPC ----------
create or replace function public.create_channel(title text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  conv uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if title is null or char_length(trim(title)) = 0 then raise exception 'title required'; end if;
  insert into public.conversations (kind, title) values ('channel', trim(title)) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id, role)
    values (conv, me, 'owner');
  return conv;
end;
$$;
revoke all on function public.create_channel(text) from public;
grant execute on function public.create_channel(text) to authenticated;

-- ---------- subscribe to channel (join) ----------
create or replace function public.join_channel(conv uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  k text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select kind into k from public.conversations where id = conv;
  if k is distinct from 'channel' then raise exception 'not a channel'; end if;
  insert into public.conversation_members (conversation_id, user_id, role)
    values (conv, me, 'member')
  on conflict (conversation_id, user_id) do nothing;
end;
$$;
revoke all on function public.join_channel(uuid) from public;
grant execute on function public.join_channel(uuid) to authenticated;

-- ---------- get_conversations (groups/channels) ----------
create or replace function public.get_conversations(kind_filter text)
returns table (
  conversation_id uuid,
  kind text,
  title text,
  avatar_path text,
  updated_at timestamptz,
  last_message jsonb,
  unread_count bigint,
  my_last_read_at timestamptz,
  member_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.kind,
    c.title,
    c.avatar_path,
    c.updated_at,
    (
      select jsonb_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'senderId', m.sender_id, 'createdAt', m.created_at)
      from public.messages m where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1
    ),
    (
      select count(*) from public.messages m
      where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.created_at > mine.last_read_at
    ),
    mine.last_read_at,
    (select count(*) from public.conversation_members mm where mm.conversation_id = c.id)
  from public.conversation_members mine
  join public.conversations c on c.id = mine.conversation_id
  where mine.user_id = auth.uid() and c.kind = kind_filter
  order by c.updated_at desc;
$$;
revoke all on function public.get_conversations(text) from public;
grant execute on function public.get_conversations(text) to authenticated;

-- get_inbox already filters DMs via 2-member? Keep as is but ensure only dm kind.
-- Patch get_inbox to only dm kind conversations.
create or replace function public.get_inbox()
returns table (
  conversation_id uuid,
  updated_at timestamptz,
  other_id uuid,
  other_username text,
  other_display_name text,
  other_avatar_path text,
  last_message jsonb,
  unread_count bigint,
  my_last_read_at timestamptz,
  other_last_read_at timestamptz,
  other_last_delivered_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.updated_at,
    p.id,
    p.username,
    p.display_name,
    p.avatar_path,
    (
      select jsonb_build_object('id', m.id, 'kind', m.kind, 'body', m.body, 'senderId', m.sender_id, 'createdAt', m.created_at)
      from public.messages m where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1
    ),
    (
      select count(*) from public.messages m
      where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.created_at > mine.last_read_at
    ),
    mine.last_read_at,
    others.last_read_at,
    others.last_delivered_at
  from public.conversation_members mine
  join public.conversations c on c.id = mine.conversation_id
  join public.conversation_members others on others.conversation_id = c.id and others.user_id <> mine.user_id
  join public.profiles p on p.id = others.user_id
  where mine.user_id = auth.uid() and c.kind = 'dm'
    and (select count(*) from public.conversation_members m where m.conversation_id = c.id) = 2
  order by c.updated_at desc;
$$;

-- ---------- Storage bucket for status media ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('status-media', 'status-media', false, 26214400, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "status_media_read" on storage.objects;
create policy "status_media_read" on storage.objects
  for select to authenticated using (bucket_id = 'status-media');

drop policy if exists "status_media_insert_own" on storage.objects;
create policy "status_media_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'status-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "status_media_delete_own" on storage.objects;
create policy "status_media_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'status-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Realtime ----------
do $$ begin alter publication supabase_realtime add table public.statuses; exception when duplicate_object then null; end $$;
alter table public.statuses replica identity full;
alter table public.conversation_members replica identity full;
alter table public.conversations replica identity full;

notify pgrst, 'reload schema';
