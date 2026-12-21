import { supabase } from './supabase';
import type { AiMessage, GroupItem, InboxItem, Message, Profile, StatusItem } from './types';
import type { MessageKind } from '../../shared';

interface ProfileRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_path: string | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: MessageKind;
  body: string;
  media_path: string | null;
  media_type: string | null;
  media_width: number | null;
  media_height: number | null;
  media_duration: number | null;
  media_size: number | null;
  created_at: string;
}

interface InboxRow {
  conversation_id: string;
  updated_at: string;
  other_id: string;
  other_username: string;
  other_display_name: string | null;
  other_avatar_path: string | null;
  last_message: { id: string; kind: MessageKind; body: string; senderId: string; createdAt: string } | null;
  unread_count: number;
  my_last_read_at: string;
  other_last_read_at: string;
  other_last_delivered_at: string;
}

const PROFILE_COLUMNS = 'id, username, display_name, avatar_path';
const MESSAGE_COLUMNS =
  'id, conversation_id, sender_id, kind, body, media_path, media_type, media_width, media_height, media_duration, media_size, created_at';

export function avatarPublicUrl(path: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name?.trim() || row.username,
    avatarPath: row.avatar_path,
    avatarUrl: avatarPublicUrl(row.avatar_path),
  };
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    kind: row.kind,
    body: row.body ?? '',
    mediaPath: row.media_path,
    mediaType: row.media_type,
    mediaWidth: row.media_width,
    mediaHeight: row.media_height,
    mediaDuration: row.media_duration === null ? null : Number(row.media_duration),
    mediaSize: row.media_size,
    createdAt: Date.parse(row.created_at),
  };
}

export function messageFromRow(row: unknown): Message {
  return mapMessage(row as MessageRow);
}

function errorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  const record = error as { message?: string; details?: string; hint?: string; code?: string };
  return record.message || record.details || record.hint || record.code || 'Request failed.';
}

export { errorText };

// ---------- Profiles ----------

export async function fetchMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle();
  if (error) throw error;
  return data ? mapProfile(data as ProfileRow) : null;
}

export async function createProfile(input: {
  id: string;
  username: string;
  displayName: string;
  avatarPath: string | null;
}): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .insert({ id: input.id, username: input.username, display_name: input.displayName, avatar_path: input.avatarPath })
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw error;
  return mapProfile(data as ProfileRow);
}

export async function updateProfile(
  userId: string,
  input: { username: string; displayName: string; avatarPath: string | null },
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ username: input.username, display_name: input.displayName, avatar_path: input.avatarPath })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single();
  if (error) throw error;
  return mapProfile(data as ProfileRow);
}

export async function searchProfiles(query: string, myId: string): Promise<Profile[]> {
  const raw = query.trim().toLowerCase();
  if (!raw) return [];
  const safeName = raw.replace(/[^a-z0-9_]/g, '');
  const safeText = raw.replace(/[\\%_]/g, '');
  const requests: PromiseLike<{ data: unknown; error: unknown }>[] = [];
  if (safeName) {
    requests.push(
      supabase.from('profiles').select(PROFILE_COLUMNS).ilike('username', `${safeName}%`).neq('id', myId).order('username').limit(8),
    );
  }
  if (safeText) {
    requests.push(
      supabase.from('profiles').select(PROFILE_COLUMNS).ilike('display_name', `%${safeText}%`).neq('id', myId).order('username').limit(8),
    );
  }
  const results = await Promise.all(requests);
  const seen = new Map<string, Profile>();
  for (const result of results) {
    if (result.error) throw result.error;
    for (const row of (result.data ?? []) as ProfileRow[]) {
      if (!seen.has(row.id)) seen.set(row.id, mapProfile(row));
    }
  }
  return Array.from(seen.values()).slice(0, 10);
}

// ---------- Inbox and chats ----------

