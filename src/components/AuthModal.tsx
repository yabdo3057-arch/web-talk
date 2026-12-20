import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { TalkStageLogo } from './TalkStageLogo';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  isNicknameAvailable,
  validateNickname,
} from '../lib/nicknames';

interface AuthModalProps {
  isOpen: boolean;
  canClose: boolean;
  onClose?: () => void;
}

function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication → Sign-in method → Email/Password). You can use Google Sign-In immediately.';
    default:
      return error instanceof Error
        ? error.message
        : 'Authentication failed. Please try again.';
  }
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  canClose,
  onClose,
}) => {
  const { signInWithGoogle, signInWithEmail, signInWithNickname, signUpWithEmail } =
    useFirebase();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  // Remember the last sign-in name on this device so returning users only type the password.
  const [email, setEmail] = useState(() => {
    try {
      return window.localStorage.getItem('talkstage:lastLogin') || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [realName, setRealName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // 'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  const [nickStatus, setNickStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [nickHint, setNickHint] = useState<string | null>(null);

  // Live "is this nickname free?" check while signing up (debounced).
  useEffect(() => {
    if (mode !== 'signup' || !nickname.trim()) {
      setNickStatus('idle');
      setNickHint(null);
      return;
    }
    const problem = validateNickname(nickname, false);
    if (problem) {
      setNickStatus('invalid');
      setNickHint(problem);
      return;
    }
    setNickStatus('checking');
    setNickHint(null);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const free = await isNicknameAvailable(nickname);
        if (cancelled) return;
        setNickStatus(free ? 'available' : 'taken');
        setNickHint(free ? 'Nickname is available.' : 'That nickname is already taken.');
      } catch {
        if (!cancelled) {
          setNickStatus('idle');
          setNickHint(null);
        }
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [nickname, mode]);

  if (!isOpen) return null;

  const handleGoogle = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onClose?.();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === 'signup' && (nickStatus === 'taken' || nickStatus === 'invalid')) {
      setErrorMsg(nickHint ?? 'Please choose a different nickname.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const identifier = email.trim();
        if (identifier.includes('@')) {
          await signInWithEmail(identifier, password);
        } else {
          await signInWithNickname(identifier, password);
        }
        try {
          window.localStorage.setItem('talkstage:lastLogin', identifier);
        } catch {
          // storage unavailable: fine
        }
      } else {
        await signUpWithEmail(email, password, nickname, realName);
      }
      onClose?.();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800/90 flex items-start justify-between gap-4">
          <div>
            <TalkStageLogo />
            <h2
              id="auth-modal-title"
              className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-slate-50 tracking-tight"
            >
              {mode === 'signin'
                ? 'Sign in to TalkStage'
                : 'Create your TalkStage account'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Join live voice stages, video rooms, and real-time directory chat.
            </p>
          </div>
          {canClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {/* Google Sign-In CTA */}
          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogle}
            className="w-full h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#171E2E] hover:bg-slate-50 dark:hover:bg-[#1D263A] text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continue with Google
          </button>

          {/* Divider */}
          <div className="relative flex items-center">
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            <span className="px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              or with email
            </span>
            <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
          </div>

          {/* Mode Tabs */}
          <div
            className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-[#0C1018] border border-slate-200/80 dark:border-slate-800"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-white dark:bg-[#192132] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-white dark:bg-[#192132] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Email/Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="auth-nickname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Stage Nickname (Public)
                  </label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      id="auth-nickname"
                      type="text"
                      required
                      minLength={4}
                      maxLength={32}
                      autoComplete="username"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="e.g. Geo"
                      className="w-full h-9 pl-9 pr-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                  </div>
                  <p
                    aria-live="polite"
                    className={`mt-1 text-[11px] leading-snug ${
                      nickStatus === 'available'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : nickStatus === 'taken' || nickStatus === 'invalid'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {nickStatus === 'checking'
                      ? 'Checking availability…'
                      : (nickHint ??
                        'At least 4 characters, no spaces. Each nickname is unique.')}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400/90 leading-snug">
                    One-time setup: Only this Stage Nickname appears publicly and locks automatically after registration. Only Admins can change it.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="auth-realname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Real Account Name (Private · Admins Only, Optional)
                  </label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                    <input
                      id="auth-realname"
                      type="text"
                      maxLength={80}
                      value={realName}
                      onChange={(e) => setRealName(e.target.value)}
                      placeholder="Hidden from all public rooms & directories"
                      className="w-full h-9 pl-9 pr-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                {mode === 'signin' ? 'Nickname or email' : 'Email Address'}
              </label>
              <div className="relative flex items-center">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  id="auth-email"
                  type={mode === 'signin' ? 'text' : 'email'}
                  required
                  autoComplete={mode === 'signin' ? 'username' : 'email'}
                  autoFocus={mode === 'signin' && !email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === 'signin' ? 'Geo or you@example.com' : 'you@example.com'}
                  className="w-full h-9 pl-9 pr-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  autoFocus={mode === 'signin' && Boolean(email)}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full h-9 pl-9 pr-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signin' ? 'Sign In' : 'Create TalkStage Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
