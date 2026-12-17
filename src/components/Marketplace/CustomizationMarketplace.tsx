import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Lock,
  Palette,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ChatRoom,
  CurrentUser,
  NickColorKey,
  NickGradientId,
  RoomThemeId,
  RoomTitleGradientId,
} from '../../types/talkstage';
import { NICK_COLOR_CLASSES, NICK_COLOR_OPTIONS } from '../../data/mockData';
import {
  NICK_GRADIENT_CATALOG,
  ROOM_THEME_CATALOG,
  ROOM_TITLE_GRADIENT_CATALOG,
  getNickStyleClass,
  getRoomThemeMeta,
  getRoomTitleStyleClass,
} from '../../data/customizations';
import { updateRoomCustomization } from '../../hooks/useFirestoreRooms';
import { useLanguage } from '../../contexts/LanguageContext';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

interface CustomizationMarketplaceProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: CurrentUser;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  rooms: ChatRoom[];
  onUpdateNickColor: (
    nickColor: NickColorKey
  ) => Promise<{ ok: boolean; reason?: string }>;
  onPurchaseOrEquipGradient: (
    gradientId: NickGradientId,
    cost: number
  ) => Promise<{ ok: boolean; reason?: string }>;
  onUnlockRoomTheme: (
    themeId: RoomThemeId,
    cost: number
  ) => Promise<{ ok: boolean; reason?: string }>;
}

const SOLID_COLOR_SWATCHES: Record<NickColorKey, string> = {
  gold: '#f59e0b',
  sky: '#38bdf8',
  rose: '#fb7185',
  emerald: '#34d399',
  violet: '#a78bfa',
  amber: '#fb923c',
  teal: '#2dd4bf',
  coral: '#f472b6',
  slate: '#cbd5e1',
};

/**
 * Dedicated Name Colors, Nickname Gradients, and Room Name/Backdrop Theme Marketplace.
 * Completely decoupled from Virtual Stage Gifts and Financial Recharges.
 */
export const CustomizationMarketplace: React.FC<
  CustomizationMarketplaceProps
