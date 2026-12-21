import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Loader2,
  Lock,
  MailCheck,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AgeRating,
  RoomCategoryValue,
  RoomCountryValue,
} from './types/talkstage';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import { LanguageProvider, useLanguage } from './contexts/LanguageContext';
import {
  seedQATestAccounts,
  useDirectMessages,
  useLivePals,
  useLiveRooms,
  useLiveSystemBroadcasts,
} from './hooks/useFirestoreRooms';
import { TopNavigation } from './components/Lobby/TopNavigation';
import { CountryDirectory } from './components/Lobby/CountryDirectory';
import LiveRoomPage from './app/room/[id]/page';
import {
  ActiveDmTarget,
  DirectMessageDrawer,
} from './components/DirectMessageDrawer';
import { CreateRoomModal } from './components/CreateRoomModal';
import { AuthModal } from './components/AuthModal';
import { OwnerControlModal } from './components/OwnerControlModal';
import { AdminDashboard } from './components/Admin/AdminDashboard';
import { CustomizationMarketplace } from './components/Marketplace/CustomizationMarketplace';
import { ProfileSettingsModal } from './components/ProfileSettingsModal';
import { ErrorBoundary } from './components/ErrorBoundary';

function parseRoomIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/room\/([a-zA-Z0-9_-]+)\/?$/);
  return match ? match[1] : null;
}

