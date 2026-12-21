import React, { useEffect, useState } from 'react';
import { MaskedEmail } from '../ui/MaskedEmail';
import {
  Ban,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Eye,
  Lock,
  Palette,
  PenLine,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { BanType, UserProfile } from '../../types/talkstage';
import { getNickStyleClass } from '../../data/customizations';
import { useLanguage } from '../../contexts/LanguageContext';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

interface UserInspectorDrawerProps {
  profile: UserProfile | null;
  currentUid: string;
  isPlatformOwner: boolean;
  busyId: string | null;
  onClose: () => void;
  onCopyUid: (uid: string) => void;
  onApplyCredits: (target: UserProfile, delta: number) => Promise<void>;
  onToggleLock: (target: UserProfile) => Promise<void>;
  onToggleProfileLock: (target: UserProfile) => Promise<void>;
  onAdminOverrideNickname: (
    target: UserProfile,
    nextNickname: string
  ) => Promise<void>;
  onOpenBanModal: (
    target: UserProfile,
    mode: Exclude<BanType, 'none'>
  ) => void;
  onLiftBan: (target: UserProfile) => Promise<void>;
  onToggleVip: (target: UserProfile) => Promise<void>;
  onToggleAdmin: (target: UserProfile) => Promise<void>;
  onJumpToFinance: (target: UserProfile) => void;
  onJumpToStyling: (target: UserProfile) => void;
  onPreviewRestriction: (target: UserProfile) => void;
}

export const UserInspectorDrawer: React.FC<UserInspectorDrawerProps> = ({
  profile,
  currentUid,
  isPlatformOwner,
  busyId,
  onClose,
  onCopyUid,
  onApplyCredits,
  onToggleLock,
  onToggleProfileLock,
  onAdminOverrideNickname,
  onOpenBanModal,
  onLiftBan,
  onToggleVip,
  onToggleAdmin,
  onJumpToFinance,
  onJumpToStyling,
  onPreviewRestriction,
}) => {
  const { language, dir, t } = useLanguage();
  const [overrideNick, setOverrideNick] = useState('');

  useEffect(() => {
    if (profile) {
      setOverrideNick(profile.nickname);
    }
  }, [profile?.uid, profile?.nickname]);

  useEffect(() => {
    if (!profile) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [profile, onClose]);

  if (!profile) return null;

  const isSelf = profile.uid === currentUid;
  const isOwner = profile.platformRole === 'owner';
  const canModerateTarget = !isSelf && !isOwner;
  const canControlProfileLock = isPlatformOwner || canModerateTarget;

  const renderStatusBadge = () => {
    if (profile.isBanned) {
      const label =
        profile.banType === 'server'
          ? language === 'ar'
            ? 'حظر سيرفر'
            : 'SERVER BAN'
          : profile.banType === 'temporary'
            ? language === 'ar'
              ? 'إيقاف مؤقت'
              : 'TEMP BAN'
            : language === 'ar'
              ? 'حظر دائم'
              : 'PERM BAN';
      return (
        <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/45 text-red-300 text-[11px] font-semibold">
          {label}
        </span>
      );
    }
    if (profile.isLocked) {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1">
          <Lock className="w-3 h-3" />
          {t('lockedStatus')}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-sky-300 text-[11px] font-semibold">
        {t('activeStatus')}
      </span>
    );
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = overrideNick.trim();
    if (trimmed.length < 2) return;
    await onAdminOverrideNickname(profile, trimmed);
  };

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md h-full bg-[#0E0E12] border-zinc-800 shadow-2xl flex flex-col overflow-hidden ${
          dir === 'rtl' ? 'border-r' : 'border-l'
        }`}
      >
        {/* Sticky Drawer Header */}
        <div className="shrink-0 px-5 py-4 border-b border-zinc-800 bg-[#121217] flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-700 text-white font-display text-sm font-bold flex items-center justify-center overflow-hidden shrink-0">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.nickname}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                profile.initials
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-amber-400 uppercase tracking-wider">
                {t('lookupInspectorTitle')}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                <h2
                  id="user-drawer-title"
                  className={`font-display text-base font-bold truncate ${getNickStyleClass(
                    profile.nickColor,
                    profile.nickGradient
                  )}`}
                >
                  {profile.nickname}
                </h2>
                {isSelf && (
                  <span className="text-[11px] text-zinc-400">
                    {language === 'ar' ? '(أنت)' : '(You)'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {profile.platformRole === 'owner' ? (
                  <RoyalCrownBadge size="xs" showLabel label="OWNER" />
                ) : profile.platformRole === 'admin' ? (
                  <AdminRedBadge size="xs" showLabel label="HEAD ADMIN" />
                ) : profile.isVip ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/40 text-sky-300 text-[10px] font-bold">
                    <Sparkles className="w-2.5 h-2.5" />
                    VIP
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-semibold">
                    {language === 'ar' ? 'عضو' : 'MEMBER'}
                  </span>
                )}
                {renderStatusBadge()}
                {profile.profileLocked && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" />
                    {t('profileLockedBadge')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeBtn')}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Account Identity Metadata (Private PII — Admins Only) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                {language === 'ar'
                  ? 'بيانات الحساب الحية والخاصة'
                  : 'Live Account Identity'}
              </h3>
              <span className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-red-300 text-[9px] font-bold tracking-wider">
                {t('adminsOnlyBadge')}
              </span>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0A0A0A] divide-y divide-zinc-800/80 text-xs">
              <div className="p-3">
                <div className="text-[10px] text-zinc-500">
                  {t('stageNicknameLabel')}
                </div>
                <div
                  className={`font-semibold truncate mt-0.5 ${getNickStyleClass(
                    profile.nickColor,
                    profile.nickGradient
                  )}`}
                >
                  {profile.nickname}
                </div>
              </div>

              <div className="p-3">
                <div className="text-[10px] text-zinc-500">
                  {t('realNamePrivateLabel')}
                </div>
                <div className="text-zinc-100 font-medium truncate mt-0.5">
                  {profile.realName || '—'}
                </div>
              </div>

              <div className="p-3">
                <div className="text-[10px] text-zinc-500">{t('emailLabel')}</div>
                <div className="font-mono text-zinc-200 truncate mt-0.5">
                  <MaskedEmail email={profile.email} />
                </div>
              </div>

              <div className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500">{t('uidLabel')}</div>
                  <div className="font-mono text-zinc-300 truncate mt-0.5">
                    {profile.uid}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCopyUid(profile.uid)}
                  title="Copy UID"
                  className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-300 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] text-zinc-500">
                    {t('statusLabel')}
                  </div>
                  <div className="text-zinc-200 truncate mt-0.5">
                    {profile.status}
                    {profile.currentRoomTitle
                      ? ` · ${profile.currentRoomTitle}`
                      : ''}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Admin-Enforced Nickname & Profile Lock Control */}
          {canControlProfileLock && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  {t('adminOverrideNicknameTitle')}
                </h3>
                {profile.profileLocked ? (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5" />
                    {t('profileLockedBadge')}
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-500">
                    {language === 'ar' ? 'قابل للتعديل' : 'User Editable'}
                  </span>
                )}
              </div>

              <div className="p-3.5 rounded-xl border border-zinc-800 bg-[#0A0A0A] space-y-3">
                <button
                  type="button"
                  disabled={busyId === `profile-lock-${profile.uid}`}
                  onClick={() => void onToggleProfileLock(profile)}
                  className={`w-full h-9 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                    profile.profileLocked
                      ? 'border-blue-500/50 bg-blue-500/15 hover:bg-blue-500/25 text-sky-300'
                      : 'border-amber-500/50 bg-amber-500/12 hover:bg-amber-500/25 text-amber-300'
                  }`}
                >
                  {profile.profileLocked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      {t('unlockProfileBtn')}
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      {t('lockProfileBtn')}
                    </>
                  )}
                </button>

                <form
                  onSubmit={(e) => void handleOverrideSubmit(e)}
                  className="pt-2.5 border-t border-zinc-800/80 space-y-2"
                >
                  <label
                    htmlFor="admin-override-nick-input"
                    className="block text-[11px] font-medium text-zinc-400"
                  >
                    {language === 'ar'
                      ? 'تعيين نيك نيم إجباري وتثبيته فوراً:'
                      : 'Force-assign Stage Nickname & lock permanently:'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="admin-override-nick-input"
                      type="text"
                      minLength={2}
                      maxLength={32}
                      value={overrideNick}
                      onChange={(e) => setOverrideNick(e.target.value)}
                      placeholder="e.g. Geo"
                      className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#121217] border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    />
                    <button
                      type="submit"
                      disabled={
                        busyId === `override-nick-${profile.uid}` ||
                        overrideNick.trim().length < 2
                      }
                      className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      {language === 'ar' ? 'تثبيت' : 'Override'}
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500 leading-relaxed">
                    {language === 'ar'
                      ? 'سيتم تحديث النيك نيم فوراً داخل الغرفة النشطة وتثبيت البيانات حتى يتم فتحها من الإدارة.'
                      : 'Updates live in active rooms immediately and permanently locks nickname edits until unlocked by administration.'}
                  </p>
                </form>
              </div>
            </section>
          )}

          {/* Balance & Quick Credits */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              {t('balanceLabel')}
            </h3>
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-[#0A0A0A] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-mono text-base font-bold tabular-nums text-amber-300">
                  {profile.credits.toLocaleString()} {t('creditsUnit')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === `credits-${profile.uid}`}
                  onClick={() => void onApplyCredits(profile, 500)}
                  className="h-8 px-2.5 rounded-lg bg-blue-600/20 border border-blue-500/45 hover:bg-blue-600/30 text-sky-300 text-xs font-mono font-semibold"
                >
                  +500
                </button>
                <button
                  type="button"
                  disabled={busyId === `credits-${profile.uid}`}
                  onClick={() => void onApplyCredits(profile, -500)}
                  className="h-8 px-2.5 rounded-lg bg-red-600/15 border border-red-500/40 hover:bg-red-600/25 text-red-300 text-xs font-mono font-semibold"
                >
                  -500
                </button>
              </div>
            </div>
          </section>

          {/* Active Restriction Details + QA Preview */}
          {(profile.isBanned || profile.isLocked) && (
            <section className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/35 space-y-2.5 text-xs">
              <div className="text-red-200">
                <strong className="text-red-300">{t('banReasonLabel')}:</strong>{' '}
                {profile.banReason ||
                  (profile.isLocked
                    ? language === 'ar'
                      ? 'الحساب مقفل ومجمد من لوحة التحكم'
                      : 'Account locked/frozen by platform administration'
                    : '—')}
              </div>
              {profile.banExpiresAt ? (
                <div className="font-mono text-[11px] text-red-300">
                  {t('banExpiresLabel')}:{' '}
                  {new Date(profile.banExpiresAt).toLocaleString()}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => onPreviewRestriction(profile)}
                className="w-full h-8 px-3 rounded-lg border border-red-400/50 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                {language === 'ar'
                  ? 'معاينة شاشة الحظر / القفل'
                  : 'Preview Lock / Ban Screen'}
              </button>
            </section>
          )}

          {/* Account Moderation & Session Controls */}
          {canModerateTarget ? (
            <>
              <section className="space-y-2.5">
                <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  {language === 'ar'
                    ? 'التحكم بالحساب والحظر (Server-Side)'
                    : 'Access Control & Server Bans'}
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={busyId === `lock-${profile.uid}`}
                    onClick={() => void onToggleLock(profile)}
                    className={`w-full h-9 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      profile.isLocked
                        ? 'border-blue-500/50 bg-blue-500/15 hover:bg-blue-500/25 text-sky-300'
                        : 'border-amber-500/50 bg-amber-500/12 hover:bg-amber-500/25 text-amber-300'
                    }`}
                  >
                    {profile.isLocked ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        {t('unlockAccountBtn')}
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        {t('lockAccountBtn')}
                      </>
                    )}
                  </button>

                  {profile.isBanned ? (
                    <button
                      type="button"
                      disabled={busyId === `unban-${profile.uid}`}
                      onClick={() => void onLiftBan(profile)}
                      className="w-full h-9 px-3.5 rounded-lg border border-blue-500/50 bg-blue-600/20 hover:bg-blue-600/35 text-sky-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t('liftBanBtn')}
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenBanModal(profile, 'temporary')}
                        className="h-9 px-3 rounded-lg border border-amber-500/45 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {language === 'ar' ? 'إيقاف مؤقت' : 'Temp Ban'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenBanModal(profile, 'server')}
                        className="h-9 px-3 rounded-lg border border-red-500/55 bg-red-600/20 hover:bg-red-600/35 text-red-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {t('serverBanBtn')}
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Role & VIP Assignment */}
              <section className="space-y-2.5">
                <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  {language === 'ar' ? 'الرتب والصلاحيات' : 'Roles & Privileges'}
                </h3>
                <div
                  className={`grid gap-2 ${
                    isPlatformOwner ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busyId === `vip-${profile.uid}`}
                    onClick={() => void onToggleVip(profile)}
                    className="h-9 px-3 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-sky-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {profile.isVip ? 'VIP ✓' : '+ VIP'}
                  </button>

                  {isPlatformOwner && (
                    <button
                      type="button"
                      disabled={busyId === `admin-${profile.uid}`}
                      onClick={() => void onToggleAdmin(profile)}
                      className="h-9 px-3 rounded-lg border border-red-500/40 bg-red-500/12 hover:bg-red-500/25 text-red-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {profile.platformRole === 'admin' ? (
                        <>
                          <ShieldOff className="w-3.5 h-3.5" />
                          {language === 'ar' ? 'سحب Admin' : 'Revoke Admin'}
                        </>
                      ) : (
                        <>
                          <Shield className="w-3.5 h-3.5" />
                          {language === 'ar' ? 'ترقية Admin' : 'Make Admin'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </section>
            </>
          ) : (
            <div className="p-3 rounded-xl bg-[#0A0A0A] border border-amber-500/30 text-xs text-amber-300/90">
              {language === 'ar'
                ? 'حساب مالك المنصة محمي ضد الحظر أو التجميد.'
                : 'Platform Owner account is protected from lock, ban, or demotion.'}
            </div>
          )}

          {/* Module Shortcuts */}
          <section className="space-y-2 pt-2 border-t border-zinc-800">
            <h3 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              {language === 'ar' ? 'انتقال سريع' : 'Direct Shortcuts'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onJumpToFinance(profile)}
                className="h-9 px-3 rounded-lg border border-zinc-800 bg-[#0A0A0A] hover:border-amber-500/50 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                {language === 'ar' ? 'شحن الرصيد' : 'Billing / Coins'}
              </button>
              <button
                type="button"
                onClick={() => onJumpToStyling(profile)}
                className="h-9 px-3 rounded-lg border border-zinc-800 bg-[#0A0A0A] hover:border-blue-500/50 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Palette className="w-3.5 h-3.5 text-sky-400" />
                {language === 'ar' ? 'تخصيص الاسم' : 'Name Style'}
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
