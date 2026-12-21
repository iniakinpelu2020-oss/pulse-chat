export const LIMITS = {
  usernameMin: 3,
  usernameMax: 20,
  displayNameMax: 40,
  textMax: 4000,
  avatarBytes: 5 * 1024 * 1024,
  imageBytes: 10 * 1024 * 1024,
  videoBytes: 25 * 1024 * 1024,
  messagesPageSize: 300,
} as const;

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const USERNAME_HINT = '3-20 characters. Use lowercase letters, numbers, or underscores.';
export const MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm';
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

export const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const VIDEO_MIME = ['video/mp4', 'video/webm'] as const;

export type MessageKind = 'text' | 'image' | 'video';
