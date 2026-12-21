import { useRef, type MouseEvent } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import type { Message, Profile } from '../lib/types';
import { formatBytes, formatDuration, formatMessageTime } from '../lib/format';
import { Avatar } from './Avatar';
import { XIcon } from './Icons';
import { Overlay } from './Overlay';

interface LightboxProps {
  message: Message;
  other: Profile;
  mine: boolean;
  onClose: () => void;
}

export function Lightbox({ message, other, mine, onClose }: LightboxProps) {
  const isVideo = message.kind === 'video';
  const senderName = mine ? 'You' : other.displayName;
  const details = [
    isVideo ? 'Video' : 'Photo',
    message.mediaSize ? formatBytes(message.mediaSize) : null,
    isVideo && message.mediaDuration ? formatDuration(message.mediaDuration) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Subtle 3D tilt for photos on desktop.
  const stageRef = useRef<HTMLDivElement>(null);
  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const rotateX = useSpring(rotateXRaw, { stiffness: 160, damping: 22 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 160, damping: 22 });

  function onMove(event: MouseEvent<HTMLDivElement>) {
    if (isVideo || window.matchMedia('(pointer: coarse)').matches) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    rotateYRaw.set(((event.clientX - rect.left) / rect.width - 0.5) * 7);
    rotateXRaw.set(-((event.clientY - rect.top) / rect.height - 0.5) * 7);
  }

  return (
    <Overlay onClose={onClose} className="overlay-lightbox" label={`${isVideo ? 'Video' : 'Photo'} from ${senderName}`}>
      <motion.div
        className="glass lightbox"
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 14 }}
        transition={{ type: 'spring', stiffness: 240, damping: 24 }}
      >
        <header className="lightbox-head">
          <div className="lightbox-sender">
            {mine ? <span className="lightbox-you">You</span> : <Avatar user={other} size="sm" />}
            <div>
              <strong>{senderName}</strong>
              <span>
                {details} · {formatMessageTime(message.createdAt)}
              </span>
            </div>
          </div>
          <button type="button" className="icon-button lightbox-close" onClick={onClose} aria-label="Close preview" autoFocus>
            <XIcon size={22} />
          </button>
        </header>

        <div
          ref={stageRef}
          className="lightbox-stage"
          style={{ perspective: 1400 }}
          onMouseMove={onMove}
          onMouseLeave={() => {
            rotateXRaw.set(0);
            rotateYRaw.set(0);
          }}
        >
          {isVideo ? (
            <video
              key={message.id}
              className="lightbox-media lightbox-video"
              src={message.mediaUrl ?? undefined}
              controls
              autoPlay
              playsInline
              preload="metadata"
            />
          ) : (
            <motion.img
              className="lightbox-media"
              src={message.mediaUrl ?? undefined}
              alt={message.body || 'Shared photo'}
              style={{ rotateX, rotateY }}
              draggable={false}
            />
          )}
        </div>

        {message.body && <p className="lightbox-caption">{message.body}</p>}
      </motion.div>
    </Overlay>
  );
}
