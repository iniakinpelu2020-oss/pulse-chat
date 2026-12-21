import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MEDIA_ACCEPT, IMAGE_MIME, VIDEO_MIME, LIMITS } from '../../shared';
import { supabase } from '../lib/supabase';
import {
  errorText,
  listMessages,
  markDelivered,
  markRead,
  messageFromRow,
  sendMessage,
  signMedia,
  uploadChatMedia,
} from '../lib/api';
import { buildTranscript, getSmartReplies } from '../lib/ai';
import { firstName, formatDayLabel, sameDay } from '../lib/format';
import type { ActiveChatSeed, Message, Profile } from '../lib/types';
import { AiPanel, type AiSeed } from './AiPanel';
import { Avatar } from './Avatar';
import { ArrowDownIcon, ArrowLeftIcon, PaperclipIcon, SendIcon, SparklesIcon, XIcon } from './Icons';
import { Lightbox } from './Lightbox';
import { MediaEditor } from './MediaEditor';
import { MessageBubble, TypingBubble } from './MessageBubble';

interface ChatViewProps {
  me: Profile;
  conversationId: string;
  other: Profile;
  initialOtherLastRead: number;
  initialOtherLastDelivered?: number;
  otherOnline?: boolean;
  panelSeed: ActiveChatSeed | null;
  onPanelSeedUsed: () => void;
  onBack: () => void;
  onInboxRefresh: () => void;
}

interface TypingState {
  active: boolean;
  lastSent: number;
  stopTimer: number | null;
}

async function attachMedia(list: Message[]): Promise<Message[]> {
  return Promise.all(
    list.map(async (message) => {
      if (!message.mediaPath) return message;
      try {
        const url = await signMedia(message.mediaPath);
        return { ...message, mediaUrl: url };
      } catch {
        return message;
      }
    }),
  );
}

function readImageMeta(file: File): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({ width: null, height: null });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

function readVideoMeta(file: File): Promise<{ width: number | null; height: number | null; duration: number | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      resolve({
        width: video.videoWidth || null,
        height: video.videoHeight || null,
        duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null,
      });
      URL.revokeObjectURL(url);
    };
    video.onerror = () => {
      resolve({ width: null, height: null, duration: null });
      URL.revokeObjectURL(url);
    };
    video.src = url;
  });
}

