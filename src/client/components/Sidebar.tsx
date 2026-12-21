import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LIMITS } from '../../shared';
import { errorText, searchProfiles } from '../lib/api';
import { firstName, formatInboxTime, inboxPreview } from '../lib/format';
import type { InboxItem, Profile } from '../lib/types';
import { AiAvatar, Avatar } from './Avatar';
import { BrandMark, LogOutIcon, SearchIcon, SparklesIcon, XIcon } from './Icons';

interface SidebarProps {
  profile: Profile;
  inbox: InboxItem[];
  inboxLoading: boolean;
  inboxError: string | null;
  activeConversationId: string | null;
  aiActive: boolean;
  onOpenChat: (item: InboxItem) => void;
  onOpenAi: () => void;
  onStartChat: (otherUserId: string) => Promise<void>;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onRetryInbox: () => void;
}

export function Sidebar({
  profile,
  inbox,
  inboxLoading,
  inboxError,
  activeConversationId,
  aiActive,
  onOpenChat,
  onOpenAi,
  onStartChat,
  onOpenProfile,
  onSignOut,
  onRetryInbox,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const requestId = useRef(0);

  const trimmed = query.trim();
  const searchingMode = trimmed.length > 0;

  useEffect(() => {
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const id = ++requestId.current;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchProfiles(trimmed, profile.id);
        if (requestId.current !== id) return;
        setResults(found);
      } catch (err) {
        if (requestId.current !== id) return;
        setSearchError(errorText(err));
        setResults([]);
      } finally {
        if (requestId.current === id) setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [trimmed, profile.id]);

  const totalUnread = useMemo(() => inbox.reduce((sum, item) => sum + item.unreadCount, 0), [inbox]);

  async function startChat(userId: string) {
    if (openingId) return;
    setOpeningId(userId);
    try {
      await onStartChat(userId);
      setQuery('');
    } catch (err) {
      setSearchError(errorText(err));
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <aside className="sidebar glass">
      <header className="sidebar-head">
        <div className="brand-row">
          <BrandMark size={34} />
          <div className="brand-text">
          <strong>Pulse</strong>
            <span>{totalUnread > 0 ? `${totalUnread} unread` : 'All caught up'}</span>
          </div>
        </div>
        <motion.button
          type="button"
          className="profile-chip"
          onClick={onOpenProfile}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          aria-label="Open your profile"
        >
          <Avatar user={profile} size="sm" ring />
        </motion.button>
      </header>

      <div className="search-box">
        <SearchIcon size={17} />
        <input
          type="search"
          placeholder="Search username…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search people by username"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
            <XIcon size={15} />
          </button>
        )}
      </div>

      <div className="sidebar-scroll">
        <AnimatePresence mode="wait" initial={false}>
          {searchingMode ? (
            <motion.div
              key="search"
              className="search-panel"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
            >
              <div className="section-label">
                <span>People</span>
                {searching && <span className="label-hint">Searching…</span>}
              </div>
              {searchError && <p className="inline-error">{searchError}</p>}
              {!searching && !searchError && results.length === 0 && (
                <div className="empty-hint">
                  <strong>No one found</strong>
                  <span>Usernames use lowercase letters, numbers, or underscores.</span>
                </div>
              )}
              <AnimatePresence initial={false}>
                {results.map((user, index) => (
                  <motion.button
                    key={user.id}
                    type="button"
                    className="person-row"
                    onClick={() => startChat(user.id)}
                    disabled={openingId !== null}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ delay: index * 0.035, type: 'spring', stiffness: 150, damping: 18 }}
                    whileHover={{ x: 3 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Avatar user={user} size="md" />
                    <span className="person-meta">
                      <strong>{user.displayName}</strong>
                      <span>@{user.username}</span>
                    </span>
                    <span className="person-cta">{openingId === user.id ? 'Opening…' : 'Chat'}</span>
                  </motion.button>
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <motion.div
              key="inbox"
              className="inbox-panel"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
            >
              <motion.button
                type="button"
                className={`ai-pinned ${aiActive ? 'active' : ''}`}
                onClick={onOpenAi}
                whileHover={{ scale: 1.012 }}
                whileTap={{ scale: 0.985 }}
              >
                <AiAvatar size="md" />
                <span className="row-meta">
                  <span className="row-title">
                    <strong>AI Assistant</strong>
                    <span className="pin-tag">
                      <SparklesIcon size={11} /> Pinned
                    </span>
                  </span>
                  <span className="row-preview">Ask anything, summarize, or translate</span>
                </span>
              </motion.button>

              <div className="section-label">
                <span>Chats</span>
                {inbox.length > 0 && <span className="label-hint">{inbox.length}</span>}
              </div>

              {inboxError && (
                <div className="inline-error inbox-error">
                  <span>{inboxError}</span>
                  <button type="button" className="link-button" onClick={onRetryInbox}>
                    Try again
                  </button>
                </div>
              )}

              {inboxLoading && inbox.length === 0 && (
                <div className="skeleton-list" aria-label="Loading chats">
                  {[0, 1, 2].map((i) => (
                    <div className="skeleton-row" key={i}>
                      <span className="skeleton skeleton-avatar" />
                      <span className="skeleton-lines">
                        <span className="skeleton skeleton-line" />
                        <span className="skeleton skeleton-line short" />
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {!inboxLoading && !inboxError && inbox.length === 0 && (
                <div className="empty-hint inbox-empty">
                  <strong>No chats yet</strong>
                  <span>Search a username above to start your first chat.</span>
                </div>
              )}

              <AnimatePresence initial={false}>
                {inbox.map((item, index) => {
                  const active = item.conversationId === activeConversationId;
                  return (
                    <motion.button
                      key={item.conversationId}
                      type="button"
                      layout
                      className={`inbox-row ${active ? 'active' : ''} ${item.unreadCount > 0 ? 'unread' : ''}`}
                      onClick={() => onOpenChat(item)}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ delay: Math.min(index, 6) * 0.035, type: 'spring', stiffness: 160, damping: 20 }}
                      whileHover={{ x: 3 }}
                      whileTap={{ scale: 0.985 }}
                    >
                      <Avatar user={item.other} size="md" />
                      <span className="row-meta">
                        <span className="row-title">
                          <strong>{item.other.displayName}</strong>
                          {item.lastMessage && <time>{formatInboxTime(item.lastMessage.createdAt)}</time>}
                        </span>
                        <span className="row-preview-row">
                          <span className="row-preview">{inboxPreview(item.lastMessage, profile.id)}</span>
                          {item.unreadCount > 0 && (
                            <motion.span
                              className="unread-badge"
                              initial={{ scale: 0.4 }}
                              animate={{ scale: 1 }}
                              transition={{ type: 'spring', stiffness: 420, damping: 16 }}
                            >
                              {item.unreadCount > 99 ? '99+' : item.unreadCount}
                            </motion.span>
                          )}
                        </span>
                      </span>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <footer className="sidebar-foot">
        <button type="button" className="self-row" onClick={onOpenProfile}>
          <Avatar user={profile} size="sm" />
          <span>
            <strong>{firstName(profile.displayName)}</strong>
            <span>@{profile.username}</span>
          </span>
        </button>
        <button type="button" className="icon-button" onClick={onSignOut} aria-label="Sign out" title="Sign out">
          <LogOutIcon size={18} />
        </button>
      </footer>
      <span className="sr-only">{LIMITS.messagesPageSize} messages load at a time.</span>
    </aside>
  );
}
