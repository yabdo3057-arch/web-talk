import React, { useEffect, useState } from 'react';
import { validateNickname } from '../lib/nicknames';
import {
  AlertCircle,
  CheckCircle2,
  EyeOff,
  Image,
  Loader2,
  Lock,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { CurrentUser } from '../types/talkstage';
import { getNickStyleClass } from '../data/customizations';
import { useLanguage } from '../contexts/LanguageContext';
import { AdminRedBadge, RoyalCrownBadge } from './ui/RoyalCrownBadge';

interface ProfileSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: CurrentUser;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  onSaveProfile: (opts: {
    nickname: string;
    avatarUrl?: string;
  }) => Promise<{ ok: boolean; reason?: string }>;
}

export const ProfileSettingsModal: React.FC<ProfileSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isPlatformOwner,
  isAdmin,
  onSaveProfile,
}) => {
  const { language, dir, t } = useLanguage();
  const [nickname, setNickname] = useState(currentUser.nickname);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNickname(currentUser.nickname);
      setAvatarUrl(currentUser.avatarUrl);
      setFeedback(null);
    }
  }, [isOpen, currentUser.nickname, currentUser.avatarUrl]);

  if (!isOpen) return null;

  const isLockedForUser = currentUser.profileLocked && !isAdmin;
  const hasAvatarChanged = avatarUrl.trim() !== currentUser.avatarUrl.trim();
  const canSubmit = isLockedForUser
    ? hasAvatarChanged && !saving
    : !saving && validateNickname(nickname, isAdmin) === null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setFeedback(null);
    setSaving(true);
    try {
      const result = await onSaveProfile({
        nickname: isLockedForUser ? currentUser.nickname : nickname.trim(),
        avatarUrl: avatarUrl.trim(),
      });
      if (!result.ok) {
        setFeedback({
          tone: 'err',
          text:
            result.reason ||
            (language === 'ar'
              ? 'تعذر حفظ التغييرات. تحقق من صلاحية تعديل الملف.'
              : 'Could not save profile changes.'),
        });
      } else {
        setFeedback({
          tone: 'ok',
          text: isLockedForUser
            ? language === 'ar'
              ? 'تم تحديث الصورة الرمزية بنجاح.'
              : 'Your avatar has been updated live.'
            : !isAdmin
              ? language === 'ar'
                ? 'تم حفظ النيك نيم وتثبيته نهائياً. للتغيير مستقبلاً يرجى التواصل مع الإدارة.'
                : 'Stage Nickname saved and permanently locked. Contact Administration for future changes.'
              : language === 'ar'
                ? 'تم تحديث النيك نيم العام بنجاح ومزامنته فوراً.'
                : 'Your public Stage Nickname has been updated live.',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const previewNick = isLockedForUser
    ? currentUser.nickname
    : nickname.trim() || currentUser.nickname;

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0D0F15] text-slate-900 dark:text-white shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#12151E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/35 flex items-center justify-center text-blue-600 dark:text-sky-400 shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="profile-settings-title"
                className="font-display text-sm font-bold text-slate-900 dark:text-white truncate"
              >
                {t('stageProfileSettings')}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {language === 'ar'
                  ? 'هويتك العامة داخل الغرف والكاميرات والدردشة'
                  : 'Your public identity across rooms, cameras & chat'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeBtn')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Live Public Stage Identity Preview */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-[#090A0F] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-lg bg-zinc-800 text-white font-display text-sm font-bold flex items-center justify-center overflow-hidden shrink-0">
                {avatarUrl.trim() ? (
                  <img
                    src={avatarUrl.trim()}
                    alt={previewNick}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  currentUser.initials
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-slate-500 dark:text-zinc-400">
                  {language === 'ar'
                    ? 'الظهور العام في الغرف:'
                    : 'Public Stage Appearance:'}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  {isPlatformOwner ? (
                    <RoyalCrownBadge size="xs" />
                  ) : isAdmin ? (
                    <AdminRedBadge size="xs" />
                  ) : currentUser.isVip ? (
                    <RoyalCrownBadge size="xs" className="opacity-75" />
                  ) : null}
                  <span
                    className={`font-display text-base font-bold truncate ${getNickStyleClass(
                      currentUser.nickColor,
                      currentUser.nickGradient
                    )}`}
                  >
                    {previewNick}
                  </span>
                </div>
              </div>
            </div>

            {currentUser.profileLocked && (
              <span className="px-2 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                <Lock className="w-3 h-3" />
                {t('profileLockedBadge')}
              </span>
            )}
          </div>

          {/* Paltalk-Style Privacy Mask Notice */}
          <div className="p-3 rounded-lg bg-blue-500/8 border border-blue-500/25 text-[11px] text-slate-700 dark:text-sky-200/90 flex items-start gap-2 leading-relaxed">
            <EyeOff className="w-4 h-4 text-blue-500 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>{t('privacyMaskNote')}</span>
          </div>

          {/* Permanent One-Time / Admin Nickname Lock Notice */}
          {isLockedForUser ? (
            <div className="p-3.5 rounded-lg bg-amber-500/12 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{t('nicknameLockedExact')}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-700/90 dark:text-amber-200/80">
                {language === 'ar'
                  ? 'يمتلك المالك والمشرفون فقط صلاحية فك التثبيت أو تعديل النيك نيم من لوحة الإدارة.'
                  : 'Only Platform Owners and Admins can unlock or change your Stage Nickname from the Admin Dashboard.'}
              </p>
            </div>
          ) : !isAdmin ? (
            <div className="p-3 rounded-lg bg-amber-500/8 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200/90 flex items-start gap-2 leading-relaxed">
              <Lock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{t('nicknameOneTimeWarning')}</span>
            </div>
          ) : null}

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                feedback.tone === 'ok'
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.tone === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="profile-stage-nickname"
                  className="block text-xs font-semibold text-slate-700 dark:text-zinc-200"
                >
                  {t('stageNicknameLabel')}
                </label>
                {isLockedForUser && (
                  <span className="text-[10px] font-semibold text-amber-500 inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    {language === 'ar' ? 'مثبّت نهائياً' : 'Locked'}
                  </span>
                )}
              </div>
              <div className="relative flex items-center">
                {isLockedForUser ? (
                  <Lock
                    className={`w-4 h-4 text-amber-500 absolute pointer-events-none ${
                      dir === 'rtl' ? 'right-3' : 'left-3'
                    }`}
                  />
                ) : (
                  <User
                    className={`w-4 h-4 text-slate-400 absolute pointer-events-none ${
                      dir === 'rtl' ? 'right-3' : 'left-3'
                    }`}
                  />
                )}
                <input
                  id="profile-stage-nickname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={32}
                  disabled={isLockedForUser || saving}
                  readOnly={isLockedForUser}
                  value={isLockedForUser ? currentUser.nickname : nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="e.g. Geo"
                  className={`w-full h-10 text-sm rounded-lg bg-slate-50 dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:opacity-60 disabled:cursor-not-allowed ${
                    dir === 'rtl' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
                <span>
                  {isLockedForUser
                    ? t('nicknameLockedExact')
                    : language === 'ar'
                      ? 'من 2 إلى 32 حرفاً · متاح للتعيين مرة واحدة'
                      : '2 to 32 characters · One-time setup'}
                </span>
                <span className="font-mono tabular-nums">
                  {(isLockedForUser ? currentUser.nickname : nickname.trim()).length}/32
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-avatar-url"
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-1.5"
              >
                {language === 'ar'
                  ? 'رابط الصورة الرمزية (اختياري)'
                  : 'Avatar Image URL (Optional)'}
              </label>
              <div className="relative flex items-center">
                <Image
                  className={`w-4 h-4 text-slate-400 absolute pointer-events-none ${
                    dir === 'rtl' ? 'right-3' : 'left-3'
                  }`}
                />
                <input
                  id="profile-avatar-url"
                  type="url"
                  maxLength={500}
                  disabled={saving}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://..."
                  className={`w-full h-10 text-xs rounded-lg bg-slate-50 dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:opacity-55 disabled:cursor-not-allowed ${
                    dir === 'rtl' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>
            </div>

            {isAdmin && currentUser.profileLocked && (
              <div className="text-[11px] text-sky-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {language === 'ar'
                    ? 'لديك صلاحية الإدارة لتجاوز قفل الملف.'
                    : 'Admin privilege allows editing even when nickname lock is active.'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                {t('closeBtn')}
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isLockedForUser
                  ? language === 'ar'
                    ? 'تحديث الصورة فقط'
                    : 'Update Avatar'
                  : t('saveProfileBtn')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