> = ({
  isOpen,
  onClose,
  currentUser,
  isPlatformOwner,
  isAdmin,
  rooms,
  onUpdateNickColor,
  onPurchaseOrEquipGradient,
  onUnlockRoomTheme,
}) => {
  const { language, dir, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'nick' | 'rooms'>('nick');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  const manageableRooms = useMemo(() => {
    if (isAdmin) return rooms;
    return rooms.filter((r) => r.ownerId === currentUser.id);
  }, [rooms, isAdmin, currentUser.id]);

  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    () => manageableRooms[0]?.id || ''
  );

  useEffect(() => {
    if (
      manageableRooms.length > 0 &&
      !manageableRooms.some((r) => r.id === selectedRoomId)
    ) {
      setSelectedRoomId(manageableRooms[0].id);
    }
  }, [manageableRooms, selectedRoomId]);

  if (!isOpen) return null;

  const selectedRoom =
    manageableRooms.find((r) => r.id === selectedRoomId) || null;
  const activeRoomThemeMeta = getRoomThemeMeta(selectedRoom?.roomTheme);

  const isNickLockedForUser = currentUser.profileLocked && !isAdmin;

  const notify = (tone: 'ok' | 'err', text: string) => {
    setFeedback({ tone, text });
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const handleEquipSolid = async (color: NickColorKey) => {
    if (isNickLockedForUser) {
      notify('err', t('profileLockedUserNotice'));
      return;
    }
    setBusyId(`solid-${color}`);
    try {
      const colorRes = await onUpdateNickColor(color);
      if (!colorRes.ok) {
        notify('err', colorRes.reason || t('profileLockedUserNotice'));
        return;
      }
      if (currentUser.nickGradient !== 'none') {
        const gradRes = await onPurchaseOrEquipGradient('none', 0);
        if (!gradRes.ok) {
          notify('err', gradRes.reason || t('profileLockedUserNotice'));
          return;
        }
      }
      notify(
        'ok',
        language === 'ar'
          ? 'تم تحديث لون الاسم الأساسي بنجاح.'
          : 'Solid nickname color equipped.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleEquipGradient = async (
    gradientId: NickGradientId,
    cost: number,
    label: string
  ) => {
    if (isNickLockedForUser) {
      notify('err', t('profileLockedUserNotice'));
      return;
    }
    setBusyId(`grad-${gradientId}`);
    try {
      const effectiveCost = isAdmin ? 0 : cost;
      const result = await onPurchaseOrEquipGradient(gradientId, effectiveCost);
      if (!result.ok) {
        notify(
          'err',
          result.reason ||
            (language === 'ar'
              ? 'رصيد النقاط غير كافٍ لشراء هذا التدرج.'
              : 'Insufficient credits to unlock this gradient.')
        );
      } else {
        notify(
          'ok',
          language === 'ar'
            ? `تم تفعيل تدرج "${label}" على اسمك فوراً.`
            : `"${label}" gradient is now active on your nickname.`
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyRoomTitleGradient = async (
    gradientId: RoomTitleGradientId,
    label: string
  ) => {
    if (!selectedRoom) return;
    setBusyId(`rgrad-${gradientId}`);
    try {
      await updateRoomCustomization(selectedRoom.id, {
        titleGradient: gradientId,
      });
      notify(
        'ok',
        language === 'ar'
          ? `تم تطبيق تدرج "${label}" على اسم الغرفة "${selectedRoom.title}".`
          : `Applied "${label}" title gradient to "${selectedRoom.title}".`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyRoomTheme = async (
    themeId: RoomThemeId,
    cost: number,
    label: string
  ) => {
    if (!selectedRoom) return;
    setBusyId(`rtheme-${themeId}`);
    try {
      const effectiveCost = isAdmin ? 0 : cost;
      const unlocked = await onUnlockRoomTheme(themeId, effectiveCost);
      if (!unlocked.ok) {
        notify(
          'err',
          unlocked.reason ||
            (language === 'ar'
              ? 'رصيد النقاط غير كافٍ لشراء هذا الثيم.'
              : 'Insufficient credits to unlock this room theme.')
        );
        return;
      }
      await updateRoomCustomization(selectedRoom.id, { roomTheme: themeId });
      notify(
        'ok',
        language === 'ar'
          ? `تم تفعيل خلفية "${label}" لغرفة "${selectedRoom.title}".`
          : `Applied "${label}" stage theme to "${selectedRoom.title}".`
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="marketplace-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-4xl max-h-[88vh] rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#111115] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="marketplace-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white truncate"
              >
                {t('marketplaceTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                {t('marketplaceSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-amber-500/12 border border-amber-500/35 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {currentUser.credits.toLocaleString()} {t('creditsUnit')}
              </span>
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
        </div>

        {/* Decoupled Module Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-2 shrink-0 bg-white dark:bg-[#0A0A0A]">
          <button
            type="button"
            onClick={() => setActiveTab('nick')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'nick'
                ? 'border-blue-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            {t('tabNickColors')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rooms')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'rooms'
                ? 'border-amber-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-amber-500" />
            {t('tabRoomStyles')} ({manageableRooms.length})
          </button>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            className={`mx-5 mt-3 px-3.5 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 shrink-0 ${
              feedback.tone === 'ok'
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {activeTab === 'nick' ? (
            <>
              {/* Live Nickname Preview Card */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-[#090B10] flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-zinc-800 text-white font-display text-sm font-bold flex items-center justify-center overflow-hidden shrink-0">
                    {currentUser.avatarUrl ? (
                      <img
                        src={currentUser.avatarUrl}
                        alt={currentUser.nickname}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      currentUser.initials
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 mb-0.5">
                      {language === 'ar'
                        ? 'معاينة حية لاسمك داخل الغرف والدردشة:'
                        : 'Live preview inside rooms & chat:'}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isPlatformOwner ? (
                        <RoyalCrownBadge size="sm" />
                      ) : isAdmin ? (
                        <AdminRedBadge size="sm" />
                      ) : currentUser.isVip ? (
                        <RoyalCrownBadge size="sm" className="opacity-75" />
                      ) : null}
                      <span
                        className={`font-display text-lg font-bold ${getNickStyleClass(
                          currentUser.nickColor,
                          currentUser.nickGradient
                        )}`}
                      >
                        {currentUser.nickname}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400">
                  {isAdmin
                    ? language === 'ar'
                      ? 'صلاحية المشرف/المالك: جميع التدرجات مجانية'
                      : 'Owner/Admin privilege: all gradients unlocked free'
                    : language === 'ar'
                      ? 'تُحفظ التدرجات المشتراة بحسابك للأبد'
                      : 'Unlocked gradients stay permanently in your profile'}
                </div>
              </div>

              {/* Admin Profile Lock Warning inside Style Store */}
              {isNickLockedForUser && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('profileLockedTitle')}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-700/90 dark:text-amber-200/85">
                    {t('profileLockedUserNotice')}
                  </p>
                </div>
              )}

              {/* Section A: Solid Nickname Colors (Free) */}
              <div>
                <h3 className="text-xs font-bold text-slate-700 dark:text-zinc-200 mb-2.5">
                  {t('solidColorsTitle')}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {NICK_COLOR_OPTIONS.map((colorKey) => {
                    const isEquipped =
                      currentUser.nickColor === colorKey &&
                      currentUser.nickGradient === 'none';
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        disabled={
                          isNickLockedForUser || busyId === `solid-${colorKey}`
                        }
                        onClick={() => void handleEquipSolid(colorKey)}
                        className={`p-2.5 rounded-lg border flex flex-col items-center gap-1.5 transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                          isEquipped
                            ? 'border-blue-500 bg-blue-500/12 ring-1 ring-blue-500/40'
                            : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#141824] hover:border-slate-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full border border-white/25 shadow-xs"
                          style={{
                            backgroundColor: SOLID_COLOR_SWATCHES[colorKey],
                          }}
                        />
                        <span
                          className={`text-[11px] font-semibold capitalize ${NICK_COLOR_CLASSES[colorKey]}`}
                        >
                          {colorKey}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section B: Premium Nickname Gradients */}
              <div>
                <h3 className="text-xs font-bold text-slate-700 dark:text-zinc-200 mb-2.5">
                  {t('premiumGradientsTitle')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {NICK_GRADIENT_CATALOG.map((grad) => {
                    const isOwned =
                      grad.id === 'none' ||
                      isAdmin ||
                      currentUser.unlockedNickGradients.includes(grad.id);
                    const isEquipped = currentUser.nickGradient === grad.id;
                    const displayName =
                      language === 'ar' ? grad.nameAr : grad.nameEn;
                    const displayDesc =
                      language === 'ar'
                        ? grad.descriptionAr
                        : grad.descriptionEn;

                    return (
                      <div
                        key={grad.id}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                          isEquipped
                            ? 'border-blue-500 bg-blue-500/10'
                            : 'border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#111115]'
                        }`}
                      >
                        <div>
                          <div
                            className="h-2 w-full rounded-full mb-3"
                            style={{ background: grad.previewBg }}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {displayName}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                              {grad.cost === 0 || isAdmin
                                ? t('freeLabel')
                                : `${grad.cost} ${t('creditsUnit')}`}
                            </span>
                          </div>
                          <div className="mt-2 px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-zinc-800 text-center">
                            <span
                              className={`font-display text-sm font-bold ${
                                grad.id === 'none'
                                  ? NICK_COLOR_CLASSES[currentUser.nickColor]
                                  : grad.textClass
                              }`}
                            >
                              {currentUser.nickname}
                            </span>
                          </div>
                          <p className="mt-2 text-[11px] text-slate-500 dark:text-zinc-400">
                            {displayDesc}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={
                            isNickLockedForUser ||
                            isEquipped ||
                            busyId === `grad-${grad.id}` ||
                            (!isOwned && currentUser.credits < grad.cost)
                          }
                          onClick={() =>
                            void handleEquipGradient(
                              grad.id,
                              grad.cost,
                              displayName
                            )
                          }
                          className={`w-full h-8 rounded-lg text-xs font-semibold transition-colors ${
                            isEquipped
                              ? 'bg-blue-500/15 border border-blue-500/40 text-blue-700 dark:text-sky-300 cursor-default'
                              : isOwned
                                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                                : 'bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white'
                          }`}
                        >
                          {isEquipped
                            ? t('equippedLabel')
                            : isOwned
                              ? t('equipBtn')
                              : `${t('unlockAndEquipBtn')} (${grad.cost})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              {manageableRooms.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#121622]">
                  <Radio className="w-9 h-9 text-slate-400 dark:text-zinc-600 mx-auto mb-3" />
                  <p className="text-xs text-slate-600 dark:text-zinc-300 max-w-md mx-auto">
                    {t('noOwnedRooms')}
                  </p>
                </div>
              ) : (
                <>
                  {/* Room Selector & Live Stage Banner Preview */}
                  <div className="space-y-3">
                    <label
                      htmlFor="marketplace-room-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-zinc-200"
                    >
                      {t('selectYourRoom')}
                    </label>
                    <select
                      id="marketplace-room-select"
                      value={selectedRoom?.id || ''}
                      onChange={(e) => setSelectedRoomId(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    >
                      {manageableRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} ({r.category})
                        </option>
                      ))}
                    </select>

                    {selectedRoom && (
                      <div
                        className={`rounded-xl border border-zinc-800 overflow-hidden ${activeRoomThemeMeta.stageBgClass}`}
                      >
                        <div
                          className={`px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2 ${activeRoomThemeMeta.headerBgClass}`}
                        >
                          <span
                            className={`font-display text-sm font-bold truncate ${getRoomTitleStyleClass(
                              selectedRoom.titleGradient
                            )}`}
                          >
                            {selectedRoom.title}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-400">
                            {language === 'ar'
                              ? activeRoomThemeMeta.nameAr
                              : activeRoomThemeMeta.nameEn}
                          </span>
                        </div>
                        <div className="px-4 py-3 text-[11px] text-zinc-300">
                          {selectedRoom.topic}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Room Name Color Gradients */}
                  <div>
                    <h3 className="text-xs font-bold text-slate-700 dark:text-zinc-200 mb-2.5">
                      {t('roomNameGradientsTitle')}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {ROOM_TITLE_GRADIENT_CATALOG.map((rg) => {
                        const isApplied =
                          (selectedRoom?.titleGradient || 'none') === rg.id;
                        const label =
                          language === 'ar' ? rg.nameAr : rg.nameEn;
                        return (
                          <div
                            key={rg.id}
                            className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 ${
                              isApplied
                                ? 'border-amber-500 bg-amber-500/10'
                                : 'border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#131722]'
                            }`}
                          >
                            <div>
                              <div
                                className="h-1.5 rounded-full mb-2.5"
                                style={{ background: rg.previewBg }}
                              />
                              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                                {label}
                              </div>
                              <div className="px-2.5 py-2 rounded-lg bg-[#0A0A0A] border border-zinc-800 truncate">
                                <span
                                  className={`font-display text-xs font-bold ${rg.textClass}`}
                                >
                                  {selectedRoom?.title || 'TalkStage Live Room'}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={
                                isApplied || busyId === `rgrad-${rg.id}`
                              }
                              onClick={() =>
                                void handleApplyRoomTitleGradient(rg.id, label)
                              }
                              className={`w-full h-8 rounded-lg text-xs font-semibold transition-colors ${
                                isApplied
                                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-blue-600 hover:bg-blue-500 text-white'
                              }`}
                            >
                              {isApplied ? t('appliedLabel') : t('applyToRoom')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Room Background Themes */}
                  <div>
                    <h3 className="text-xs font-bold text-slate-700 dark:text-zinc-200 mb-2.5">
                      {t('roomBackdropsTitle')}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {ROOM_THEME_CATALOG.map((theme) => {
                        const isOwned =
                          theme.id === 'default' ||
                          isAdmin ||
                          currentUser.unlockedRoomThemes.includes(theme.id);
                        const isApplied =
                          (selectedRoom?.roomTheme || 'default') === theme.id;
                        const label =
                          language === 'ar' ? theme.nameAr : theme.nameEn;
                        const desc =
                          language === 'ar'
                            ? theme.descriptionAr
                            : theme.descriptionEn;
                        return (
                          <div
                            key={theme.id}
                            className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                              isApplied
                                ? 'border-amber-500 bg-amber-500/10'
                                : 'border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#131722]'
                            }`}
                          >
                            <div>
                              <div
                                className="h-14 rounded-lg border border-white/10 mb-2.5 flex items-end p-2"
                                style={{ background: theme.swatchGradient }}
                              >
                                <span className="text-[11px] font-semibold text-white drop-shadow-xs">
                                  {label}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {label}
                                </span>
                                <span className="font-mono text-[11px] text-amber-600 dark:text-amber-300">
                                  {theme.cost === 0 || isAdmin
                                    ? t('freeLabel')
                                    : `${theme.cost} ${t('creditsUnit')}`}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                {desc}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={
                                isApplied ||
                                busyId === `rtheme-${theme.id}` ||
                                (!isOwned && currentUser.credits < theme.cost)
                              }
                              onClick={() =>
                                void handleApplyRoomTheme(
                                  theme.id,
                                  theme.cost,
                                  label
                                )
                              }
                              className={`w-full h-8 rounded-lg text-xs font-semibold transition-colors ${
                                isApplied
                                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                  : isOwned
                                    ? 'bg-blue-600 hover:bg-blue-500 text-white'
                                    : 'bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white'
                              }`}
                            >
                              {isApplied
                                ? t('appliedLabel')
                                : isOwned
                                  ? t('applyToRoom')
                                  : `${t('unlockAndEquipBtn')} (${theme.cost})`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