export async function getInbox(): Promise<InboxItem[]> {
  const { data, error } = await supabase.rpc('get_inbox');
  if (error) throw error;
  return ((data ?? []) as InboxRow[]).map((row) => ({
    conversationId: row.conversation_id,
    updatedAt: Date.parse(row.updated_at),
    other: {
      id: row.other_id,
      username: row.other_username,
      displayName: row.other_display_name?.trim() || row.other_username,
      avatarPath: row.other_avatar_path,
      avatarUrl: avatarPublicUrl(row.other_avatar_path),
    },
    lastMessage: row.last_message
      ? {
          id: row.last_message.id,
          kind: row.last_message.kind,
          body: row.last_message.body ?? '',
          senderId: row.last_message.senderId,
          createdAt: Date.parse(row.last_message.createdAt),
        }
      : null,
    unreadCount: Number(row.unread_count ?? 0),
    myLastReadAt: Date.parse(row.my_last_read_at),
    otherLastReadAt: Date.parse(row.other_last_read_at),
    otherLastDeliveredAt: Date.parse(row.other_last_delivered_at),
  }));
}

export async function openDirectChat(otherUserId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_dm', { other_user: otherUserId });
  if (error) throw error;
  return data as string;
}

export async function markRead(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_read', { conv: conversationId });
  if (error) throw error;
}

export async function markDelivered(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_delivered', { conv: conversationId });
  if (error) throw error;
}

// ---------- Groups / channels ----------

interface GroupRow {
  conversation_id: string;
  kind: 'group' | 'channel';
  title: string;
  avatar_path: string | null;
  updated_at: string;
  last_message: { id: string; kind: MessageKind; body: string; senderId: string; createdAt: string } | null;
  unread_count: number;
  my_last_read_at: string;
  member_count: number;
}

function mapGroup(row: GroupRow): GroupItem {
  return {
    conversationId: row.conversation_id,
    kind: row.kind,
    title: row.title,
    avatarPath: row.avatar_path,
    avatarUrl: avatarPublicUrl(row.avatar_path),
    updatedAt: Date.parse(row.updated_at),
    lastMessage: row.last_message
      ? {
          id: row.last_message.id,
          kind: row.last_message.kind,
          body: row.last_message.body ?? '',
          senderId: row.last_message.senderId,
          createdAt: Date.parse(row.last_message.createdAt),
        }
      : null,
    unreadCount: Number(row.unread_count ?? 0),
    myLastReadAt: Date.parse(row.my_last_read_at),
    memberCount: Number(row.member_count ?? 0),
  };
}

export async function listGroups(): Promise<GroupItem[]> {
  const { data, error } = await supabase.rpc('get_conversations', { kind_filter: 'group' });
  if (error) throw error;
  return ((data ?? []) as GroupRow[]).map(mapGroup);
}

export async function listChannels(): Promise<GroupItem[]> {
  const { data, error } = await supabase.rpc('get_conversations', { kind_filter: 'channel' });
  if (error) throw error;
  return ((data ?? []) as GroupRow[]).map(mapGroup);
}

export async function createGroup(title: string, memberIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_group', { title, member_ids: memberIds });
  if (error) throw error;
  return data as string;
}

export async function createChannel(title: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_channel', { title });
  if (error) throw error;
  return data as string;
}

export async function joinChannel(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('join_channel', { conv: conversationId });
  if (error) throw error;
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return ((data ?? []) as MessageRow[]).map(mapMessage).reverse();
}

export interface NewMessageInput {
  kind: MessageKind;
  body: string;
  mediaPath: string | null;
  mediaType: string | null;
  mediaWidth: number | null;
  mediaHeight: number | null;
  mediaDuration: number | null;
  mediaSize: number | null;
}

export async function sendMessage(conversationId: string, senderId: string, input: NewMessageInput): Promise<Message> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      kind: input.kind,
      body: input.body,
      media_path: input.mediaPath,
      media_type: input.mediaType,
      media_width: input.mediaWidth,
      media_height: input.mediaHeight,
      media_duration: input.mediaDuration,
      media_size: input.mediaSize,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) throw error;
  return mapMessage(data as MessageRow);
}

