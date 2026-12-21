const timeFormatter = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const shortDateFormatter = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const weekdayFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const fullDateFormatter = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const yearDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function formatMessageTime(timestamp: number): string {
  return timeFormatter.format(timestamp);
}

export function formatDayLabel(timestamp: number): string {
  const now = new Date();
  const today = startOfDay(now.getTime());
  const day = startOfDay(timestamp);
  if (day === today) return 'Today';
  if (day === today - DAY) return 'Yesterday';
  const date = new Date(timestamp);
  if (date.getFullYear() === now.getFullYear()) return fullDateFormatter.format(date);
  return yearDateFormatter.format(date);
}

export function formatInboxTime(timestamp: number): string {
  const now = new Date();
  const today = startOfDay(now.getTime());
  const day = startOfDay(timestamp);
  if (day === today) return timeFormatter.format(timestamp);
  if (day === today - DAY) return 'Yesterday';
  const date = new Date(timestamp);
  if (today - day < 6 * DAY) return weekdayFormatter.format(date);
  if (date.getFullYear() === now.getFullYear()) return shortDateFormatter.format(date);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: '2-digit' }).format(date);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function firstName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[0] || name;
}

export function inboxPreview(
  last: { kind: string; body: string; senderId: string } | null,
  myId: string,
): string {
  if (!last) return 'Say hello';
  const mine = last.senderId === myId;
  const caption = last.body.trim();
  let preview: string;
  if (last.kind === 'image') preview = caption ? `Photo: ${caption}` : 'Photo';
  else if (last.kind === 'video') preview = caption ? `Video: ${caption}` : 'Video';
  else preview = caption || 'Message';
  return mine ? `You: ${preview}` : preview;
}

export function sameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b);
}
