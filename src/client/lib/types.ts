import type { MessageKind } from '../../shared';

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  avatarPath: string | null;
  avatarUrl: string | null;
}

export interface LastMessage {
  id: string;
  kind: MessageKind;
  body: string;
  senderId: string;
  createdAt: number;
}

export interface InboxItem {
  conversationId: string;
  updatedAt: number;
  other: Profile;
  lastMessage: LastMessage | null;
  unreadCount: number;
  myLastReadAt: number;
  otherLastReadAt: number;
  otherLastDeliveredAt: number;
}

export interface GroupItem {
  conversationId: string;
  kind: 'group' | 'channel';
  title: string;
  avatarPath: string | null;
  avatarUrl: string | null;
  updatedAt: number;
  lastMessage: LastMessage | null;
  unreadCount: number;
  myLastReadAt: number;
  memberCount: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  kind: MessageKind;
  body: string;
  mediaPath: string | null;
  mediaUrl?: string | null;
  mediaType: string | null;
  mediaWidth: number | null;
  mediaHeight: number | null;
  mediaDuration: number | null;
  mediaSize: number | null;
  createdAt: number;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export type ActiveChat =
  | { kind: 'dm'; conversationId: string }
  | { kind: 'group'; conversationId: string; title: string }
  | { kind: 'channel'; conversationId: string; title: string }
  | { kind: 'ai' };

export interface StatusItem {
  id: string;
  userId: string;
  kind: 'text' | 'image' | 'video';
  body: string;
  mediaPath: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface ActiveChatSeed {
  conversationId: string;
  question: string;
}