export function ChatView({
  me,
  conversationId,
  other,
  initialOtherLastRead,
  initialOtherLastDelivered,
  otherOnline,
  panelSeed,
  onPanelSeedUsed,
  onBack,
  onInboxRefresh,
}: ChatViewProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [otherLastReadAt, setOtherLastReadAt] = useState(initialOtherLastRead);
  const [otherLastDeliveredAt, setOtherLastDeliveredAt] = useState(initialOtherLastDelivered ?? 0);
  const [otherTyping, setOtherTyping] = useState(false);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [smartDismissedFor, setSmartDismissedFor] = useState<string | null>(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiSeed, setAiSeed] = useState<AiSeed | null>(null);
  const [showJump, setShowJump] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingRef = useRef<TypingState>({ active: false, lastSent: 0, stopTimer: null });
  const otherTypingTimer = useRef<number | null>(null);
  const loadIdRef = useRef(0);

  const otherId = other.id;
  const myId = me.id;

  const transcript = useMemo(() => buildTranscript(messages, myId, firstName(other.displayName)), [messages, myId, other.displayName]);

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const readThreshold = otherLastReadAt;

  // ---- Load messages ----
  useEffect(() => {
    const id = ++loadIdRef.current;
    setLoading(true);
    setLoadError(null);
    setMessages([]);
    setOtherLastReadAt(initialOtherLastRead);
    setOtherLastDeliveredAt(initialOtherLastDelivered ?? 0);
    setSmartReplies([]);
    setSmartDismissedFor(null);
    setOtherTyping(false);
    setAiOpen(false);
    setAiSeed(null);
    setSendError(null);
    setMediaError(null);
    (async () => {
      try {
        const list = await listMessages(conversationId);
        if (loadIdRef.current !== id) return;
        setMessages(await attachMedia(list));
        await markDelivered(conversationId).catch(() => undefined);
        await markRead(conversationId).catch(() => undefined);
        onInboxRefresh();
      } catch (err) {
        if (loadIdRef.current !== id) return;
        setLoadError(errorText(err));
      } finally {
        if (loadIdRef.current === id) setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, reloadKey, otherId, myId]);

  // ---- Realtime: new messages, read receipts, typing ----
  const addIncoming = useCallback(
    async (raw: unknown) => {
      let incoming: Message;
      try {
        incoming = messageFromRow(raw);
      } catch {
        return;
      }
      if (incoming.conversationId !== conversationId) return;
      if (incoming.mediaPath) {
        try {
          incoming = { ...incoming, mediaUrl: await signMedia(incoming.mediaPath) };
        } catch {
          // keep without url; bubble shows loading state
        }
      }
      setMessages((list) => {
        if (list.some((m) => m.id === incoming.id)) return list;
        return [...list, incoming];
      });
      if (incoming.senderId !== myId) {
        setSmartDismissedFor(null);
        setSmartReplies([]);
        if (document.visibilityState === 'visible') {
          void markDelivered(conversationId).catch(() => undefined);
          void markRead(conversationId)
            .then(() => onInboxRefresh())
            .catch(() => undefined);
        }
      } else {
        // mark delivered for my own? no
      }
    },
    [conversationId, myId, onInboxRefresh],
  );

  useEffect(() => {
    const channel = supabase
      .channel(`dm:${conversationId}`, { config: { broadcast: { self: false } } })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          void addIncoming(payload.new);
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const row = payload.new as { user_id?: string; last_read_at?: string; last_delivered_at?: string };
          if (row.user_id && row.user_id !== myId) {
            if (row.last_read_at) setOtherLastReadAt(Date.parse(row.last_read_at));
            if (row.last_delivered_at) setOtherLastDeliveredAt(Date.parse(row.last_delivered_at));
          }
        },
      )
      .on('broadcast', { event: 'typing' }, (message) => {
        const payload = message.payload as { userId?: string; typing?: boolean } | undefined;
        if (!payload || payload.userId === myId) return;
        setOtherTyping(Boolean(payload.typing));
        if (otherTypingTimer.current) window.clearTimeout(otherTypingTimer.current);
        if (payload.typing) {
          otherTypingTimer.current = window.setTimeout(() => setOtherTyping(false), 4000);
        }
      })
      .subscribe();
    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      if (otherTypingTimer.current) window.clearTimeout(otherTypingTimer.current);
      const typing = typingRef.current;
      if (typing.stopTimer) window.clearTimeout(typing.stopTimer);
      typing.active = false;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, myId, addIncoming]);

  // ---- Scroll handling ----
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: messages.length > 0 ? 'smooth' : 'auto' });
  }, [messages.length, otherTyping, smartReplies.length, loading]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 280);
  }

  function jumpToBottom() {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }

  // ---- Typing broadcast ----
  const broadcastTyping = useCallback(
    (typing: boolean) => {
      const channel = channelRef.current;
      if (!channel) return;
      void Promise.resolve(channel.send({ type: 'broadcast', event: 'typing', payload: { userId: myId, typing } })).catch(
        () => undefined,
      );
    },
    [myId],
  );

  const stopTyping = useCallback(() => {
    const state = typingRef.current;
    if (state.stopTimer) {
      window.clearTimeout(state.stopTimer);
      state.stopTimer = null;
    }
    if (state.active) {
      state.active = false;
      broadcastTyping(false);
    }
  }, [broadcastTyping]);

  useEffect(() => {
    stopTyping();
  }, [conversationId, stopTyping]);

  // ---- Smart replies ----
  useEffect(() => {
    if (loading || !lastMessage) return;
    if (lastMessage.senderId === myId) {
      setSmartReplies([]);
      return;
    }
    if (lastMessage.kind !== 'text' || !lastMessage.body.trim()) return;
    if (lastMessage.id === smartDismissedFor) return;
    if (smartReplies.length > 0) return;
    let cancelled = false;
    const turns = messages
      .slice(-6)
      .map((m) => ({
        role: m.senderId === myId ? ('assistant' as const) : ('user' as const),
        content: buildTranscript([m], myId, firstName(other.displayName)),
      }));
    getSmartReplies(turns)
      .then((replies) => {
        if (!cancelled) setSmartReplies(replies);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage?.id, loading, smartDismissedFor]);

  // ---- Sending ----
  async function sendText(raw: string, options: { clearInput?: boolean } = {}) {
    const value = raw.trim();
    if (!value) return;
    const aiMatch = /^@ai(?:\s+([\s\S]*))?$/i.exec(value);
    if (aiMatch) {
      if (options.clearInput) {
        setText('');
        resizeComposer();
      }
      stopTyping();
      setAiOpen(true);
      const question = (aiMatch[1] ?? '').trim();
      if (question) setAiSeed({ id: Date.now(), question });
      return;
    }
    if (value.length > LIMITS.textMax) {
      setSendError(`Messages can be up to ${LIMITS.textMax} characters.`);
      return;
    }
    if (sending) return;
    setSendError(null);
    setMediaError(null);
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimistic: Message = {
      id: tempId,
      conversationId,
      senderId: myId,
      kind: 'text',
      body: value,
      mediaPath: null,
      mediaType: null,
      mediaWidth: null,
      mediaHeight: null,
      mediaDuration: null,
      mediaSize: null,
      createdAt: Date.now(),
    };
    setMessages((list) => [...list, optimistic]);
    setSmartReplies([]);
    if (options.clearInput) {
      setText('');
      resizeComposer();
    }
    stopTyping();
    setSending(true);
    try {
      const saved = await sendMessage(conversationId, myId, {
        kind: 'text',
        body: value,
        mediaPath: null,
        mediaType: null,
        mediaWidth: null,
        mediaHeight: null,
        mediaDuration: null,
        mediaSize: null,
      });
      setMessages((list) => [...list.filter((m) => m.id !== tempId && m.id !== saved.id), saved]);
      onInboxRefresh();
    } catch (err) {
      setMessages((list) => list.filter((m) => m.id !== tempId));
      setSendError(errorText(err) || 'Message was not sent. Try again.');
      if (options.clearInput) setText((current) => current || value);
    } finally {
      setSending(false);
    }
  }

  async function handleAiSend(answer: string) {
    await sendText(answer);
  }

  // ---- Composer events ----
  function resizeComposer() {
    const el = textareaRef.current;
    if (!el) return;
    window.requestAnimationFrame(() => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
    });
  }

  function onTextChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    setText(value);
    resizeComposer();
    const state = typingRef.current;
    const isCommand = /^@ai(\s|$)/i.test(value.trim());
    if (value.trim() && !isCommand) {
      if (state.stopTimer) window.clearTimeout(state.stopTimer);
      if (!state.active || Date.now() - state.lastSent > 1800) {
        state.active = true;
        state.lastSent = Date.now();
        broadcastTyping(true);
      }
      state.stopTimer = window.setTimeout(() => {
        state.active = false;
        broadcastTyping(false);
      }, 2600);
    } else {
      stopTyping();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendText(text, { clearInput: true });
    }
  }

  // ---- Media upload ----
  const [pendingEdit, setPendingEdit] = useState<File | null>(null);

  async function uploadFile(file: File) {
    setMediaError(null);
    const isImage = (IMAGE_MIME as readonly string[]).includes(file.type);
    const isVideo = (VIDEO_MIME as readonly string[]).includes(file.type);
    if (!isImage && !isVideo) {
      setMediaError('Only JPG, PNG, WebP, or GIF photos and MP4 or WebM videos are allowed.');
      return;
    }
    const limit = isImage ? LIMITS.imageBytes : LIMITS.videoBytes;
    if (file.size > limit) {
      setMediaError(`That ${isImage ? 'photo' : 'video'} is too large. The limit is ${isImage ? '10 MB' : '25 MB'}.`);
      return;
    }
    if (file.size === 0) {
      setMediaError('That file is empty.');
      return;
    }
    setUploading(file.name);
    try {
      const imageMeta = isImage ? await readImageMeta(file) : null;
      const videoMeta = isImage ? null : await readVideoMeta(file);
      const meta = {
        width: imageMeta?.width ?? videoMeta?.width ?? null,
        height: imageMeta?.height ?? videoMeta?.height ?? null,
        duration: videoMeta?.duration ?? null,
      };
      const path = await uploadChatMedia(conversationId, file);
      const saved = await sendMessage(conversationId, myId, {
        kind: isImage ? 'image' : 'video',
        body: '',
        mediaPath: path,
        mediaType: file.type,
        mediaWidth: meta.width,
        mediaHeight: meta.height,
        mediaDuration: meta.duration,
        mediaSize: file.size,
      });
      const signed = await attachMedia([saved]);
      setMessages((list) => [...list.filter((m) => m.id !== saved.id), ...signed]);
      setSmartReplies([]);
      onInboxRefresh();
      window.setTimeout(jumpToBottom, 80);
    } catch (err) {
      setMediaError(errorText(err) || 'Upload failed. Try again.');
    } finally {
      setUploading(null);
    }
  }

  async function onPickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading) return;
    const isImage = (IMAGE_MIME as readonly string[]).includes(file.type);
    if (isImage) {
      setPendingEdit(file);
      return;
    }
    await uploadFile(file);
  }

  // ---- Panel seed from App (e.g. from another view) ----
  useEffect(() => {
    if (panelSeed && panelSeed.conversationId === conversationId) {
      setAiOpen(true);
      setAiSeed({ id: Date.now(), question: panelSeed.question });
      onPanelSeedUsed();
    }
  }, [panelSeed, conversationId, onPanelSeedUsed]);

  const lightboxMessage = lightboxId ? messages.find((m) => m.id === lightboxId) ?? null : null;
  const otherFirstName = firstName(other.displayName);

  let lastDay = 0;
  let lastMineIndex = -1;
  messages.forEach((m, index) => {
    if (m.senderId === myId) lastMineIndex = index;
  });

  return (
    <motion.section
      className="chat-panel glass"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      aria-label={`Chat with ${other.displayName}`}
    >
      <header className="chat-head">
        <button type="button" className="icon-button chat-back" onClick={onBack} aria-label="Back to chats">
          <ArrowLeftIcon size={20} />
        </button>
        <Avatar user={other} size="md" ring />
        <div className="chat-head-meta">
          <strong>{other.displayName}</strong>
          <span className={otherTyping ? 'typing-text' : ''}>
            {otherTyping ? 'typing…' : otherOnline ? 'online' : `@${other.username}`}
          </span>
        </div>
        <motion.button
          type="button"
          className={`btn btn-ai ${aiOpen ? 'active' : ''}`}
          onClick={() => setAiOpen((open) => !open)}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Open AI helper"
          aria-pressed={aiOpen}
        >
          <SparklesIcon size={16} />
          <span>AI</span>
        </motion.button>
      </header>

      <div className="chat-body">
        <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
          {loading && (
            <div className="chat-loading">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          )}

          {loadError && !loading && (
            <div className="chat-error-card glass-inset">
              <strong>Could not load this chat</strong>
              <span>{loadError}</span>
              <button type="button" className="btn btn-ghost" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          )}

          {!loading && !loadError && messages.length === 0 && (
            <div className="chat-empty">
              <Avatar user={other} size="xl" ring />
              <strong>Say hello to {otherFirstName}</strong>
              <span>This is the start of your chat. Send a message or a photo.</span>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((message, index) => {
              const mine = message.senderId === myId;
              const dayChanged = !sameDay(lastDay || message.createdAt, message.createdAt);
              if (dayChanged) lastDay = message.createdAt;
              const prev = messages[index - 1];
              const showAvatar = !mine && (!prev || prev.senderId !== message.senderId || dayChanged);
              const read = mine && !message.id.startsWith('temp-') && message.createdAt <= readThreshold;
              return (
                <div key={message.id} className="msg-group">
                  {dayChanged && (
                    <motion.div
                      className="day-separator"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                    >
                      <span>{formatDayLabel(message.createdAt)}</span>
                    </motion.div>
                  )}
                  <MessageBubble
                    message={message}
                    mine={mine}
                    senderName={mine ? me.displayName : other.displayName}
                    showAvatarSlot={showAvatar}
                    avatarSlot={showAvatar ? <Avatar user={other} size="xs" /> : null}
                    read={read}
                    delivered={mine && !message.id.startsWith('temp-') && message.createdAt <= otherLastDeliveredAt}
                    onOpenMedia={() => setLightboxId(message.id)}
                    onMediaMissing={() => undefined}
                  />
                </div>
              );
            })}
          </AnimatePresence>

          <AnimatePresence>
            {otherTyping && <TypingBubble key="typing" label={otherFirstName} />}
          </AnimatePresence>
          <div ref={bottomRef} className="chat-bottom-anchor" />
        </div>

        <AnimatePresence>
          {showJump && (
            <motion.button
              type="button"
              className="glass jump-button"
              onClick={jumpToBottom}
              initial={{ opacity: 0, y: 10, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.85 }}
              aria-label="Jump to latest message"
            >
              <ArrowDownIcon size={18} />
            </motion.button>
          )}
        </AnimatePresence>

        <div className="composer-area">
          <AnimatePresence initial={false}>
            {smartReplies.length > 0 && !smartDismissedFor && (
              <motion.div
                className="smart-replies"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              >
                <span className="smart-label">
                  <SparklesIcon size={13} /> Smart replies
                </span>
                <div className="smart-chips">
                  {smartReplies.map((reply, index) => (
                    <motion.button
                      key={reply}
                      type="button"
                      className="chip chip-reply"
                      onClick={() => {
                        setSmartReplies([]);
                        setSmartDismissedFor(lastMessage?.id ?? null);
                        void sendText(reply);
                      }}
                      initial={{ opacity: 0, y: 8, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ delay: index * 0.05, type: 'spring', stiffness: 360, damping: 22 }}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      {reply}
                    </motion.button>
                  ))}
                </div>
                <button
                  type="button"
                  className="smart-dismiss"
                  onClick={() => {
                    setSmartDismissedFor(lastMessage?.id ?? null);
                    setSmartReplies([]);
                  }}
                  aria-label="Hide smart replies"
                >
                  <XIcon size={14} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {(sendError || mediaError) && (
            <motion.div
              className="composer-error"
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <span>{sendError || mediaError}</span>
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setSendError(null);
                  setMediaError(null);
                }}
              >
                Dismiss
              </button>
            </motion.div>
          )}

          {uploading && (
            <div className="uploading-row">
              <span className="typing-dot" />
              <span>Uploading {uploading}…</span>
            </div>
          )}

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              void sendText(text, { clearInput: true });
            }}
          >
            <motion.button
              type="button"
              className="icon-button composer-attach"
              onClick={() => fileRef.current?.click()}
              disabled={uploading !== null}
              whileHover={{ scale: 1.08, rotate: -8 }}
              whileTap={{ scale: 0.92 }}
              aria-label="Attach a photo or video"
            >
              <PaperclipIcon size={19} />
            </motion.button>
            <input ref={fileRef} type="file" accept={MEDIA_ACCEPT} hidden onChange={onPickFile} />

            <textarea
              ref={textareaRef}
              className="composer-input"
              placeholder="Write a message…  Use @ai to ask the assistant"
              value={text}
              onChange={onTextChange}
              onKeyDown={onKeyDown}
              onBlur={stopTyping}
              rows={1}
              maxLength={LIMITS.textMax}
              aria-label="Message"
            />

            <motion.button
              type="submit"
              className="btn-send"
              disabled={!text.trim() || sending}
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.9 }}
              aria-label="Send message"
            >
              <SendIcon size={18} />
            </motion.button>
          </form>
          <p className="composer-hint">Enter sends · Shift + Enter adds a new line</p>
        </div>
      </div>

      <AiPanel
        open={aiOpen}
        title={other.displayName}
        transcript={transcript}
        seed={aiSeed}
        onClose={() => setAiOpen(false)}
        onSendToChat={handleAiSend}
      />

      <AnimatePresence>
        {pendingEdit && (
          <MediaEditor
            key="media-editor"
            file={pendingEdit}
            onCancel={() => setPendingEdit(null)}
            onDone={(edited) => {
              setPendingEdit(null);
              void uploadFile(edited);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {lightboxMessage && lightboxMessage.mediaUrl && (
          <Lightbox
            key={lightboxMessage.id}
            message={lightboxMessage}
            other={other}
            mine={lightboxMessage.senderId === myId}
            onClose={() => setLightboxId(null)}
          />
        )}
      </AnimatePresence>
    </motion.section>
  );
}
