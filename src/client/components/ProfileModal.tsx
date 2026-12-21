import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { AVATAR_ACCEPT, LIMITS, USERNAME_HINT, USERNAME_RE } from '../../shared';
import { deleteAvatar, errorText, updateProfile, uploadAvatar } from '../lib/api';
import type { Profile } from '../lib/types';
import { Avatar } from './Avatar';
import { CameraIcon, LogOutIcon, XIcon } from './Icons';
import { Overlay } from './Overlay';

interface ProfileModalProps {
  profile: Profile;
  email: string;
  onSaved: (profile: Profile) => void;
  onClose: () => void;
  onSignOut: () => void;
}

export function ProfileModal({ profile, email, onSaved, onClose, onSignOut }: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(profile.avatarUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const previewUser = {
    username: username || profile.username,
    displayName: displayName || profile.displayName,
    avatarUrl: preview,
  };

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError(null);
    setSaved(false);
    if (!AVATAR_ACCEPT.split(',').includes(picked.type)) {
      setError('Use a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (picked.size > LIMITS.avatarBytes) {
      setError('That photo is too large. The limit is 5 MB.');
      return;
    }
    setFile(picked);
    setPreview(URL.createObjectURL(picked));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setSaved(false);
    const clean = username.trim().toLowerCase();
    if (!USERNAME_RE.test(clean)) {
      setError(USERNAME_HINT);
      return;
    }
    const name = displayName.trim().slice(0, LIMITS.displayNameMax);
    if (!name) {
      setError('Add a display name.');
      return;
    }
    setBusy(true);
    try {
      let avatarPath = profile.avatarPath;
      const oldPath = profile.avatarPath;
      if (file) {
        avatarPath = await uploadAvatar(profile.id, file);
        if (oldPath && oldPath !== avatarPath) void deleteAvatar(oldPath);
      }
      const updated = await updateProfile(profile.id, { username: clean, displayName: name, avatarPath });
      setFile(null);
      setSaved(true);
      onSaved(updated);
    } catch (err) {
      const text = errorText(err);
      if (text.includes('profiles_username_key') || text.includes('duplicate key')) {
        setError('That username is taken. Pick another one.');
      } else {
        setError(text);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Overlay onClose={onClose} label="Your profile">
      <motion.div
        className="glass profile-card"
        initial={{ opacity: 0, y: 26, scale: 0.95, rotateX: -6 }}
        animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
        exit={{ opacity: 0, y: 18, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 190, damping: 20 }}
      >
        <header className="modal-head">
          <div>
            <h2>Your profile</h2>
            <p>{email}</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close profile">
            <XIcon size={19} />
          </button>
        </header>

        <form onSubmit={submit} className="auth-form">
          <div className="onboarding-avatar-row">
            <motion.button
              type="button"
              className="onboarding-avatar"
              onClick={() => fileRef.current?.click()}
              whileHover={{ scale: 1.04, rotate: -1.5 }}
              whileTap={{ scale: 0.96 }}
              aria-label="Change profile photo"
            >
              <Avatar user={previewUser} size="xl" ring />
              <span className="onboarding-camera">
                <CameraIcon size={16} />
              </span>
            </motion.button>
            <div>
              <strong>Profile photo</strong>
              <span>Tap the photo to change it. Up to 5 MB.</span>
              <button type="button" className="link-button" onClick={() => fileRef.current?.click()}>
                {file ? 'Choose another' : 'Change photo'}
              </button>
            </div>
            <input ref={fileRef} type="file" accept={AVATAR_ACCEPT} hidden onChange={pickFile} />
          </div>

          <label className="field">
            <span>Display name</span>
            <input
              type="text"
              value={displayName}
              maxLength={LIMITS.displayNameMax}
              onChange={(event) => {
                setDisplayName(event.target.value);
                setSaved(false);
              }}
              required
            />
          </label>
          <label className="field">
            <span>Username</span>
            <div className="input-prefix">
              <span>@</span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                maxLength={LIMITS.usernameMax}
                onChange={(event) => {
                  setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                  setSaved(false);
                }}
                required
              />
            </div>
            <small>{USERNAME_HINT}</small>
          </label>

          {error && (
            <motion.p className="form-error" role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
              {error}
            </motion.p>
          )}
          {saved && (
            <motion.p className="form-notice" role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
              Profile saved.
            </motion.p>
          )}

          <div className="modal-actions">
            <motion.button
              type="submit"
              className="btn btn-primary"
              disabled={busy}
              whileHover={{ scale: busy ? 1 : 1.02 }}
              whileTap={{ scale: busy ? 1 : 0.97 }}
            >
              {busy ? 'Saving…' : 'Save changes'}
            </motion.button>
            <button type="button" className="btn btn-ghost" onClick={onSignOut}>
              <LogOutIcon size={16} /> Sign out
            </button>
          </div>
        </form>
      </motion.div>
    </Overlay>
  );
}
