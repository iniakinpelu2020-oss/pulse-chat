import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import type { Message } from '../lib/types';
import { formatBytes, formatDuration, formatMessageTime } from '../lib/format';
import { CheckCheckIcon, CheckIcon, ExpandIcon, PlayIcon } from './Icons';

interface MessageBubbleProps {
  message: Pick<
    Message,
    'id' | 'kind' | 'body' | 'mediaUrl' | 'mediaSize' | 'mediaDuration' | 'createdAt'
  >;
  mine: boolean;
  senderName: string;
  showAvatarSlot?: boolean;
  avatarSlot?: ReactNode;
  read?: boolean;
  delivered?: boolean;
  onOpenMedia?: () => void;
  onMediaMissing?: () => void;
}

export function MessageBubble({
  message,
  mine,
  senderName,
  showAvatarSlot = false,
  avatarSlot,
  read = false,
  delivered = false,
  onOpenMedia,
  onMediaMissing,
}: MessageBubbleProps) {
  const hasMedia = message.kind === 'image' || message.kind === 'video';
  const isVideo = message.kind === 'video';

  return (
    <motion.div
      className={`msg-row ${mine ? 'mine' : 'theirs'}`}
      initial={{ opacity: 0, y: 14, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 340, damping: 26, mass: 0.7 }}
      layout="position"
    >
      {showAvatarSlot && <span className="msg-avatar-slot">{avatarSlot}</span>}
      <div className={`msg-bubble ${mine ? 'mine' : 'theirs'} ${hasMedia ? 'has-media' : ''}`}>
        {hasMedia && (
          <div className={`msg-media ${isVideo ? 'is-video' : 'is-image'}`}>
            {message.mediaUrl ? (
              isVideo ? (
                <video
                  className="msg-video"
                  src={message.mediaUrl}
                  controls
                  playsInline
                  preload="metadata"
                  onError={onMediaMissing}
                />
              ) : (
                <button type="button" className="msg-image-button" onClick={onOpenMedia} aria-label="Open photo">
                  <img
                    src={message.mediaUrl}
                    alt={message.body || 'Shared photo'}
                    loading="lazy"
                    draggable={false}
                    onError={onMediaMissing}
                  />
                  <span className="msg-image-expand">
                    <ExpandIcon size={15} />
                  </span>
                </button>
              )
            ) : (
              <div className="msg-media-loading">
                {isVideo ? <PlayIcon size={20} /> : null}
                <span>Loading {isVideo ? 'video' : 'photo'}…</span>
              </div>
            )}
            {hasMedia && (
              <span className="msg-media-info">
                {isVideo ? `Video${message.mediaDuration ? ` · ${formatDuration(message.mediaDuration)}` : ''}` : 'Photo'}
                {message.mediaSize ? ` · ${formatBytes(message.mediaSize)}` : ''}
              </span>
            )}
          </div>
        )}

        {message.body && <p className="msg-text">{message.body}</p>}

        <span className="msg-meta" aria-label={`Sent ${formatMessageTime(message.createdAt)}`}>
          <span>{formatMessageTime(message.createdAt)}</span>
          {mine &&
            (read ? (
              <CheckCheckIcon size={15} className="tick read" />
            ) : delivered ? (
              <CheckCheckIcon size={15} className="tick delivered" />
            ) : (
              <CheckIcon size={14} className="tick" />
            ))}
        </span>
        <span className="sr-only">{senderName}</span>
      </div>
    </motion.div>
  );
}

export function TypingBubble({ label }: { label: string }) {
  return (
    <motion.div
      className="msg-row theirs"
      initial={{ opacity: 0, y: 8, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      aria-label={`${label} is typing`}
    >
      <div className="msg-bubble theirs typing-bubble">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </div>
    </motion.div>
  );
}