// ---------- Storage ----------

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export async function uploadChatMedia(conversationId: string, file: File): Promise<string> {
  const ext = EXT_BY_MIME[file.type] ?? 'bin';
  const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('chat-media').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const ext = EXT_BY_MIME[file.type] ?? 'jpg';
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('avatars').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function deleteAvatar(path: string): Promise<void> {
  try {
    await supabase.storage.from('avatars').remove([path]);
  } catch {
    // Old avatar cleanup is best effort.
  }
}

const signedCache = new Map<string, { url: string; expires: number }>();

export async function signMedia(path: string): Promise<string> {
  const cached = signedCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data, error } = await supabase.storage.from('chat-media').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error ?? new Error('Could not open this file.');
  signedCache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

// ---------- AI assistant history ----------

export async function listAiMessages(userId: string): Promise<AiMessage[]> {
  const { data, error } = await supabase
    .from('ai_messages')
    .select('id, role, content, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(80);
  if (error) throw error;
  return ((data ?? []) as { id: string; role: 'user' | 'assistant'; content: string; created_at: string }[]).map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: Date.parse(row.created_at),
  }));
}

export async function saveAiMessage(userId: string, role: 'user' | 'assistant', content: string): Promise<AiMessage> {
  const { data, error } = await supabase
    .from('ai_messages')
    .insert({ user_id: userId, role, content })
    .select('id, role, content, created_at')
    .single();
  if (error) throw error;
  const row = data as { id: string; role: 'user' | 'assistant'; content: string; created_at: string };
  return { id: row.id, role: row.role, content: row.content, createdAt: Date.parse(row.created_at) };
}

export async function clearAiMessages(userId: string): Promise<void> {
  const { error } = await supabase.from('ai_messages').delete().eq('user_id', userId);
  if (error) throw error;
}

// ---------- Statuses ----------

interface StatusRow {
  id: string;
  user_id: string;
  kind: 'text' | 'image' | 'video';
  body: string;
  media_path: string | null;
  media_type: string | null;
  created_at: string;
  expires_at: string;
}

export async function listStatuses(): Promise<StatusItem[]> {
  const { data, error } = await supabase
    .from('statuses')
    .select('id, user_id, kind, body, media_path, media_type, created_at, expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  const rows = (data ?? []) as StatusRow[];
  return Promise.all(
    rows.map(async (row) => {
      let mediaUrl: string | null = null;
      if (row.media_path) {
        try {
          const { data: signed } = await supabase.storage.from('status-media').createSignedUrl(row.media_path, 3600);
          mediaUrl = signed?.signedUrl ?? null;
        } catch {
          mediaUrl = null;
        }
      }
      return {
        id: row.id,
        userId: row.user_id,
        kind: row.kind,
        body: row.body ?? '',
        mediaPath: row.media_path,
        mediaUrl,
        mediaType: row.media_type,
        createdAt: Date.parse(row.created_at),
        expiresAt: Date.parse(row.expires_at),
      };
    }),
  );
}

export async function createStatus(input: {
  userId?: string;
  kind: 'text' | 'image' | 'video';
  body: string;
  mediaPath: string | null;
  mediaType: string | null;
}): Promise<StatusItem> {
  const { data, error } = await supabase
    .from('statuses')
    .insert({
      user_id: input.userId ?? (await supabase.auth.getUser()).data.user?.id,
      kind: input.kind,
      body: input.body,
      media_path: input.mediaPath,
      media_type: input.mediaType,
    })
    .select('id, user_id, kind, body, media_path, media_type, created_at, expires_at')
    .single();
  if (error) throw error;
  const row = data as StatusRow;
  let mediaUrl: string | null = null;
  if (row.media_path) {
    try {
      const { data: signed } = await supabase.storage.from('status-media').createSignedUrl(row.media_path, 3600);
      mediaUrl = signed?.signedUrl ?? null;
    } catch {
      mediaUrl = null;
    }
  }
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    body: row.body ?? '',
    mediaPath: row.media_path,
    mediaUrl,
    mediaType: row.media_type,
    createdAt: Date.parse(row.created_at),
    expiresAt: Date.parse(row.expires_at),
  };
}

export async function deleteStatus(id: string): Promise<void> {
  const { error } = await supabase.from('statuses').delete().eq('id', id);
  if (error) throw error;
}

export async function uploadStatusMedia(userId: string, file: File): Promise<string> {
  const ext = (file.type.split('/')[1] || 'bin').replace('jpeg', 'jpg');
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('status-media').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}
