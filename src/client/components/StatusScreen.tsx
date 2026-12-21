import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MEDIA_ACCEPT, IMAGE_MIME, VIDEO_MIME, LIMITS } from '../../shared';
import { errorText, listStatuses, createStatus, uploadStatusMedia, deleteStatus } from '../lib/api';
import type { Profile, StatusItem } from '../lib/types';
import { Avatar } from './Avatar';
import { CameraIcon, TrashIcon, XIcon } from './Icons';

// ensure PlusIcon exists? check Icons; no PlusIcon. Use Sparkles? Let's add inline plus via text. We'll use '＋'.

interface Props {
  me: Profile;
}

export function StatusScreen({ me }: Props) {
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setStatuses(await listStatuses());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!f) return;
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  }

  async function submit() {
    if (!text.trim() && !file) return;
    setUploading(true);
    try {
      let mediaPath: string | null = null;
      let mediaType: string | null = null;
      let kind: 'text' | 'image' | 'video' = 'text';
      if (file) {
        const isImage = (IMAGE_MIME as readonly string[]).includes(file.type);
        const isVideo = (VIDEO_MIME as readonly string[]).includes(file.type);
        if (!isImage && !isVideo) throw new Error('Unsupported file type.');
        kind = isImage ? 'image' : 'video';
        mediaType = file.type;
        mediaPath = await uploadStatusMedia(me.id, file);
      }
      const created = await createStatus({ userId: me.id, kind, body: text.trim(), mediaPath, mediaType });
      setStatuses((list) => [created, ...list]);
      setCreating(false);
      setText('');
      setFile(null);
      setPreviewUrl(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  }

  async function remove(id: string) {
    try {
      await deleteStatus(id);
      setStatuses((list) => list.filter((s) => s.id !== id));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section className="chat-panel glass empty-chat-panel" style={{ overflow: 'auto' }}>
      <div style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Status</h2>
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            ＋ New
          </button>
        </div>
        {error && <p className="inline-error">{error}</p>}
        {loading && <p>Loading…</p>}
        <AnimatePresence initial={false}>
          {statuses.map((s) => (
            <motion.div key={s.id} className="glass-inset" style={{ padding: 12, marginBottom: 10, borderRadius: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Avatar user={{ username: '', displayName: '', avatarUrl: null }} size="sm" />
                <span style={{ fontSize: 12, opacity: 0.7 }}>{new Date(s.createdAt).toLocaleString()}</span>
                {s.userId === me.id && (
                  <button type="button" className="icon-button" onClick={() => void remove(s.id)} aria-label="Delete status">
                    <TrashIcon size={16} />
                  </button>
                )}
              </div>
              {s.body && <p style={{ margin: '4px 0' }}>{s.body}</p>}
              {s.mediaUrl && s.kind === 'image' && (
                <img src={s.mediaUrl} alt="status" style={{ maxWidth: '100%', borderRadius: 8 }} />
              )}
              {s.mediaUrl && s.kind === 'video' && (
                <video src={s.mediaUrl} controls style={{ maxWidth: '100%', borderRadius: 8 }} />
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {!loading && statuses.length === 0 && <p className="empty-hint">No statuses yet. Share one!</p>}
      </div>

      <AnimatePresence>
        {creating && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="glass modal-card" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}>
              <h3>New status</h3>
              <textarea
                className="composer-input"
                placeholder="Write something…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                maxLength={500}
                style={{ width: '100%' }}
              />
              <input ref={fileRef} type="file" accept={MEDIA_ACCEPT} hidden onChange={onPick} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
                  <CameraIcon size={16} /> Media
                </button>
                {previewUrl && (
                  <button type="button" className="btn btn-ghost" onClick={() => { setFile(null); setPreviewUrl(null); }}>
                    <XIcon size={16} /> Remove
                  </button>
                )}
              </div>
              {previewUrl && <img src={previewUrl} alt="preview" style={{ maxWidth: '100%', marginTop: 8, borderRadius: 8 }} />}
              <div className="modal-actions" style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)} disabled={uploading}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={uploading || (!text.trim() && !file)}>
                  {uploading ? 'Posting…' : 'Post'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}