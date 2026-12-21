import { useEffect, useState } from 'react';

export interface AvatarUser {
  displayName: string;
  username: string;
  avatarUrl: string | null;
}

interface AvatarProps {
  user: AvatarUser;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  ring?: boolean;
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  return (Array.from(parts[0])[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase();
}

export function Avatar({ user, size = 'md', className = '', ring = false }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [user.avatarUrl]);

  const hue = hashString(user.username || user.displayName) % 360;
  const background = `linear-gradient(140deg, hsl(${hue} 72% 58%), hsl(${(hue + 48) % 360} 70% 36%))`;

  return (
    <span
      className={`avatar avatar-${size} ${ring ? 'avatar-ring' : ''} ${className}`}
      style={{ background }}
      aria-hidden="true"
    >
      {user.avatarUrl && !failed ? (
        <img src={user.avatarUrl} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="avatar-initials">{initials(user.displayName || user.username)}</span>
      )}
    </span>
  );
}

export function AiAvatar({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={`ai-avatar ai-avatar-${size} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="58%" height="58%" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 10.9 10.1 9Z" />
        <path d="M19 3v3M17.5 4.5h3" />
      </svg>
    </span>
  );
}
