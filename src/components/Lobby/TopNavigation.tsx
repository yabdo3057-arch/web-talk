import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  EyeOff,
  Globe,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Palette,
  Search,
  SlidersHorizontal,
  Sun,
  UserCog,
  X,
} from 'lucide-react';
import { CurrentUser, OnlineStatus } from '../../types/talkstage';
import { getNameClass } from '../../data/customizations';
import { computeInitials, sanitizePublicNickname } from '../../lib/firebase';
import { useLanguage } from '../../contexts/LanguageContext';
import { TalkStageLogo } from '../TalkStageLogo';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

interface TopNavigationProps {
  user: CurrentUser | null;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onStatusChange: (status: OnlineStatus) => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  activeRoomTitle: string | null;
  onNavigateHome: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenOwnerConsole: () => void;
  onOpenStyleStore?: () => void;
  onOpenProfileSettings?: () => void;
  isAdminDashboardOpen?: boolean;
  onToggleAdminDashboard?: () => void;
}

export const TopNavigation: React.FC<TopNavigationProps> = ({
  user,
  isPlatformOwner,
  isAdmin,
  searchQuery,
  onSearchChange,
  onStatusChange,
  isDarkMode,
  onToggleTheme,
  activeRoomTitle,
  onNavigateHome,
  onOpenAuth,
  onSignOut,
  onOpenOwnerConsole,
  onOpenStyleStore,
  onOpenProfileSettings,
  isAdminDashboardOpen = false,
  onToggleAdminDashboard,
}) => {
  const { language, dir, toggleLanguage, t } = useLanguage();
  const [statusOpen, setStatusOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const statusOptions: Array<{
    value: OnlineStatus;
    label: string;
    description: string;
    colorClass: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      value: 'Online',
      label: t('statusOnline'),
      description: t('statusOnlineDesc'),
      colorClass: 'text-emerald-600 dark:text-emerald-400',
      icon: CheckCircle2,
    },
    {
      value: 'Away',
      label: t('statusAway'),
      description: t('statusAwayDesc'),
      colorClass: 'text-amber-600 dark:text-amber-400',
      icon: Clock,
    },
    {
      value: 'Invisible',
      label: t('statusInvisible'),
      description: t('statusInvisibleDesc'),
      colorClass: 'text-slate-500 dark:text-slate-400',
      icon: EyeOff,
    },
  ];

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setStatusOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentStatusMeta =
    statusOptions.find((s) => s.value === (user?.status ?? 'Online')) ??
    statusOptions[0];
  const StatusIcon = currentStatusMeta.icon;
  const activeNickname = user
    ? sanitizePublicNickname(user.nickname, user.id, isPlatformOwner)
    : '';
  const activeInitials = activeNickname ? computeInitials(activeNickname) : '';

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F131C] px-4 lg:px-5 flex items-center justify-between gap-3 lg:gap-5 z-30">
      {/* Zone 1: Brand & Directory Return */}
      <div className="flex items-center gap-4 min-w-0 shrink-0">
        <TalkStageLogo onClick={onNavigateHome} />
        {activeRoomTitle && (
          <div className="hidden md:flex items-center gap-2 pl-4 border-l border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('directory')}
            </button>
          </div>
        )}
      </div>

      {/* Zone 2: Global Room Search */}
      <div className="flex-1 max-w-xl">
        <div className="relative flex items-center">
          <Search
            className={`w-4 h-4 text-slate-400 dark:text-slate-500 absolute pointer-events-none ${
              dir === 'rtl' ? 'right-3' : 'left-3'
            }`}
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
              if (activeRoomTitle && e.target.value.trim().length > 0) {
                onNavigateHome();
              }
            }}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className={`w-full h-9 text-sm rounded-lg bg-slate-100 dark:bg-[#161C28] border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-colors ${
              dir === 'rtl' ? 'pr-9 pl-8' : 'pl-9 pr-8'
            }`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear room search"
              className={`absolute p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded ${
                dir === 'rtl' ? 'left-2.5' : 'right-2.5'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Zone 3: Style Store, Owner Admin Dashboard, Console, Language Switcher, Theme & Profile */}
      <div className="flex items-center gap-2 shrink-0">
        {user && onOpenStyleStore && (
          <button
            type="button"
            onClick={onOpenStyleStore}
            title={t('marketplaceTitle')}
            className="h-9 px-2.5 lg:px-3 rounded-lg border border-blue-500/35 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{t('styleStore')}</span>
          </button>
        )}

        {user && isAdmin && onToggleAdminDashboard && (
          <button
            type="button"
            onClick={onToggleAdminDashboard}
            className={`h-9 px-2.5 lg:px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              isAdminDashboardOpen
                ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-xs'
                : 'border-amber-500/45 bg-[#0A0A0A] hover:bg-zinc-900 text-amber-300'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{t('adminDashboard')}</span>
          </button>
        )}

        {user && isAdmin && (
          <button
            type="button"
            onClick={onOpenOwnerConsole}
            className="h-9 px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {isPlatformOwner ? (
              <RoyalCrownBadge size="xs" />
            ) : (
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden xl:inline">
              {isPlatformOwner ? t('ownerConsole') : t('adminPanel')}
            </span>
          </button>
        )}

        {/* Dynamic Language Switcher (English / Arabic) */}
        <button
          type="button"
          onClick={toggleLanguage}
          title={language === 'en' ? 'التبديل إلى العربية' : 'Switch to English'}
          aria-label={language === 'en' ? 'Switch to Arabic' : 'Switch to English'}
          className="h-9 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161C28] text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-blue-500" />
          <span>{t('switchLanguage')}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161C28] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            {t('signIn')}
          </button>
        ) : (
          <div className="relative" ref={dropdownRef}>
            <div className="flex items-center gap-3 h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#151B27]">
              {/* Live Credits Balance */}
              <div
                className="hidden sm:flex items-center gap-1.5 px-2 border-r border-slate-200 dark:border-slate-800"
                title="TalkStage Credits Balance"
              >
                <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {user.credits.toLocaleString()}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {t('creditsUnit')}
                </span>
              </div>

              {/* Firebase Profile Avatar, 3D Gold Crown / Red Admin Badge & Status Dropdown */}
              <button
                type="button"
                onClick={() => setStatusOpen((prev) => !prev)}
                aria-expanded={statusOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 py-1 px-1 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span className="w-7 h-7 rounded-md bg-blue-600/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-display text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden">
                  {user.avatarUrl && !avatarFailed ? (
                    <img
                      src={user.avatarUrl}
                      alt={activeNickname}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    activeInitials
                  )}
                </span>
                <div className="text-start leading-tight">
                  <div className="flex items-center gap-1">
                    {isPlatformOwner ? (
                      <RoyalCrownBadge size="xs" label="Platform Owner" />
                    ) : isAdmin ? (
                      <AdminRedBadge size="xs" label="Platform Admin" />
                    ) : user.isVip ? (
                      <RoyalCrownBadge size="xs" label="VIP Member" className="opacity-75" />
                    ) : null}
                    <span
                      className={`text-xs font-semibold whitespace-nowrap max-w-[120px] truncate ${getNameClass({
                        nickname: activeNickname,
                        platformRole: isPlatformOwner ? 'owner' : undefined,
                        isVip: user.isVip,
                        nickColor: user.nickColor,
                        nickGradient: user.nickGradient,
                      })}`}
                    >
                      {activeNickname}
                    </span>
                  </div>
                  <div
                    className={`flex items-center gap-1 text-[11px] font-medium ${currentStatusMeta.colorClass}`}
                  >
                    <StatusIcon className="w-3 h-3 shrink-0" />
                    <span className="whitespace-nowrap">
                      {isPlatformOwner
                        ? `${t('ownerLabel')} · ${currentStatusMeta.label}`
                        : isAdmin
                          ? `${t('adminLabel')} · ${currentStatusMeta.label}`
                          : currentStatusMeta.label}
                    </span>
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    statusOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {/* Profile & Online Status Dropdown */}
            {statusOpen && (
              <div
                role="menu"
                className={`absolute mt-1.5 w-64 rounded-lg border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#151B27] shadow-xl py-1.5 z-50 ${
                  dir === 'rtl' ? 'left-0' : 'right-0'
                }`}
              >
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold truncate ${getNameClass({
                        nickname: activeNickname,
                        platformRole: isPlatformOwner ? 'owner' : undefined,
                        isVip: user.isVip,
                        nickColor: user.nickColor,
                        nickGradient: user.nickGradient,
                      })}`}
                    >
                      {activeNickname}
                    </span>
                    {isPlatformOwner ? (
                      <RoyalCrownBadge size="xs" showLabel label="OWNER" />
                    ) : isAdmin ? (
                      <AdminRedBadge size="xs" showLabel label="ADMIN" />
                    ) : null}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 font-mono">
                    build {__BUILD_ID__}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                    <EyeOff className="w-3 h-3 shrink-0 text-blue-500/80" />
                    <span className="truncate">
                      {language === 'ar'
                        ? 'خصوصية النيك نيم مفعّلة'
                        : 'Nickname-First Privacy Active'}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {user.emailVerified
                      ? t('verifiedAccount')
                      : t('awaitingVerification')}{' '}
                    · {user.credits.toLocaleString()} {t('creditsUnit')}
                  </div>
                </div>

                <div className="px-3 pt-2 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('setPresenceStatus')}
                </div>
                {statusOptions.map((opt) => {
                  const Icon = opt.icon;
                  const selected = user.status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        onStatusChange(opt.value);
                        setStatusOpen(false);
                      }}
                      className={`w-full px-3 py-2 flex items-start gap-2.5 text-start transition-colors ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-500/12'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${opt.colorClass}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                          <span>{opt.label}</span>
                          {selected && (
                            <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                              {t('active')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {opt.description}
                        </p>
                      </div>
                    </button>
                  );
                })}

                {(onOpenProfileSettings || onOpenStyleStore) && (
                  <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800 px-1.5 space-y-0.5">
                    {onOpenProfileSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusOpen(false);
                          onOpenProfileSettings();
                        }}
                        className="w-full px-2.5 py-2 rounded-md text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <UserCog className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          <span className="truncate">
                            {t('stageProfileSettings')}
                          </span>
                        </span>
                        {user.profileLocked && (
                          <Lock
                            className="w-3 h-3 text-amber-400 shrink-0"
                            aria-label={t('profileLockedBadge')}
                          />
                        )}
                      </button>
                    )}
                    {onOpenStyleStore && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusOpen(false);
                          onOpenStyleStore();
                        }}
                        className="w-full px-2.5 py-2 rounded-md text-xs font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-500/10 flex items-center gap-2 transition-colors"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        {t('styleStore')}
                      </button>
                    )}
                  </div>
                )}

                {isAdmin && (
                  <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800 px-1.5 space-y-0.5">
                    {onToggleAdminDashboard && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusOpen(false);
                          onToggleAdminDashboard();
                        }}
                        className="w-full px-2.5 py-2 rounded-md text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 flex items-center gap-2 transition-colors"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        {t('adminDashboard')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setStatusOpen(false);
                        onOpenOwnerConsole();
                      }}
                      className="w-full px-2.5 py-2 rounded-md text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 flex items-center gap-2 transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      {isPlatformOwner ? t('ownerConsole') : t('adminPanel')}
                    </button>
                  </div>
                )}

                <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800 px-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-2.5 py-2 rounded-md text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t('signOut')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
