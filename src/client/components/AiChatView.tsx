import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { clearAiMessages, errorText, listAiMessages, saveAiMessage } from '../lib/api';
import { askAi } from '../lib/ai';
import type { AiMessage, Profile } from '../lib/types';
import { AiAvatar } from './Avatar';
import { ArrowLeftIcon, SendIcon, SparklesIcon, TrashIcon } from './Icons';
import { MessageBubble } from './MessageBubble';

interface AiChatViewProps {
  me: Profile;
  onBack: () => void;
}

const SUGGESTIONS = [
  'Help me write a warm birthday message',
  'Give me 3 ideas for a cheap weekend trip',
  'Explain how to stay focused while working from home',
  'Write a polite reminder about a late payment',
];

export function AiChatView({ me, onBack }: AiChatViewProps) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listAiMessages(me.id)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [me.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: messages.length > 0 ? 'smooth' : 'auto' });
  }, [messages.length, busy]);

  function resizeComposer() {
    const el = textareaRef.current;
    if (!el) return;
    window.requestAnimationFrame(() => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
    });
  }

  async function send(raw: string) {
    const value = raw.trim();
    if (!value || busy) return;
    setError(null);
    setInput('');
    resizeComposer();
    const tempUser: AiMessage = { id: `temp-${crypto.randomUUID()}`, role: 'user', content: value, createdAt: Date.now() };
    const history = [...messages, tempUser];
    setMessages(history);
    setBusy(true);
    try {
      const savedUser = await saveAiMessage(me.id, 'user', value);
      setMessages((list) => list.map((m) => (m.id === tempUser.id ? savedUser : m)));
      const reply = await askAi(history.slice(-20).map((m) => ({ role: m.role, content: m.content })));
      const savedReply = await saveAiMessage(me.id, 'assistant', reply);
      setMessages((list) => [...list, savedReply]);
    } catch (err) {
      setError(err instanceof Error ? err.message : errorText(err) || 'The assistant is busy. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  }

  async function clearChat() {
    if (clearing || busy) return;
    setClearing(true);
    setError(null);
    try {
      await clearAiMessages(me.id);
      setMessages([]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setClearing(false);
    }
  }

  return (
    <motion.section
      className="chat-panel glass"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      aria-label="AI Assistant chat"
    >
      <header className="chat-head">
        <button type="button" className="icon-button chat-back" onClick={onBack} aria-label="Back to chats">
          <ArrowLeftIcon size={20} />
        </button>
        <AiAvatar size="md" />
        <div className="chat-head-meta">
          <strong>AI Assistant</strong>
          <span className="typing-text">Powered by Cloudflare Workers AI</span>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="icon-button"
            onClick={() => void clearChat()}
            disabled={clearing || busy}
            aria-label="Clear AI chat"
            title="Clear chat"
          >
            <TrashIcon size={18} />
          </button>
        )}
      </header>

      <div className="chat-body">
        <div className="chat-scroll" ref={scrollRef}>
          {loading && (
            <div className="chat-loading">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          )}

          {loadError && !loading && (
            <div className="chat-error-card glass-inset">
              <strong>Could not load your AI chat</strong>
              <span>{loadError}</span>
            </div>
          )}

          {!loading && !loadError && messages.length === 0 && (
            <div className="ai-welcome">
              <motion.div
                initial={{ opacity: 0, scale: 0.85, rotate: -6 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 16 }}
              >
                <AiAvatar size="lg" />
              </motion.div>
              <h2>
                How can I <span className="gradient-text">help?</span>
              </h2>
              <p>Ask me anything. I can write, explain, plan, and translate.</p>
              <div className="ai-suggestions">
                {SUGGESTIONS.map((suggestion, index) => (
                  <motion.button
                    key={suggestion}
                    type="button"
                    className="chip"
                    onClick={() => void send(suggestion)}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08 + index * 0.05, type: 'spring', stiffness: 280, damping: 22 }}
                    whileHover={{ scale: 1.035, y: -1 }}
                    whileTap={{ scale: 0.97 }}
                  >
                    {suggestion}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={{
                  id: message.id,
                  kind: 'text',
                  body: message.content,
                  mediaUrl: null,
                  mediaSize: null,
                  mediaDuration: null,
                  createdAt: message.createdAt,
                }}
                mine={message.role === 'user'}
                senderName={message.role === 'user' ? me.displayName : 'AI Assistant'}
              />
            ))}
          </AnimatePresence>

          <AnimatePresence>
            {busy && (
              <motion.div
                className="msg-row theirs"
                initial={{ opacity: 0, y: 8, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6 }}
              >
                <div className="msg-bubble theirs typing-bubble">
                  <SparklesIcon size={15} />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="composer-area">
          {error && (
            <motion.div className="composer-error" role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <span>{error}</span>
              <button type="button" className="link-button" onClick={() => setError(null)}>
                Dismiss
              </button>
            </motion.div>
          )}
          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
          >
            <textarea
              ref={textareaRef}
              className="composer-input composer-input-ai"
              placeholder="Ask the AI Assistant…"
              value={input}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                setInput(event.target.value);
                resizeComposer();
              }}
              onKeyDown={onKeyDown}
              rows={1}
              maxLength={2000}
              aria-label="Message the AI Assistant"
            />
            <motion.button
              type="submit"
              className="btn-send"
              disabled={!input.trim() || busy}
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.9 }}
              aria-label="Send message"
            >
              <SendIcon size={18} />
            </motion.button>
          </form>
          <p className="composer-hint">AI answers can be wrong. Check important facts.</p>
        </div>
      </div>
    </motion.section>
  );
}
