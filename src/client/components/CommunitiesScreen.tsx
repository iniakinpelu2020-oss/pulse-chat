import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { errorText, listGroups, listChannels, createGroup, createChannel, searchProfiles } from '../lib/api';
import type { GroupItem, Profile } from '../lib/types';
import { Avatar } from './Avatar';
import { UserIcon, XIcon } from './Icons';

// ensure icons exist; PlusIcon maybe not. We'll use text plus.

interface Props {
  me: Profile;
  onOpenGroup: (item: GroupItem) => void;
}

export function CommunitiesScreen({ me, onOpenGroup }: Props) {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [channels, setChannels] = useState<GroupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [selected, setSelected] = useState<Profile[]>([]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [g, c] = await Promise.all([listGroups(), listChannels()]);
      setGroups(g);
      setChannels(c);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = window.setTimeout(async () => {
      try {
        const found = await searchProfiles(query.trim(), me.id);
        setResults(found.filter((p) => !selected.some((s) => s.id === p.id)));
      } catch {
        setResults([]);
      }
    }, 200);
    return () => window.clearTimeout(t);
  }, [query, me.id, selected]);

  async function submitGroup() {
    if (!title.trim()) return;
    try {
      await createGroup(title.trim(), selected.map((p) => p.id));
      setTitle('');
      setSelected([]);
      setCreatingGroup(false);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function submitChannel() {
    if (!title.trim()) return;
    try {
      await createChannel(title.trim());
      setTitle('');
      setCreatingChannel(false);
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  function toggleUser(u: Profile) {
    setSelected((list) => (list.some((x) => x.id === u.id) ? list.filter((x) => x.id !== u.id) : [...list, u]));
  }

  return (
    <section className="chat-panel glass empty-chat-panel" style={{ overflow: 'auto' }}>
      <div style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Communities</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setCreatingGroup(true)}>＋ Group</button>
            <button type="button" className="btn btn-primary" onClick={() => setCreatingChannel(true)}>＋ Channel</button>
          </div>
        </div>
        {error && <p className="inline-error">{error}</p>}
        {loading && <p>Loading…</p>}

        <div className="section-label"><span>Groups</span></div>
        <AnimatePresence initial={false}>
          {groups.map((g) => (
            <motion.button key={g.conversationId} type="button" className="inbox-row" onClick={() => onOpenGroup(g)}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} whileHover={{ x: 3 }}>
              <Avatar user={{ username: g.title, displayName: g.title, avatarUrl: g.avatarUrl }} size="md" />
              <span className="row-meta">
                <span className="row-title"><strong>{g.title}</strong></span>
                <span className="row-preview">{g.lastMessage ? g.lastMessage.body : `${g.memberCount} members`}</span>
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
        {!loading && groups.length === 0 && <p className="empty-hint">No groups yet.</p>}

        <div className="section-label" style={{ marginTop: 12 }}><span>Channels</span></div>
        <AnimatePresence initial={false}>
          {channels.map((c) => (
            <motion.button key={c.conversationId} type="button" className="inbox-row" onClick={() => onOpenGroup(c)}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} whileHover={{ x: 3 }}>
              <Avatar user={{ username: c.title, displayName: c.title, avatarUrl: c.avatarUrl }} size="md" />
              <span className="row-meta">
                <span className="row-title"><strong>{c.title}</strong> <span className="pin-tag">Channel</span></span>
                <span className="row-preview">{c.lastMessage ? c.lastMessage.body : `${c.memberCount} subscribers`}</span>
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
        {!loading && channels.length === 0 && <p className="empty-hint">No channels yet.</p>}
      </div>

      <AnimatePresence>
        {creatingGroup && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="glass modal-card" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}>
              <h3>New group</h3>
              <input className="search-box" style={{ width: '100%' }} placeholder="Group name" value={title} onChange={(e) => setTitle(e.target.value)} />
              <div className="search-box" style={{ marginTop: 8 }}>
                <input placeholder="Search people…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              {selected.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {selected.map((u) => (
                    <button key={u.id} type="button" className="chip" onClick={() => toggleUser(u)}>{u.displayName} ✕</button>
                  ))}
                </div>
              )}
              <div style={{ maxHeight: 160, overflow: 'auto', marginTop: 8 }}>
                {results.map((u) => (
                  <button key={u.id} type="button" className="person-row" onClick={() => { toggleUser(u); setQuery(''); }}>
                    <Avatar user={u} size="sm" />
                    <span className="person-meta"><strong>{u.displayName}</strong><span>@{u.username}</span></span>
                  </button>
                ))}
              </div>
              <div className="modal-actions" style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-ghost" onClick={() => { setCreatingGroup(false); setTitle(''); setSelected([]); }}>Cancel</button>
                <button type="button" className="btn btn-primary" onClick={() => void submitGroup()}>Create</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {creatingChannel && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="glass modal-card" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}>
              <h3>New channel</h3>
              <input className="search-box" style={{ width: '100%' }} placeholder="Channel name" value={title} onChange={(e) => setTitle(e.target.value)} />
              <div className="modal-actions" style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-ghost" onClick={() => { setCreatingChannel(false); setTitle(''); }}>Cancel</button>
                <button type="button" className="btn btn-primary" onClick={() => void submitChannel()}>Create</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}