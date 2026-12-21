import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { errorText, fetchMyProfile, getInbox, listChannels, listGroups, openDirectChat } from './lib/api';
import type { ActiveChat, ActiveChatSeed, GroupItem, InboxItem, Profile } from './lib/types';
import { AiChatView } from './components/AiChatView';
import { AiAvatar } from './components/Avatar';
import { AuthScreen } from './components/AuthScreen';
import { ChatView } from './components/ChatView';
import { CommunitiesScreen } from './components/CommunitiesScreen';
import { StatusScreen } from './components/StatusScreen';
import { BrandMark, ChatIcon, SparklesIcon, UserIcon } from './components/Icons';
import { Onboarding } from './components/Onboarding';
import { ProfileModal } from './components/ProfileModal';
import { Sidebar } from './components/Sidebar';

function Splash() {
  return (
    <div className="splash">
      <div className="aurora aurora-one" aria-hidden="true" />
      <div className="aurora aurora-two" aria-hidden="true" />
      <motion.div
        className="splash-inner"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 140, damping: 16 }}
      >
        <motion.div animate={{ rotate: [0, 4, -4, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}>
          <BrandMark size={52} />
        </motion.div>
        <span>Opening Apex…</span>
      </motion.div>
    </div>
  );
}

function EmptyChat({ onOpenAi }: { onOpenAi: () => void }) {
  return (
    <motion.section
      className="chat-panel glass empty-chat-panel"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="empty-chat">
        <motion.div
          className="empty-orb"
          animate={{ y: [0, -10, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <ChatIcon size={34} />
        </motion.div>
        <h2>
          Your chats live <span className="gradient-text">here.</span>
        </h2>
        <p>Pick a conversation from the list, or search a username to start a new one.</p>
        <motion.button
          type="button"
          className="btn btn-ai"
          onClick={onOpenAi}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
        >
          <SparklesIcon size={16} /> Ask the AI Assistant
        </motion.button>
      </div>
    </motion.section>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileAttempt, setProfileAttempt] = useState(0);

  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [channels, setChannels] = useState<GroupItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [active, setActive] = useState<ActiveChat | null>(null);
  const [activeTab, setActiveTab] = useState<'chats' | 'status' | 'communities' | 'profile'>('chats');
  const [panelSeed, setPanelSeed] = useState<ActiveChatSeed | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());

  const inboxTimer = useRef<number | null>(null);
  const inboxRequest = useRef(0);

  // ---- Session ----
  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setSessionReady(true);
      })
      .catch(() => {
        if (!mounted) return;
        setSessionReady(true);
      });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setSessionReady(true);
      if (!nextSession) {
        setProfile(null);
        setProfileReady(true);
        setInbox([]);
        setActive(null);
        setProfileOpen(false);
      }
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // ---- Profile after sign in ----
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileReady(true);
      return;
    }
    let cancelled = false;
    setProfileReady(false);
    setProfileError(null);
    fetchMyProfile(userId)
      .then((found) => {
        if (cancelled) return;
        setProfile(found);
        setProfileReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setProfileError(errorText(err));
        setProfileReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, profileAttempt]);

  // ---- Presence ----
  useEffect(() => {
    if (!profile) return;
    const channel = supabase.channel('apex-presence', { config: { presence: { key: profile.id } } });
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      setOnlineIds(new Set(Object.keys(state)));
    });
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ online_at: new Date().toISOString() }).catch(() => undefined);
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile]);

  // ---- Inbox ----
  const refreshInbox = useCallback(async () => {
    if (!profile) return;
    const id = ++inboxRequest.current;
    try {
      const list = await getInbox();
      if (inboxRequest.current !== id) return;
      setInbox(list);
      setInboxError(null);
      setInboxLoading(false);
    } catch (err) {
      if (inboxRequest.current !== id) return;
      setInboxError(errorText(err) || 'Could not load your chats.');
      setInboxLoading(false);
    }
  }, [profile]);

  const scheduleInboxRefresh = useCallback(() => {
    if (inboxTimer.current) window.clearTimeout(inboxTimer.current);
    inboxTimer.current = window.setTimeout(() => {
      inboxTimer.current = null;
      void refreshInbox();
      void refreshGroups();
      void refreshChannels();
    }, 220);
  }, [refreshInbox]);

  const refreshGroups = useCallback(async () => {
    if (!profile) return;
    try {
      setGroups(await listGroups());
    } catch {
      // ignore
    }
  }, [profile]);

  const refreshChannels = useCallback(async () => {
    if (!profile) return;
    try {
      setChannels(await listChannels());
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    setInboxLoading(true);
    void refreshInbox();
    void refreshGroups();
    void refreshChannels();

    const channel = supabase
      .channel(`inbox:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, scheduleInboxRefresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, scheduleInboxRefresh)
      .subscribe();

    return () => {
      if (inboxTimer.current) window.clearTimeout(inboxTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [profile, refreshInbox, scheduleInboxRefresh]);

  // Keep the open chat's read state fresh when the inbox updates.
  const activeDm = active?.kind === 'dm' ? inbox.find((item) => item.conversationId === active.conversationId) ?? null : null;

  // If the open DM disappears from the inbox (for example, after a sign-out), close it.
  useEffect(() => {
    if (active?.kind === 'dm' && !inboxLoading && !inboxError && !activeDm) {
      const timer = window.setTimeout(() => void refreshInbox(), 300);
      return () => window.clearTimeout(timer);
    }
  }, [active, activeDm, inboxLoading, inboxError, refreshInbox]);

  const openChat = useCallback((item: InboxItem) => {
    setActive({ kind: 'dm', conversationId: item.conversationId });
    setActiveTab('chats');
  }, []);

  const openGroup = useCallback((item: GroupItem) => {
    setActive({ kind: item.kind === 'channel' ? 'channel' : 'group', conversationId: item.conversationId, title: item.title });
    setActiveTab('chats');
  }, []);

  const startChat = useCallback(
    async (otherUserId: string) => {
      const conversationId = await openDirectChat(otherUserId);
      await refreshInbox();
      setActive({ kind: 'dm', conversationId });
    },
    [refreshInbox],
  );

  const handleBack = useCallback(() => {
    setActive(null);
    scheduleInboxRefresh();
  }, [scheduleInboxRefresh]);

  async function signOut() {
    setProfileOpen(false);
    setActive(null);
    await supabase.auth.signOut().catch(() => undefined);
  }

  const handleProfileSaved = useCallback(
    (updated: Profile) => {
      setProfile(updated);
      scheduleInboxRefresh();
    },
    [scheduleInboxRefresh],
  );

  // ---- Render ----
  if (!sessionReady) return <Splash />;
  if (!session) return <AuthScreen />;
  if (!profileReady) return <Splash />;

  if (!profile) {
    if (profileError) {
      return (
        <div className="auth-screen">
          <div className="aurora aurora-one" aria-hidden="true" />
          <div className="glass onboarding-card error-card">
            <h1>Could not open your profile</h1>
            <p className="onboarding-sub">{profileError}</p>
            <p className="onboarding-sub">
              If this is a new project, make sure the database setup file has been run in Supabase.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={() => setProfileAttempt((n) => n + 1)}>
                Try again
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <Onboarding user={session.user} onDone={(created) => setProfile(created)} onSignOut={() => void signOut()} />;
  }

  const aiActive = active?.kind === 'ai';
  const showChat = active !== null;

  return (
    <div className="app-shell">
      <div className="aurora aurora-one" aria-hidden="true" />
      <div className="aurora aurora-two" aria-hidden="true" />
      <div className={`sidebar-wrap ${showChat ? 'has-chat' : ''}`}>
        <Sidebar
          profile={profile}
          inbox={inbox}
          inboxLoading={inboxLoading}
          inboxError={inboxError}
          activeConversationId={active?.kind === 'dm' ? active.conversationId : null}
          aiActive={aiActive}
          onOpenChat={openChat}
          onOpenAi={() => setActive({ kind: 'ai' })}
          onStartChat={startChat}
          onOpenProfile={() => setProfileOpen(true)}
          onSignOut={() => void signOut()}
          onRetryInbox={() => {
            setInboxLoading(true);
            void refreshInbox();
          }}
        />
      </div>

      <main className={`chat-wrap ${showChat ? 'has-chat' : ''}`}>
        <AnimatePresence mode="wait" initial={false}>
          {active?.kind === 'dm' && activeDm ? (
            <ChatView
              key={activeDm.conversationId}
              me={profile}
              conversationId={activeDm.conversationId}
              other={activeDm.other}
              initialOtherLastRead={activeDm.otherLastReadAt}
              initialOtherLastDelivered={activeDm.otherLastDeliveredAt}
              otherOnline={onlineIds.has(activeDm.other.id)}
              panelSeed={panelSeed}
              onPanelSeedUsed={() => setPanelSeed(null)}
              onBack={handleBack}
              onInboxRefresh={scheduleInboxRefresh}
            />
          ) : active?.kind === 'dm' ? (
            <motion.section
              key="loading-chat"
              className="chat-panel glass empty-chat-panel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="chat-loading">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            </motion.section>
          ) : (active?.kind === 'group' || active?.kind === 'channel') ? (
            <ChatView
              key={active.conversationId}
              me={profile}
              conversationId={active.conversationId}
              other={{
                id: active.conversationId,
                username: active.title,
                displayName: active.title,
                avatarPath: null,
                avatarUrl: null,
              }}
              initialOtherLastRead={0}
              panelSeed={panelSeed}
              onPanelSeedUsed={() => setPanelSeed(null)}
              onBack={handleBack}
              onInboxRefresh={scheduleInboxRefresh}
            />
          ) : aiActive ? (
            <AiChatView key="ai" me={profile} onBack={handleBack} />
          ) : activeTab === 'status' ? (
            <StatusScreen key="status" me={profile} />
          ) : activeTab === 'communities' ? (
            <CommunitiesScreen key="communities" me={profile} onOpenGroup={openGroup} />
          ) : (
            <EmptyChat key="empty" onOpenAi={() => setActive({ kind: 'ai' })} />
          )}
        </AnimatePresence>
      </main>

      {!showChat && (
        <nav className="glass bottom-nav" aria-label="Main navigation">
          <button
            type="button"
            className={activeTab === 'chats' ? 'active' : ''}
            onClick={() => { setActive(null); setActiveTab('chats'); }}
            aria-label="Chats"
          >
            <ChatIcon size={20} />
            <span>Chats</span>
          </button>
          <button
            type="button"
            className={activeTab === 'status' ? 'active' : ''}
            onClick={() => { setActive(null); setActiveTab('status'); }}
            aria-label="Status"
          >
            <SparklesIcon size={20} />
            <span>Status</span>
          </button>
          <button
            type="button"
            className={activeTab === 'communities' ? 'active' : ''}
            onClick={() => { setActive(null); setActiveTab('communities'); }}
            aria-label="Communities"
          >
            <UserIcon size={20} />
            <span>Communities</span>
          </button>
          <button type="button" onClick={() => setProfileOpen(true)} aria-label="Profile">
            <UserIcon size={20} />
            <span>Profile</span>
          </button>
        </nav>
      )}

      <AnimatePresence>
        {profileOpen && (
          <ProfileModal
            key="profile"
            profile={profile}
            email={session.user.email ?? ''}
            onSaved={handleProfileSaved}
            onClose={() => setProfileOpen(false)}
            onSignOut={() => void signOut()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