function TalkStageWorkspace() {
  const {
    authReady,
    currentUser,
    activeServerBan,
    isAccountRestricted,
    isPlatformOwner,
    isAdmin,
    platformSettings,
    signOutUser,
    updatePresenceStatus,
    updateCurrentRoomPresence,
    spendCredits,
    updateSelfProfile,
    updateSelfNickColor,
    purchaseOrEquipNickGradient,
    unlockRoomThemeForSelf,
    savePlatformSettings,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useFirebase();
  const { dir, t } = useLanguage();

  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(() =>
    parseRoomIdFromPath(window.location.pathname)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [ownerConsoleOpen, setOwnerConsoleOpen] = useState(false);
  const [adminDashboardOpen, setAdminDashboardOpen] = useState(false);
  const [styleStoreOpen, setStyleStoreOpen] = useState(false);
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [dmTarget, setDmTarget] = useState<ActiveDmTarget | null>(null);
  const [systemNotice, setSystemNotice] = useState<string | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const [dismissedGlobalTagId, setDismissedGlobalTagId] = useState<
    string | null
  >(null);

  const navigateToRoom = useCallback((roomId: string | null) => {
    setActiveRoomId(roomId);
    const targetPath = roomId ? `/room/${roomId}` : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ roomId }, '', targetPath);
    }
  }, []);

  // Support browser back/forward between Lobby (/) and Live Room (/room/[id])
  useEffect(() => {
    const handlePopState = () => {
      setActiveRoomId(parseRoomIdFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Instant room eviction if user gets locked or server-banned while inside a live room
  useEffect(() => {
    if (isAccountRestricted && activeRoomId) {
      navigateToRoom(null);
      setStyleStoreOpen(false);
      setProfileSettingsOpen(false);
      setDmTarget(null);
    }
  }, [isAccountRestricted, activeRoomId, navigateToRoom]);

  // Sync <html class="dark"> with theme toggle
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Only attach Firestore onSnapshot listeners once auth is ready & authenticated
  const listenersEnabled = authReady && Boolean(currentUser);

  const {
    rooms,
    loading: roomsLoading,
    createRoom,
    deleteRoomPermanently,
  } = useLiveRooms(listenersEnabled, currentUser, isAdmin);

  const { pals, allProfiles } = useLivePals(
    listenersEnabled,
    currentUser?.id ?? null,
    isAdmin
  );

  const systemBroadcasts = useLiveSystemBroadcasts(
    listenersEnabled,
    isPlatformOwner
  );

  const latestGlobalTag = useMemo(
    () =>
      systemBroadcasts.find((b) => b.isActive && b.scope === 'global') || null,
    [systemBroadcasts]
  );

  // Authoritative live UID -> Stage Nickname map derived exclusively from Firestore /profiles + currentUser
  const liveNicknames = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    allProfiles.forEach((p) => {
      if (p.nickname) {
        map[p.uid] = p.nickname;
      }
    });
    if (currentUser) {
      map[currentUser.id] = currentUser.nickname;
    }
    return map;
  }, [allProfiles, currentUser]);

  // Automatically verify & seed all 4 pre-registered QA test accounts (Owner, Head Admin,
  // VIP Member, Banned/Locked Test) in Firestore once per owner session for immediate live QA testing.
  const qaSeededRef = useRef(false);
  useEffect(() => {
    if (
      !listenersEnabled ||
      !isPlatformOwner ||
      !currentUser ||
      !currentUser.emailVerified ||
      qaSeededRef.current
    ) {
      return;
    }
    qaSeededRef.current = true;
    void seedQATestAccounts(currentUser.id, currentUser.nickname, {
      ownerEmail: currentUser.email,
      ownerRealName: currentUser.realName,
    });
  }, [listenersEnabled, isPlatformOwner, currentUser]);

  // Surface instant live notice when the user's credits balance changes remotely via Firestore
  // (e.g., Admin Dashboard recharge/deduction) without requiring a manual page refresh.
  const prevCreditsRef = useRef<{ uid: string; credits: number } | null>(null);
  useEffect(() => {
    if (!currentUser) {
      prevCreditsRef.current = null;
      return;
    }
    const prev = prevCreditsRef.current;
    if (prev && prev.uid === currentUser.id && prev.credits !== currentUser.credits) {
      const delta = currentUser.credits - prev.credits;
      if (delta > 0) {
        const notice = `Your balance was updated by +${delta.toLocaleString()} credits (New balance: ${currentUser.credits.toLocaleString()} cr).`;
        setSystemNotice(notice);
        // Clear it after a few seconds unless another message replaced it.
        window.setTimeout(
          () => setSystemNotice((current) => (current === notice ? null : current)),
          6000
        );
      }
    }
    prevCreditsRef.current = { uid: currentUser.id, credits: currentUser.credits };
  }, [currentUser?.id, currentUser?.credits]);

  // Surface instant live notice if an Admin locks the user's profile or overrides their nickname
  const prevProfileStateRef = useRef<{
    uid: string;
    profileLocked: boolean;
    nickname: string;
  } | null>(null);
  useEffect(() => {
    if (!currentUser) {
      prevProfileStateRef.current = null;
      return;
    }
    const prev = prevProfileStateRef.current;
    if (prev && prev.uid === currentUser.id) {
      if (!prev.profileLocked && currentUser.profileLocked) {
        setSystemNotice(t('profileLockedUserNotice'));
      } else if (prev.profileLocked && !currentUser.profileLocked) {
        setSystemNotice(
          'Platform administration has unlocked your Stage Nickname and profile settings.'
        );
      } else if (
        prev.nickname !== currentUser.nickname &&
        currentUser.profileLocked
      ) {
        setSystemNotice(
          `Your Stage Nickname was updated to "${currentUser.nickname}" and locked by administration.`
        );
      }
    }
    prevProfileStateRef.current = {
      uid: currentUser.id,
      profileLocked: currentUser.profileLocked,
      nickname: currentUser.nickname,
    };
  }, [currentUser?.id, currentUser?.profileLocked, currentUser?.nickname, t]);

  const { messages: dmMessages, sendDirectMessage } = useDirectMessages(
    currentUser,
    dmTarget?.id ?? null
  );

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId]
  );

  // If the active room was deleted by the Owner in Firestore, gracefully return to Directory
  useEffect(() => {
    if (activeRoomId && !roomsLoading && !activeRoom && currentUser) {
      navigateToRoom(null);
      setSystemNotice(
        'This room was closed or permanently deleted by a platform administrator.'
      );
    }
  }, [activeRoomId, roomsLoading, activeRoom, currentUser, navigateToRoom]);

  // Keep user's live currentRoomId / currentRoomTitle synced in /profiles/{uid}
  useEffect(() => {
    if (!currentUser || !currentUser.emailVerified || isAccountRestricted) return;
    if (activeRoom) {
      void updateCurrentRoomPresence(activeRoom.id, activeRoom.title);
    } else {
      void updateCurrentRoomPresence('', '');
    }
  }, [
    activeRoom?.id,
    activeRoom?.title,
    currentUser?.id,
    currentUser?.emailVerified,
    isAccountRestricted,
    updateCurrentRoomPresence,
  ]);

  const handleKickedOrDeleted = useCallback(
    (reason: string) => {
      navigateToRoom(null);
      setSystemNotice(reason);
    },
    [navigateToRoom]
  );

  const handleCreateRoom = useCallback(
    async (payload: {
      title: string;
      topic: string;
      category: RoomCategoryValue;
      country: RoomCountryValue;
      rating: AgeRating;
    }) => {
      const createdId = await createRoom(payload);
      if (createdId) {
        navigateToRoom(createdId);
      }
    },
    [createRoom, navigateToRoom]
  );

  const handleSignOut = useCallback(async () => {
    navigateToRoom(null);
    setDmTarget(null);
    setOwnerConsoleOpen(false);
    setAdminDashboardOpen(false);
    setStyleStoreOpen(false);
    setProfileSettingsOpen(false);
    await signOutUser();
  }, [signOutUser, navigateToRoom]);

  const restrictionMeta = useMemo(() => {
    if (!currentUser) return null;
    if (activeServerBan) {
      const typeLabel =
        activeServerBan.banType === 'server'
          ? t('banTypeServer')
          : activeServerBan.banType === 'temporary'
            ? t('banTypeTemporary')
            : t('banTypePermanent');
      return {
        isLockOnly: false,
        title: t('accountBannedTitle'),
        desc: t('accountBannedDesc'),
        typeLabel,
        reason: activeServerBan.reason || currentUser.banReason || '—',
        expiresAt: activeServerBan.expiresAt || currentUser.banExpiresAt || 0,
      };
    }
    if (currentUser.isBanned) {
      const typeLabel =
        currentUser.banType === 'server'
          ? t('banTypeServer')
          : currentUser.banType === 'temporary'
            ? t('banTypeTemporary')
            : t('banTypePermanent');
      return {
        isLockOnly: false,
        title: t('accountBannedTitle'),
        desc: t('accountBannedDesc'),
        typeLabel,
        reason: currentUser.banReason || '—',
        expiresAt: currentUser.banExpiresAt || 0,
      };
    }
    if (currentUser.isLocked) {
      return {
        isLockOnly: true,
        title: t('accountLockedTitle'),
        desc: t('accountLockedDesc'),
        typeLabel: t('banTypeLocked'),
        reason: '',
        expiresAt: 0,
      };
    }
    return null;
  }, [currentUser, activeServerBan, t]);

  return (
    <div
      dir={dir}
      className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100"
    >
      {/* Persistent Top Navigation Bar */}
      <TopNavigation
        user={currentUser}
        isPlatformOwner={isPlatformOwner}
        isAdmin={isAdmin}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onStatusChange={(st) => void updatePresenceStatus(st)}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode((prev) => !prev)}
        activeRoomTitle={activeRoom?.title ?? null}
        onNavigateHome={() => {
          setAdminDashboardOpen(false);
          navigateToRoom(null);
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        onOpenOwnerConsole={() => setOwnerConsoleOpen(true)}
        onOpenStyleStore={
          currentUser && !isAccountRestricted
            ? () => setStyleStoreOpen(true)
            : undefined
        }
        onOpenProfileSettings={
          currentUser && !isAccountRestricted
            ? () => setProfileSettingsOpen(true)
            : undefined
        }
        isAdminDashboardOpen={adminDashboardOpen && isAdmin}
        onToggleAdminDashboard={() => setAdminDashboardOpen((prev) => !prev)}
      />

      {/* Live Pinned Global Announcement Banner (managed by Platform Owner in Firestore) */}
      {currentUser &&
        !isAccountRestricted &&
        platformSettings.announcementActive &&
        platformSettings.announcementText && (
          <div className="shrink-0 px-4 py-2 bg-amber-500/12 dark:bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-semibold text-amber-800 dark:text-amber-300 shrink-0">
                {t('announcementLabel')}
              </span>
              <span className="text-slate-800 dark:text-slate-100 truncate">
                {platformSettings.announcementText}
              </span>
              {platformSettings.announcementPinnedBy && (
                <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  · {t('pinnedBy')}{' '}
                  {(platformSettings.updatedBy &&
                    liveNicknames[platformSettings.updatedBy]) ||
                    platformSettings.announcementPinnedBy}
                </span>
              )}
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setOwnerConsoleOpen(true)}
                className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline shrink-0"
              >
                {t('manage')}
              </button>
            )}
          </div>
        )}

      {/* Maintenance Notice Strip (if configured by Owner) */}
      {currentUser && !isAccountRestricted && platformSettings.maintenanceNotice && (
        <div className="shrink-0 px-4 py-1.5 bg-blue-500/10 border-b border-blue-500/25 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{platformSettings.maintenanceNotice}</span>
        </div>
      )}

      {/* Live Global System Tag Alert Banner (visible in Lobby & Directory) */}
      {currentUser &&
        !isAccountRestricted &&
        !activeRoom &&
        latestGlobalTag &&
        dismissedGlobalTagId !== latestGlobalTag.id && (
          <div
            className={`shrink-0 px-4 py-2 border-b flex items-center justify-between gap-3 text-xs ${
              latestGlobalTag.tagColor === 'crimson'
                ? 'bg-red-500/15 border-red-500/45 text-red-900 dark:text-red-100'
                : latestGlobalTag.tagColor === 'sky'
                  ? 'bg-sky-500/15 border-sky-500/45 text-sky-900 dark:text-sky-100'
                  : latestGlobalTag.tagColor === 'emerald'
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-900 dark:text-emerald-100'
                    : latestGlobalTag.tagColor === 'violet'
                      ? 'bg-violet-500/15 border-violet-500/45 text-violet-900 dark:text-violet-100'
                      : 'bg-amber-500/15 border-amber-500/45 text-amber-900 dark:text-amber-100'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                  latestGlobalTag.tagColor === 'crimson'
                    ? 'bg-red-600 text-white'
                    : latestGlobalTag.tagColor === 'sky'
                      ? 'bg-sky-600 text-white'
                      : latestGlobalTag.tagColor === 'emerald'
                        ? 'bg-emerald-600 text-white'
                        : latestGlobalTag.tagColor === 'violet'
                          ? 'bg-violet-600 text-white'
                          : 'bg-amber-500 text-zinc-950'
                }`}
              >
                {latestGlobalTag.tagLabel}
              </span>
              <span className="font-semibold truncate">
                {latestGlobalTag.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedGlobalTagId(latestGlobalTag.id)}
              aria-label="Dismiss global system tag"
              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      {/* Email Verification Prompt for Email/Password sign-ups */}
      {currentUser && !currentUser.emailVerified && !isAccountRestricted && (
        <div className="shrink-0 px-4 py-2 bg-blue-600/10 dark:bg-blue-500/15 border-b border-blue-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <MailCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="text-slate-800 dark:text-slate-200">
              {t('verifyPromptPrefix')} {t('verifyPromptSuffix')}
              {verifyFeedback && (
                <span className="mx-2 font-medium text-blue-600 dark:text-blue-300">
                  {verifyFeedback}
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                setVerifyFeedback('Verification email resent.');
              }}
              className="h-7 px-2.5 rounded-md border border-blue-500/40 text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 font-medium transition-colors"
            >
              {t('resendEmail')}
            </button>
            <button
              type="button"
              onClick={async () => {
                const verified = await refreshVerificationStatus();
                setVerifyFeedback(
                  verified ? 'Verified!' : 'Not verified yet — check your inbox.'
                );
              }}
              className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              {t('iveVerified')}
            </button>
          </div>
        </div>
      )}

      {/* System Moderation / Kick / Room Deletion Notice */}
      {systemNotice && (
        <div className="shrink-0 px-4 py-2 bg-rose-500/12 border-b border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{systemNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSystemNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-rose-500/20 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden relative">
        {!authReady ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('connecting')}
            </p>
          </div>
        ) : !currentUser ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <AuthModal isOpen={true} canClose={false} />
          </div>
        ) : isAccountRestricted && restrictionMeta ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-slate-100 dark:bg-[#080A0F]">
            <div
              className={`max-w-md w-full p-6 rounded-xl border bg-white dark:bg-[#111520] shadow-2xl space-y-4 ${
                restrictionMeta.isLockOnly
                  ? 'border-amber-500/40'
                  : 'border-rose-500/40'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl mx-auto flex items-center justify-center ${
                  restrictionMeta.isLockOnly
                    ? 'bg-amber-500/15 text-amber-500 border border-amber-500/35'
                    : 'bg-rose-500/15 text-rose-500 border border-rose-500/35'
                }`}
              >
                {restrictionMeta.isLockOnly ? (
                  <Lock className="w-6 h-6" />
                ) : (
                  <ShieldAlert className="w-6 h-6" />
                )}
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {restrictionMeta.title}
                </h2>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                  {restrictionMeta.desc}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0A0D14] border border-slate-200 dark:border-slate-800 text-start text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('banTypeLabel')}:
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {restrictionMeta.typeLabel}
                  </span>
                </div>
                {restrictionMeta.reason && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      {t('banReasonLabel')}:
                    </span>
                    <span className="text-slate-800 dark:text-slate-200 text-end">
                      {restrictionMeta.reason}
                    </span>
                  </div>
                )}
                {!restrictionMeta.isLockOnly && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t('banExpiresLabel')}:
                    </span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {restrictionMeta.expiresAt > 0
                        ? new Date(restrictionMeta.expiresAt).toLocaleString()
                        : t('banPermanent')}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold transition-colors"
              >
                {t('signOut')}
              </button>
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            {adminDashboardOpen && isAdmin ? (
              <motion.div
                key="admin-dashboard-view"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <AdminDashboard
                  currentUid={currentUser.id}
                  currentNickname={currentUser.nickname}
                  ownerEmail={currentUser.email}
                  ownerRealName={currentUser.realName}
                  isPlatformOwner={isPlatformOwner}
                  profiles={allProfiles}
                  rooms={rooms}
                  systemBroadcasts={systemBroadcasts}
                  onDeleteRoom={deleteRoomPermanently}
                  onJoinRoom={(id) => {
                    setSystemNotice(null);
                    setAdminDashboardOpen(false);
                    navigateToRoom(id);
                  }}
                  onClose={() => setAdminDashboardOpen(false)}
                />
              </motion.div>
            ) : activeRoom ? (
              <motion.div
                key={`room-${activeRoom.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <LiveRoomPage
                  room={activeRoom}
                  currentUser={currentUser}
                  allProfiles={allProfiles}
                  systemBroadcasts={systemBroadcasts}
                  liveNicknames={liveNicknames}
                  isPlatformOwner={isPlatformOwner}
                  isAdmin={isAdmin}
                  maxCamsAllowed={platformSettings.maxCamsPerRoom}
                  onLeaveRoom={() => navigateToRoom(null)}
                  onDeleteRoom={deleteRoomPermanently}
                  onSpendCredits={spendCredits}
                  onOpenDm={(target) => setDmTarget(target)}
                  onKickedNotice={handleKickedOrDeleted}
                />
              </motion.div>
            ) : (
              <motion.div
                key="directory-view"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <CountryDirectory
                  rooms={rooms}
                  loading={roomsLoading}
                  pals={pals}
                  liveNicknames={liveNicknames}
                  isAdmin={isAdmin}
                  allowRoomCreation={platformSettings.allowRoomCreation}
                  canWrite={currentUser.emailVerified}
                  searchQuery={searchQuery}
                  onClearSearch={() => setSearchQuery('')}
                  onJoinRoom={(id) => {
                    setSystemNotice(null);
                    navigateToRoom(id);
                  }}
                  onDeleteRoom={deleteRoomPermanently}
                  onOpenDm={(target) => setDmTarget(target)}
                  onOpenCreateRoom={() => setCreateRoomOpen(true)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>

      {/* Real-Time Firestore Private Message Drawer */}
      {currentUser && !isAccountRestricted && (
        <DirectMessageDrawer
          target={dmTarget}
          messages={dmMessages}
          currentUserId={currentUser.id}
          onSendMessage={(_targetId, text) => void sendDirectMessage(text)}
          onClose={() => setDmTarget(null)}
        />
      )}

      {/* Decoupled Name Colors & Room Styles Marketplace */}
      {currentUser && !isAccountRestricted && (
        <CustomizationMarketplace
          isOpen={styleStoreOpen}
          onClose={() => setStyleStoreOpen(false)}
          currentUser={currentUser}
          isPlatformOwner={isPlatformOwner}
          isAdmin={isAdmin}
          rooms={rooms}
          onUpdateNickColor={updateSelfNickColor}
          onPurchaseOrEquipGradient={purchaseOrEquipNickGradient}
          onUnlockRoomTheme={unlockRoomThemeForSelf}
        />
      )}

      {/* Stage Nickname & Profile Settings Modal (respects Admin profileLocked) */}
      {currentUser && !isAccountRestricted && (
        <ProfileSettingsModal
          isOpen={profileSettingsOpen}
          onClose={() => setProfileSettingsOpen(false)}
          currentUser={currentUser}
          isPlatformOwner={isPlatformOwner}
          isAdmin={isAdmin}
          onSaveProfile={updateSelfProfile}
        />
      )}

      {/* Create New Room Modal (writes directly to Firestore) */}
      <CreateRoomModal
        isOpen={createRoomOpen}
        onClose={() => setCreateRoomOpen(false)}
        onCreate={(payload) => void handleCreateRoom(payload)}
      />

      {/* Owner / Super Admin Control Console */}
      {currentUser && isAdmin && (
        <OwnerControlModal
          isOpen={ownerConsoleOpen}
          onClose={() => setOwnerConsoleOpen(false)}
          isPlatformOwner={isPlatformOwner}
          currentUid={currentUser.id}
          currentNickname={currentUser.nickname}
          settings={platformSettings}
          onSaveSettings={savePlatformSettings}
          rooms={rooms}
          onDeleteRoom={deleteRoomPermanently}
          profiles={allProfiles}
        />
      )}

      {/* Optional Auth Modal when triggered from TopBar */}
      <AuthModal
        isOpen={authModalOpen && !currentUser}
        canClose={true}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <FirebaseProvider>
          <TalkStageWorkspace />
        </FirebaseProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
