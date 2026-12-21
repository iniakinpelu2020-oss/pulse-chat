import { useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { supabase } from '../lib/supabase';
import { errorText } from '../lib/api';
import { BrandMark, CheckIcon, LockIcon, ShieldIcon, SparklesIcon, ZapIcon } from './Icons';

function explainAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) return 'Wrong email or password. Try again.';
  if (lower.includes('email not confirmed')) return 'Please open the link in your email first. Then sign in.';
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return 'This email is already signed up. Switch to Sign in.';
  }
  if (lower.includes('password should be')) return 'Use a password with at least 6 characters.';
  if (lower.includes('rate limit') || lower.includes('too many')) return 'Too many tries. Wait a minute and try again.';
  if (lower.includes('unable to validate email')) return 'Enter a valid email address.';
  return message;
}

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 3D tilt for the login card (desktop only).
  const cardRef = useRef<HTMLDivElement>(null);
  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const rotateX = useSpring(rotateXRaw, { stiffness: 180, damping: 20, mass: 0.6 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 180, damping: 20, mass: 0.6 });
  const glareX = useTransform(rotateY, [-10, 10], ['20%', '80%']);
  const glareY = useTransform(rotateX, [10, -10], ['20%', '80%']);

  function onCardMove(event: MouseEvent<HTMLDivElement>) {
    if (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    rotateYRaw.set(px * 12);
    rotateXRaw.set(-py * 10);
  }

  function onCardLeave() {
    rotateXRaw.set(0);
    rotateYRaw.set(0);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Use a password with at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (authError) throw authError;
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (authError) throw authError;
        if (!data.session) {
          setNotice(`We sent a confirmation link to ${cleanEmail}. Open it, then come back and sign in.`);
          setMode('signin');
          setPassword('');
        }
      }
    } catch (err) {
      setError(explainAuthError(errorText(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="aurora aurora-one" aria-hidden="true" />
      <div className="aurora aurora-two" aria-hidden="true" />
      <div className="aurora aurora-three" aria-hidden="true" />

      <div className="auth-layout">
        <motion.section
          className="auth-hero"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 90, damping: 18 }}
        >
          <motion.div
            className="auth-brand"
            initial={{ opacity: 0, x: -14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.08 }}
          >
            <BrandMark size={38} />
            <span>Pulse</span>
          </motion.div>

          <motion.h1
            className="auth-title"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, type: 'spring', stiffness: 80, damping: 16 }}
          >
            Messages that feel
            <span className="gradient-text"> alive.</span>
          </motion.h1>
          <motion.p
            className="auth-sub"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22 }}
          >
            Real-time chats, photo and video sharing, and an AI helper built into every conversation.
          </motion.p>

          <motion.ul
            className="auth-points"
            initial="hidden"
            animate="show"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.3 } } }}
          >
            {[
              { icon: <ZapIcon size={17} />, text: 'Instant delivery with typing and read receipts' },
              { icon: <SparklesIcon size={17} />, text: 'Smart replies, summaries, and translation' },
              { icon: <ShieldIcon size={17} />, text: 'Private chats, locked to you and your contact' },
            ].map((point) => (
              <motion.li
                key={point.text}
                variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }}
                transition={{ type: 'spring', stiffness: 120, damping: 16 }}
              >
                <span className="auth-point-icon">{point.icon}</span>
                {point.text}
              </motion.li>
            ))}
          </motion.ul>

          <motion.div
            className="auth-float-card float-a"
            animate={{ y: [0, -10, 0], rotate: [-2, 1.5, -2] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden="true"
          >
            <span className="float-dot" />
            <div>
              <strong>Maya</strong>
              <span>typing…</span>
            </div>
          </motion.div>
          <motion.div
            className="auth-float-card float-b"
            animate={{ y: [0, 12, 0], rotate: [2, -1.5, 2] }}
            transition={{ duration: 8.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
            aria-hidden="true"
          >
            <span className="float-ai">
              <SparklesIcon size={15} />
            </span>
            <div>
              <strong>Smart reply</strong>
              <span>“Sounds great, see you at 7!”</span>
            </div>
          </motion.div>
        </motion.section>

        <motion.div
          className="auth-card-wrap"
          initial={{ opacity: 0, y: 28, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 90, damping: 16, delay: 0.08 }}
          style={{ perspective: 1200 }}
        >
          <motion.div
            ref={cardRef}
            className="glass auth-card"
            style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
            onMouseMove={onCardMove}
            onMouseLeave={onCardLeave}
          >
            <motion.span className="auth-glare" style={{ left: glareX, top: glareY }} aria-hidden="true" />
            <div className="auth-card-head">
              <span className="auth-card-badge">
                <LockIcon size={13} /> Secure sign in
              </span>
              <h2>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
              <p>{mode === 'signin' ? 'Sign in to open your chats.' : 'One account. Every conversation.'}</p>
            </div>

            <div className="segmented" role="tablist" aria-label="Sign in or sign up">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={mode === 'signin' ? 'active' : ''}
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={mode === 'signup' ? 'active' : ''}
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
              >
                Sign up
              </button>
            </div>

            <form onSubmit={submit} className="auth-form" noValidate>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Password</span>
                <input
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'signin' ? 'Your password' : 'At least 6 characters'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={6}
                  required
                />
              </label>

              {error && (
                <motion.p
                  className="form-error"
                  role="alert"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {error}
                </motion.p>
              )}
              {notice && (
                <motion.p
                  className="form-notice"
                  role="status"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <CheckIcon size={15} /> {notice}
                </motion.p>
              )}

              <motion.button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={busy}
                whileHover={{ scale: busy ? 1 : 1.015 }}
                whileTap={{ scale: busy ? 1 : 0.98 }}
              >
                {busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              </motion.button>
            </form>

            <p className="auth-foot">
              {mode === 'signin' ? 'New here? ' : 'Already have an account? '}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setMode(mode === 'signin' ? 'signup' : 'signin');
                  setError(null);
                }}
              >
                {mode === 'signin' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
