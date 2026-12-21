import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { askAi, TRANSLATE_LANGUAGES } from '../lib/ai';
import { CheckIcon, CopyIcon, RefreshIcon, SendIcon, SparklesIcon, XIcon } from './Icons';
import { AiAvatar } from './Avatar';

export interface AiSeed {
  id: number;
  question: string;
}

interface AiPanelProps {
  open: boolean;
  title: string;
  transcript: string;
  seed: AiSeed | null;
  onClose: () => void;
  onSendToChat: (text: string) => Promise<void> | void;
}

type ActionKind = 'summarize' | 'reply' | 'translate' | 'keypoints' | 'ask';

const QUICK_ACTIONS: { kind: ActionKind; label: string }[] = [
  { kind: 'summarize', label: 'Summarize chat' },
  { kind: 'reply', label: 'Write a reply' },
  { kind: 'keypoints', label: 'Key points' },
];

function buildPrompt(kind: ActionKind, transcript: string, question: string, language: string): string {
  switch (kind) {
    case 'summarize':
      return `Summarize this conversation in 3 to 5 short bullet points. Focus on decisions and next steps.\n\nConversation:\n${transcript}`;
    case 'keypoints':
      return `List the key points and any open questions from this conversation as short bullets.\n\nConversation:\n${transcript}`;
    case 'reply':
      return `Write one short, natural reply that "Me" can send next in this conversation. Match the tone. Output only the reply text, with no quotes.\n\nConversation:\n${transcript}`;
    case 'translate':
      return `Translate the last message in this conversation into ${language}. Output only the translation, with no quotes.\n\nConversation:\n${transcript}`;
    default:
      return `Answer this question using the conversation below when it helps.\n\nQuestion: ${question}\n\nConversation:\n${transcript || '(no messages yet)'}`;
  }
}

export function AiPanel({ open, title, transcript, seed, onClose, onSendToChat }: AiPanelProps) {
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState('English');
  const [answer, setAnswer] = useState('');
  const [answerTitle, setAnswerTitle] = useState('Answer');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const lastSeed = useRef<number | null>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  const needsConversation: ActionKind[] = ['summarize', 'reply', 'translate', 'keypoints'];

  async function run(kind: ActionKind, question = '') {
    if (busy) return;
    setError(null);
    setCopied(false);
    setSent(false);
    if (needsConversation.includes(kind) && !transcript.trim()) {
      setAnswer('');
      setError('Send a few messages in this chat first. Then I can help with them.');
      return;
    }
    setBusy(true);
    const label =
      kind === 'summarize'
        ? 'Summary'
        : kind === 'reply'
          ? 'Suggested reply'
          : kind === 'translate'
            ? `Translation (${language})`
            : kind === 'keypoints'
              ? 'Key points'
              : 'Answer';
    setAnswerTitle(label);
    try {
      const text = await askAi([{ role: 'user', content: buildPrompt(kind, transcript, question, language) }]);
      setAnswer(text);
      window.setTimeout(() => answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
    } catch (err) {
      setAnswer('');
      setError(err instanceof Error ? err.message : 'The assistant is busy. Try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (open && seed && seed.id !== lastSeed.current) {
      lastSeed.current = seed.id;
      void run('ask', seed.question);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seed]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    setInput('');
    void run('ask', question);
  }

  async function copyAnswer() {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Could not copy. Select the text and copy it.');
    }
  }

  async function sendToChat() {
    if (!answer || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSendToChat(answer);
      setSent(true);
      window.setTimeout(() => setSent(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send this message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="glass ai-panel"
          aria-label={`AI helper for ${title}`}
          initial={{ x: '104%', opacity: 0.6 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '104%', opacity: 0.4 }}
          transition={{ type: 'spring', stiffness: 280, damping: 32 }}
        >
          <header className="ai-panel-head">
            <div className="ai-panel-title">
              <AiAvatar size="sm" />
              <div>
                <strong>Pulse AI</strong>
                <span>{title}</span>
              </div>
            </div>
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close AI helper">
              <XIcon size={19} />
            </button>
          </header>

          <div className="ai-panel-body">
            <div className="ai-quick">
              {QUICK_ACTIONS.map((action) => (
                <motion.button
                  key={action.kind}
                  type="button"
                  className="chip"
                  onClick={() => void run(action.kind)}
                  disabled={busy}
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.95 }}
                >
                  {action.label}
                </motion.button>
              ))}
            </div>

            <div className="ai-translate-row">
              <label htmlFor="ai-language">Translate last message to</label>
              <div className="ai-translate-controls">
                <select id="ai-language" value={language} onChange={(event) => setLanguage(event.target.value)}>
                  {TRANSLATE_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
                <motion.button
                  type="button"
                  className="chip chip-accent"
                  onClick={() => void run('translate')}
                  disabled={busy}
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.95 }}
                >
                  Translate
                </motion.button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {busy && (
                <motion.div
                  key="busy"
                  className="ai-answer glass-inset"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                >
                  <span className="ai-thinking">
                    <SparklesIcon size={16} /> Thinking
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                  </span>
                </motion.div>
              )}
              {!busy && answer && (
                <motion.div
                  key="answer"
                  ref={answerRef}
                  className="ai-answer glass-inset"
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 24 }}
                >
                  <span className="ai-answer-label">{answerTitle}</span>
                  <p className="ai-answer-text">{answer}</p>
                  <div className="ai-answer-actions">
                    <button type="button" className="mini-btn" onClick={() => void copyAnswer()}>
                      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <motion.button
                      type="button"
                      className="mini-btn mini-btn-accent"
                      onClick={() => void sendToChat()}
                      disabled={sending}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      {sent ? <CheckIcon size={14} /> : <SendIcon size={14} />}
                      {sending ? 'Sending…' : sent ? 'Sent' : 'Send to chat'}
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {!busy && !answer && !error && (
              <div className="ai-panel-hint">
                <SparklesIcon size={18} />
                <p>Ask a question about this chat. Or pick a quick action above.</p>
              </div>
            )}

            {error && (
              <motion.p
                className="form-error ai-error"
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
              >
                {error}
                {answer === '' && !busy && (
                  <button type="button" className="link-button" onClick={() => void run('ask', input || 'Help me with this chat.')}>
                    <RefreshIcon size={13} /> Try again
                  </button>
                )}
              </motion.p>
            )}
          </div>

          <form className="ai-panel-form" onSubmit={submit}>
            <input
              type="text"
              placeholder="Ask Pulse AI…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={1000}
              aria-label="Ask the AI helper"
            />
            <motion.button
              type="submit"
              className="btn btn-primary btn-icon"
              disabled={busy || !input.trim()}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              aria-label="Ask"
            >
              <SendIcon size={17} />
            </motion.button>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
