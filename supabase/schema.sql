-- Apex Chat · Supabase schema, access rules, storage and realtime
-- Run this whole file once in the Supabase dashboard: SQL Editor -> New query -> Run.

create extension if not exists pgcrypto;

-- ---------- Tables ----------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null default '',
  avatar_path text,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$')
);
create unique index if not exists profiles_username_key on public.profiles (lower(username));

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default 'epoch',
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'image', 'video')),
  body text not null default '' check (char_length(body) <= 4000),
  media_path text,
  media_type text,
  media_width integer,
  media_height integer,
  media_duration numeric,
  media_size integer,
  created_at timestamptz not null default now(),
  constraint messages_media_check check (
    (kind = 'text' and media_path is null)
    or (kind in ('image', 'video') and media_path is not null and media_path ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+$')
  )
);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at, id);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 16000),
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_user_created_idx on public.ai_messages (user_id, created_at);

-- ---------- Helper functions ----------

create or replace function public.is_member(conv uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = conv and m.user_id = auth.uid()
  );
$$;

-- Finds an existing 1-on-1 chat or creates a new one.
create or replace function public.create_dm(other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  conv uuid;
begin
  if me is null then
    raise exception 'not authenticated';
  end if;
  if other_user is null or other_user = me then
    raise exception 'invalid user';
  end if;
  if not exists (select 1 from public.profiles p where p.id = other_user) then
    raise exception 'user not found';
  end if;

  select c.id into conv
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = me
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = other_user
  where (select count(*) from public.conversation_members m where m.conversation_id = c.id) = 2
  limit 1;

  if conv is not null then
    return conv;
  end if;

  insert into public.conversations default values returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, other_user);
  return conv;
end;
$$;
revoke all on function public.create_dm(uuid) from public;
grant execute on function public.create_dm(uuid) to authenticated;

create or replace function public.mark_read(conv uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.conversation_members
  set last_read_at = now()
  where conversation_id = conv and user_id = auth.uid();
$$;
revoke all on function public.mark_read(uuid) from public;
grant execute on function public.mark_read(uuid) to authenticated;

create or replace function public.bump_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists messages_bump_conversation on public.messages;
create trigger messages_bump_conversation
after insert on public.messages
for each row execute function public.bump_conversation();

-- Inbox rows for the signed-in user, with the other person, last message and unread count.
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
  other_last_read_at timestamptz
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
      select jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'body', m.body,
        'senderId', m.sender_id, 'createdAt', m.created_at
      )
      from public.messages m
      where m.conversation_id = c.id
      order by m.created_at desc, m.id desc
      limit 1
    ),
    (
      select count(*)
      from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.created_at > mine.last_read_at
    ),
    mine.last_read_at,
    others.last_read_at
  from public.conversation_members mine
  join public.conversations c on c.id = mine.conversation_id
  join public.conversation_members others on others.conversation_id = c.id and others.user_id <> mine.user_id
  join public.profiles p on p.id = others.user_id
  where mine.user_id = auth.uid()
  order by c.updated_at desc;
$$;
revoke all on function public.get_inbox() from public;
grant execute on function public.get_inbox() to authenticated;

-- ---------- Row level security ----------

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.ai_messages enable row level security;

-- profiles: signed-in users can view all profiles; users edit only their own.
drop policy if exists "profiles_select_signed_in" on public.profiles;
create policy "profiles_select_signed_in" on public.profiles
  for select to authenticated using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- conversations: visible only to members. New chats are created through create_dm().
drop policy if exists "conversations_select_member" on public.conversations;
create policy "conversations_select_member" on public.conversations
  for select to authenticated using (public.is_member(id));

-- conversation_members: visible to members of the same chat; users update only their own row.
drop policy if exists "members_select_member" on public.conversation_members;
create policy "members_select_member" on public.conversation_members
  for select to authenticated using (public.is_member(conversation_id));

drop policy if exists "members_update_own" on public.conversation_members;
create policy "members_update_own" on public.conversation_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- messages: members read; members send as themselves only.
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member" on public.messages
  for select to authenticated using (public.is_member(conversation_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member" on public.messages
  for insert to authenticated with check (sender_id = auth.uid() and public.is_member(conversation_id));

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own" on public.messages
  for delete to authenticated using (sender_id = auth.uid());

-- ai_messages: private to each user.
drop policy if exists "ai_messages_all_own" on public.ai_messages;
create policy "ai_messages_all_own" on public.ai_messages
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Storage ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('chat-media', 'chat-media', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Avatars: public read, users write only inside their own folder.
drop policy if exists "avatars_read" on storage.objects;
create policy "avatars_read" on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Chat media: private. The first folder is the conversation id. Only its members can use it.
drop policy if exists "chat_media_read_member" on storage.objects;
create policy "chat_media_read_member" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-media'
    and case when name ~ '^[0-9a-fA-F-]{36}/' then public.is_member(split_part(name, '/', 1)::uuid) else false end
  );

drop policy if exists "chat_media_insert_member" on storage.objects;
create policy "chat_media_insert_member" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and case when name ~ '^[0-9a-fA-F-]{36}/' then public.is_member(split_part(name, '/', 1)::uuid) else false end
  );

drop policy if exists "chat_media_delete_member" on storage.objects;
create policy "chat_media_delete_member" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-media'
    and case when name ~ '^[0-9a-fA-F-]{36}/' then public.is_member(split_part(name, '/', 1)::uuid) else false end
  );

-- ---------- Realtime ----------

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.conversation_members;
exception when duplicate_object then null;
end $$;

-- Let signed-in users listen to their own inbox changes.
alter table public.messages replica identity full;
alter table public.conversation_members replica identity full;

-- Refresh the API schema cache so the new tables are visible at once.
notify pgrst, 'reload schema';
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
