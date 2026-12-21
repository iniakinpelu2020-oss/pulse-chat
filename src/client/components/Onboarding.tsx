import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'motion/react';
import type { User } from '@supabase/supabase-js';
import { AVATAR_ACCEPT, LIMITS, USERNAME_HINT, USERNAME_RE } from '../../shared';
import { createProfile, errorText, uploadAvatar } from '../lib/api';
import type { Profile } from '../lib/types';
import { Avatar } from './Avatar';
import { BrandMark, CameraIcon, LogOutIcon } from './Icons';

interface OnboardingProps {
  user: User;
  onDone: (profile: Profile) => void;
  onSignOut: () => void;
}

export function Onboarding({ user, onDone, onSignOut }: OnboardingProps) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError(null);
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
    const clean = username.trim().toLowerCase();
    if (!USERNAME_RE.test(clean)) {
      setError(USERNAME_HINT);
      return;
    }
    const name = displayName.trim().slice(0, LIMITS.displayNameMax) || clean;
    setBusy(true);
    try {
      let avatarPath: string | null = null;
      if (file) avatarPath = await uploadAvatar(user.id, file);
      const profile = await createProfile({ id: user.id, username: clean, displayName: name, avatarPath });
      onDone(profile);
    } catch (err) {
      const text = errorText(err);
      if (text.includes('profiles_username_key') || text.includes('duplicate key')) {
        setError('That username is taken. Pick another one.');
      } else {
        setError(text);
      }
      setBusy(false);
    }
  }

  const previewUser = {
    username: username || 'you',
    displayName: displayName || username || 'You',
    avatarUrl: preview,
  };

  return (
    <div className="auth-screen onboarding-screen">
      <div className="aurora aurora-one" aria-hidden="true" />
      <div className="aurora aurora-two" aria-hidden="true" />
      <motion.div
        className="glass onboarding-card"
        initial={{ opacity: 0, y: 26, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 95, damping: 16 }}
      >
        <div className="auth-brand onboarding-brand">
          <BrandMark size={32} />
          <span>Pulse</span>
        </div>
        <h1>Set up your profile</h1>
        <p className="onboarding-sub">Pick a username. Friends will find you with it.</p>

        <form onSubmit={submit} className="auth-form">
          <div className="onboarding-avatar-row">
            <motion.button
              type="button"
              className="onboarding-avatar"
              onClick={() => fileRef.current?.click()}
              whileHover={{ scale: 1.04, rotate: -1.5 }}
              whileTap={{ scale: 0.96 }}
              aria-label="Upload profile photo"
            >
              <Avatar user={previewUser} size="xl" />
              <span className="onboarding-camera">
                <CameraIcon size={16} />
              </span>
            </motion.button>
            <div>
              <strong>Profile photo</strong>
              <span>Optional. JPG, PNG, WebP, or GIF up to 5 MB.</span>
              <button type="button" className="link-button" onClick={() => fileRef.current?.click()}>
                {file ? 'Choose another' : 'Upload photo'}
              </button>
            </div>
            <input ref={fileRef} type="file" accept={AVATAR_ACCEPT} hidden onChange={pickFile} />
          </div>

          <label className="field">
            <span>Username</span>
            <div className="input-prefix">
              <span>@</span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="yourname"
                value={username}
                maxLength={LIMITS.usernameMax}
                onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                required
              />
            </div>
            <small>{USERNAME_HINT}</small>
          </label>

          <label className="field">
            <span>Display name</span>
            <input
              type="text"
              placeholder="How friends see you"
              value={displayName}
              maxLength={LIMITS.displayNameMax}
              onChange={(event) => setDisplayName(event.target.value)}
              required
            />
          </label>

          {error && (
            <motion.p className="form-error" role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
              {error}
            </motion.p>
          )}

          <motion.button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={busy}
            whileHover={{ scale: busy ? 1 : 1.015 }}
            whileTap={{ scale: busy ? 1 : 0.98 }}
          >
            {busy ? 'Saving…' : 'Enter Pulse'}
          </motion.button>
        </form>

        <button type="button" className="link-button onboarding-signout" onClick={onSignOut}>
          <LogOutIcon size={15} /> Use a different account
        </button>
      </motion.div>
    </div>
  );
}
