import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { maskEmail } from '../../lib/privacy';
import { MaskedEmail } from '../ui/MaskedEmail';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Coins,
  CreditCard,
  Eye,
  ExternalLink,
  Loader2,
  Lock,
  Megaphone,
  MinusCircle,
  Palette,
  PlusCircle,
  Power,
  Radio,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  BanType,
  ChatRoom,
  NickColorKey,
  NickGradientId,
  RoomThemeId,
  RoomTitleGradientId,
  SystemBroadcast,
  SystemTagColor,
  UserProfile,
} from '../../types/talkstage';
import { NICK_COLOR_OPTIONS } from '../../data/mockData';
import {
  CLASSIC_NAME_STYLE,
  NICK_GRADIENT_CATALOG,
  ROOM_THEME_CATALOG,
  ROOM_TITLE_GRADIENT_CATALOG,
  getNickStyleClass,
  getRoomThemeMeta,
  getRoomTitleStyleClass,
} from '../../data/customizations';
import {
  adjustUserCredits,
  adminOverrideUserProfile,
  assignUserNickCustomization,
  clearRoomBots,
  deleteSystemBroadcast,
  enforceServerBan,
  isSimulatedBotUid,
  liftServerBan,
  lookupUserByUidOrEmail,
  seedQATestAccounts,
  sendBotChatWave,
  sendSystemBroadcast,
  setPlatformUserAdmin,
  setPlatformUserLocked,
  setPlatformUserProfileLocked,
  setPlatformUserVip,
  setRoomFeatured,
  spawnRoomBots,
  toggleSystemBroadcastActive,
  updateRoomCustomization,
} from '../../hooks/useFirestoreRooms';
import { useLanguage } from '../../contexts/LanguageContext';
import { RatingBadge } from '../RatingBadge';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';
import { UserInspectorDrawer } from './UserInspectorDrawer';

interface AdminDashboardProps {
  currentUid: string;
  currentNickname: string;
  ownerEmail: string;
  ownerRealName?: string;
  isPlatformOwner: boolean;
  profiles: UserProfile[];
  rooms: ChatRoom[];
  systemBroadcasts?: SystemBroadcast[];
  onDeleteRoom: (roomId: string) => Promise<void>;
  onJoinRoom: (roomId: string) => void;
  onClose: () => void;
}

type DashboardTab =
  | 'accounts'
  | 'finance'
  | 'colorizations'
  | 'rooms'
  | 'broadcasts';
type AccountFilter = 'all' | 'owner' | 'admin' | 'vip' | 'restricted';

interface RechargeRecord {
  id: string;
  nickname: string;
  delta: number;
  newBalance: number;
  time: string;
}

const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;

const QUICK_RECHARGE_PACKS = [
  { amount: 500, usd: '$5' },
  { amount: 1500, usd: '$15' },
  { amount: 5000, usd: '$45' },
  { amount: 10000, usd: '$85' },
];

const BAN_DURATION_PRESETS = [
  { hours: 1, labelEn: '1 Hour', labelAr: 'ساعة واحدة' },
  { hours: 24, labelEn: '24 Hours', labelAr: '24 ساعة' },
  { hours: 168, labelEn: '7 Days', labelAr: '7 أيام' },
  { hours: 720, labelEn: '30 Days', labelAr: '30 يوماً' },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUid,
  currentNickname,
  ownerEmail,
  ownerRealName,
  isPlatformOwner,
  profiles,
  rooms,
  systemBroadcasts = [],
  onDeleteRoom,
  onJoinRoom,
  onClose,
}) => {
  const { language, dir, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<DashboardTab>('accounts');

  // Primary Global Search + Status Filters + Pagination state
  const [accountSearch, setAccountSearch] = useState('');
  const deferredSearch = useDeferredValue(accountSearch);
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [directLookupLoading, setDirectLookupLoading] = useState(false);

  // Slide-over Drawer target (null = closed)
  const [drawerUserUid, setDrawerUserUid] = useState<string | null>(null);
  const [directLookupProfile, setDirectLookupProfile] =
    useState<UserProfile | null>(null);

  // Secondary tabs state
  const [roomSearch, setRoomSearch] = useState('');
  const [selectedFinanceUid, setSelectedFinanceUid] = useState<string>(
    () => profiles[0]?.uid || currentUid
  );
  const [selectedColorUserUid, setSelectedColorUserUid] = useState<string>(
    () => profiles[0]?.uid || currentUid
  );
  const [selectedColorRoomId, setSelectedColorRoomId] = useState<string>(
    () => rooms[0]?.id || ''
  );

  // System Tag Broadcast composer state (Platform Owner)
  const [broadcastTagLabel, setBroadcastTagLabel] = useState('OWNER ALERT');
  const [broadcastTagColor, setBroadcastTagColor] =
    useState<SystemTagColor>('gold');
  const [broadcastScope, setBroadcastScope] = useState<'global' | 'room'>(
    'global'
  );
  const [broadcastTargetRoomId, setBroadcastTargetRoomId] = useState<string>(
    () => rooms[0]?.id || ''
  );
  const [broadcastMessage, setBroadcastMessage] = useState('');

  // Finance state
  const [customAmount, setCustomAmount] = useState('1000');
  const [rechargeHistory, setRechargeHistory] = useState<RechargeRecord[]>([]);

  // Server Ban enforcement modal state
  const [banModalTarget, setBanModalTarget] = useState<UserProfile | null>(
    null
  );
  const [banMode, setBanMode] = useState<Exclude<BanType, 'none'>>('server');
  const [banDurationHours, setBanDurationHours] = useState<number>(24);
  const [banReason, setBanReason] = useState('');

  // QA Restriction Screen Simulator modal
  const [previewRestrictedUser, setPreviewRestrictedUser] =
    useState<UserProfile | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => setStatusBanner(null), 3500);
  };

  // Reset pagination to page 1 when search, filter, or page size changes
  useEffect(() => {
    setCurrentPage(1);
  }, [deferredSearch, accountFilter, pageSize]);

  // Live metrics derived from Firestore collections
  const metrics = useMemo(() => {
    const totalCredits = profiles.reduce((acc, p) => acc + (p.credits || 0), 0);
    const vipAccounts = profiles.filter(
      (p) => p.isVip && p.platformRole === 'member'
    ).length;
    const adminAccounts = profiles.filter(
      (p) => p.platformRole === 'admin' || p.platformRole === 'owner'
    ).length;
    const bannedAccounts = profiles.filter((p) => p.isBanned).length;
    const lockedAccounts = profiles.filter((p) => p.isLocked).length;
    const restrictedTotal = profiles.filter(
      (p) => p.isBanned || p.isLocked
    ).length;
    const totalLiveUsers = rooms.reduce((acc, r) => acc + r.activeUsersCount, 0);
    const totalLiveCams = rooms.reduce(
      (acc, r) => acc + r.activeCamerasCount,
      0
    );
    const estimatedRevenueUsd = Math.round(totalCredits * 0.01);

    return {
      totalCredits,
      vipAccounts,
      adminAccounts,
      bannedAccounts,
      lockedAccounts,
      restrictedTotal,
      totalLiveUsers,
      totalLiveCams,
      estimatedRevenueUsd,
    };
  }, [profiles, rooms]);

  // High-performance filtered & sorted user list
  const filteredProfiles = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return [...profiles]
      .filter((p) => {
        if (accountFilter === 'owner' && p.platformRole !== 'owner') {
          return false;
        }
        if (accountFilter === 'admin' && p.platformRole !== 'admin') {
          return false;
        }
        if (
          accountFilter === 'vip' &&
          (!p.isVip || p.platformRole !== 'member')
        ) {
          return false;
        }
        if (accountFilter === 'restricted' && !p.isBanned && !p.isLocked) {
          return false;
        }
        if (!q) return true;
        return (
          p.nickname.toLowerCase().includes(q) ||
          (p.realName || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q) ||
          p.uid.toLowerCase().includes(q) ||
          p.platformRole.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<string, number> = { owner: 0, superAdmin: 1, admin: 2, member: 3 };
        if (order[a.platformRole] !== order[b.platformRole]) {
          return order[a.platformRole] - order[b.platformRole];
        }
        if (a.isBanned !== b.isBanned) return a.isBanned ? -1 : 1;
        return a.nickname.localeCompare(b.nickname);
      });
  }, [profiles, deferredSearch, accountFilter]);

  // Pagination slice (20 users/page default)
  const totalPages = Math.max(1, Math.ceil(filteredProfiles.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * pageSize;
  const paginatedProfiles = useMemo(
    () => filteredProfiles.slice(pageStartIndex, pageStartIndex + pageSize),
    [filteredProfiles, pageStartIndex, pageSize]
  );

  // Live reactive drawer profile (falls back to direct Firestore lookup if outside local window)
  const drawerProfile = useMemo(() => {
    if (!drawerUserUid) return null;
    const live = profiles.find((p) => p.uid === drawerUserUid);
    if (live) return live;
    if (directLookupProfile && directLookupProfile.uid === drawerUserUid) {
      return directLookupProfile;
    }
    return null;
  }, [drawerUserUid, profiles, directLookupProfile]);

  const selectedFinanceUser = useMemo(
    () =>
      profiles.find((p) => p.uid === selectedFinanceUid) || profiles[0] || null,
    [profiles, selectedFinanceUid]
  );

  const selectedColorUser = useMemo(
    () =>
      profiles.find((p) => p.uid === selectedColorUserUid) ||
      profiles[0] ||
      null,
    [profiles, selectedColorUserUid]
  );

  const selectedColorRoom = useMemo(
    () => rooms.find((r) => r.id === selectedColorRoomId) || rooms[0] || null,
    [rooms, selectedColorRoomId]
  );

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return rooms.filter((r) =>
      q
        ? `${r.title} ${r.category} ${r.country || ''} ${r.ownerName}`
            .toLowerCase()
            .includes(q)
        : true
    );
  }, [rooms, roomSearch]);

  // Direct Firestore UID / Email lookup on Search submit (scales to millions of users)
  const handleDirectSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = accountSearch.trim();
    if (!q) return;

    // If a single exact match is already in the filtered list, open its drawer immediately
    if (filteredProfiles.length === 1) {
      setDrawerUserUid(filteredProfiles[0].uid);
      return;
    }

    const exactLocal = profiles.find(
      (p) =>
        p.uid.toLowerCase() === q.toLowerCase() ||
        (p.email || '').toLowerCase() === q.toLowerCase()
    );
    if (exactLocal) {
      setDrawerUserUid(exactLocal.uid);
      return;
    }

    // Otherwise perform an indexed direct Firestore get()/where() lookup
    setDirectLookupLoading(true);
    try {
      const found = await lookupUserByUidOrEmail(q);
      if (found) {
        setDirectLookupProfile(found);
        setDrawerUserUid(found.uid);
      } else {
        showToast(
          language === 'ar'
            ? `لم يتم العثور على حساب مطابق في قاعدة البيانات لـ "${q}".`
            : `No exact UID or email match found in Firestore for "${q}".`
        );
      }
    } finally {
      setDirectLookupLoading(false);
    }
  };

  const handleResetQAAccounts = async () => {
    setBusyId('qa-seed');
    try {
      await seedQATestAccounts(currentUid, currentNickname, {
        forceReset: true,
        ownerEmail,
        ownerRealName,
      });
      showToast(
        language === 'ar'
          ? 'تمت مزامنة وإعادة ضبط حسابات الاختبار الأربعة (المالك / Admin / VIP / Banned) بنجاح في Firestore.'
          : 'All 4 QA Test Accounts (Owner, Head Admin, VIP Member, Banned/Locked Test) synced & reset in Firestore.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyCredits = async (target: UserProfile, delta: number) => {
    if (!delta || Number.isNaN(delta)) return;
    setBusyId(`credits-${target.uid}`);
    try {
      const nextBalance = await adjustUserCredits(
        target.uid,
        target.credits,
        delta
      );
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      setRechargeHistory((prev) => [
        {
          id: `tx-${Date.now()}`,
          nickname: target.nickname,
          delta,
          newBalance: nextBalance,
          time,
        },
        ...prev.slice(0, 11),
      ]);
      showToast(
        language === 'ar'
          ? delta > 0
            ? `تم شحن ${delta.toLocaleString()} نقطة لحساب ${target.nickname} (الرصيد الجديد: ${nextBalance.toLocaleString()}).`
            : `تم خصم ${Math.abs(delta).toLocaleString()} نقطة من حساب ${target.nickname} (الرصيد الجديد: ${nextBalance.toLocaleString()}).`
          : delta > 0
            ? `Recharged +${delta.toLocaleString()} cr to ${target.nickname} (New balance: ${nextBalance.toLocaleString()} cr).`
            : `Deducted ${Math.abs(delta).toLocaleString()} cr from ${target.nickname} (New balance: ${nextBalance.toLocaleString()} cr).`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleLock = async (target: UserProfile) => {
    setBusyId(`lock-${target.uid}`);
    try {
      const nextLocked = !target.isLocked;
      await setPlatformUserLocked(target.uid, nextLocked);
      showToast(
        language === 'ar'
          ? nextLocked
            ? `تم قفل وتجميد حساب ${target.nickname} وإنهاء جلسته فوراً.`
            : `تم فتح وتنشيط حساب ${target.nickname} بنجاح.`
          : nextLocked
            ? `Locked/frozen ${target.nickname}'s account and revoked active session.`
            : `Activated and unlocked ${target.nickname}'s account.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleProfileLock = async (target: UserProfile) => {
    setBusyId(`profile-lock-${target.uid}`);
    try {
      const nextLocked = !target.profileLocked;
      await setPlatformUserProfileLocked(target.uid, nextLocked);
      if (directLookupProfile && directLookupProfile.uid === target.uid) {
        setDirectLookupProfile({
          ...directLookupProfile,
          profileLocked: nextLocked,
        });
      }
      showToast(
        language === 'ar'
          ? nextLocked
            ? `تم تثبيت النيك نيم وبيانات الملف لحساب ${target.nickname} — لا يمكن للمستخدم تعديلها حتى يتم فتحها من الإدارة.`
            : `تم إلغاء تثبيت النيك نيم لحساب ${target.nickname}.`
          : nextLocked
            ? `Locked Nickname & Profile edits for ${target.nickname}.`
            : `Unlocked Nickname & Profile edits for ${target.nickname}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminOverrideNickname = async (
    target: UserProfile,
    nextNickname: string
  ) => {
    setBusyId(`override-nick-${target.uid}`);
    try {
      await adminOverrideUserProfile(target.uid, {
        nickname: nextNickname,
        lockProfile: true,
        currentRoomId: target.currentRoomId || undefined,
      });
      if (directLookupProfile && directLookupProfile.uid === target.uid) {
        setDirectLookupProfile({
          ...directLookupProfile,
          nickname: nextNickname,
          profileLocked: true,
        });
      }
      showToast(
        language === 'ar'
          ? `تم تغيير النيك نيم إلى "${nextNickname}" وتثبيت البيانات بشكل دائم حتى يتم فتحها من الإدارة.`
          : `Overrode Stage Nickname to "${nextNickname}" and permanently locked profile edits.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleExecuteBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banModalTarget) return;
    setBusyId(`ban-${banModalTarget.uid}`);
    try {
      await enforceServerBan({
        targetUid: banModalTarget.uid,
        targetNickname: banModalTarget.nickname,
        banType: banMode,
        reason: banReason,
        durationHours: banMode === 'temporary' ? banDurationHours : 0,
        bannedByUid: currentUid,
        bannedByName: currentNickname,
      });
      showToast(
        language === 'ar'
          ? `تم تنفيذ الحظر (${banMode}) على ${banModalTarget.nickname} وإنهاء جلسته فوراً.`
          : `Enforced ${banMode} ban on ${banModalTarget.nickname} and revoked active session.`
      );
      setBanModalTarget(null);
      setBanReason('');
    } finally {
      setBusyId(null);
    }
  };

  const handleLiftBan = async (target: UserProfile) => {
    setBusyId(`unban-${target.uid}`);
    try {
      await liftServerBan(target.uid);
      if (target.isLocked) {
        await setPlatformUserLocked(target.uid, false);
      }
      showToast(
        language === 'ar'
          ? `تم رفع الحظر واستعادة صلاحيات الدخول لحساب ${target.nickname}.`
          : `Unbanned and restored full session access for ${target.nickname}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVip = async (target: UserProfile) => {
    setBusyId(`vip-${target.uid}`);
    try {
      await setPlatformUserVip(target.uid, !target.isVip);
      showToast(
        language === 'ar'
          ? `تم تحديث حالة VIP لحساب ${target.nickname}.`
          : `Updated VIP status for ${target.nickname}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAdmin = async (target: UserProfile) => {
    setBusyId(`admin-${target.uid}`);
    try {
      const promote = target.platformRole !== 'admin';
      await setPlatformUserAdmin(target.uid, promote, currentUid);
      showToast(
        language === 'ar'
          ? promote
            ? `تم ترقية ${target.nickname} إلى مشرف.`
            : `تم سحب صلاحية المشرف من ${target.nickname}.`
          : promote
            ? `Promoted ${target.nickname} to Head Admin.`
            : `Revoked Admin role from ${target.nickname}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const renderBanBadge = (p: UserProfile) => {
    if (p.isBanned) {
      const label =
        p.banType === 'server'
          ? language === 'ar'
            ? 'حظر سيرفر'
            : 'SERVER BAN'
          : p.banType === 'temporary'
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
    if (p.isLocked) {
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

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const RowChevron = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const showingFrom = filteredProfiles.length === 0 ? 0 : pageStartIndex + 1;
  const showingTo = Math.min(
    pageStartIndex + pageSize,
    filteredProfiles.length
  );

  return (
    <div
      dir={dir}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0A0A0A] text-white"
    >
      {/* Top Enterprise Admin Control Center Header */}
      <header className="shrink-0 px-5 lg:px-7 py-4 border-b border-zinc-800/90 bg-[#0E0E11] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/12 border border-amber-500/40 flex items-center justify-center shrink-0">
            {isPlatformOwner ? (
              <RoyalCrownBadge size="md" />
            ) : (
              <AdminRedBadge size="md" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-lg font-bold text-white tracking-tight">
                {t('adminTitle')}
              </h1>
              {isPlatformOwner ? (
                <RoyalCrownBadge size="xs" showLabel label="PLATFORM OWNER" />
              ) : (
                <AdminRedBadge size="xs" showLabel label="PLATFORM ADMIN" />
              )}
            </div>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {t('adminSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isPlatformOwner && (
            <button
              type="button"
              disabled={busyId === 'qa-seed'}
              onClick={() => void handleResetQAAccounts()}
              className="h-9 px-3.5 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {language === 'ar'
                ? 'إعادة ضبط حسابات QA'
                : 'Reset QA Test Accounts'}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold text-zinc-100 inline-flex items-center gap-2 transition-colors"
          >
            <BackIcon className="w-3.5 h-3.5" />
            {t('backToTalkStage')}
          </button>
        </div>
      </header>

      {/* Scrollable Dashboard Workspace */}
      <div className="flex-1 overflow-y-auto px-5 lg:px-7 py-5 space-y-5">
        {/* نظام إحصائيات الأرباح السريعة */}
        <section
          aria-label="Platform KPIs"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
        >
          <div className="rounded-xl border border-amber-500/30 bg-[#111114] p-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                {t('kpiCreditsTitle')}
              </p>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-400">
                {metrics.totalCredits.toLocaleString()}{' '}
                <span className="text-sm font-semibold">{t('creditsUnit')}</span>
              </div>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-zinc-400">
                ≈ ${metrics.estimatedRevenueUsd.toLocaleString()} est.
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-500/12 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                {t('kpiUsersTitle')}
              </p>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                {profiles.length.toLocaleString()}
              </div>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-zinc-400">
                {metrics.adminAccounts} {t('adminLabel')} ·{' '}
                {metrics.vipAccounts} VIP
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-500/12 border border-blue-500/35 flex items-center justify-center text-sky-400 shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                {t('kpiRoomsTitle')}
              </p>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-sky-400">
                {rooms.length}
              </div>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-zinc-400">
                {metrics.totalLiveUsers} {t('activeUsers')} ·{' '}
                {metrics.totalLiveCams} {t('liveCams')}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-500/12 border border-blue-500/35 flex items-center justify-center text-sky-400 shrink-0">
              <Radio className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-xl border border-red-500/30 bg-[#111114] p-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                {t('kpiRestrictedTitle')}
              </p>
              <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-red-400">
                {metrics.restrictedTotal}
              </div>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-zinc-400">
                {metrics.lockedAccounts} {t('lockedStatus')} ·{' '}
                {metrics.bannedAccounts} {t('bannedStatus')}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-red-500/12 border border-red-500/35 flex items-center justify-center text-red-400 shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
        </section>

        {/* Live Action Feedback Toast */}
        {statusBanner && (
          <div className="px-4 py-2.5 rounded-xl bg-blue-500/12 border border-blue-500/40 text-xs font-medium text-sky-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{statusBanner}</span>
          </div>
        )}

        {/* Dedicated 5-Section Navigation */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex items-center gap-2 border-b border-zinc-800 pb-3 overflow-x-auto"
        >
          {(
            [
              {
                id: 'accounts' as const,
                label: t('tabAccounts'),
                count: profiles.length,
                icon: Users,
              },
              {
                id: 'finance' as const,
                label: t('tabFinance'),
                count: rechargeHistory.length,
                icon: CreditCard,
              },
              {
                id: 'colorizations' as const,
                label: t('tabColorizations'),
                count: NICK_GRADIENT_CATALOG.length - 1,
                icon: Palette,
                // Free dye colors are switched off (Paltalk style), so the tab is hidden too.
                hidden: CLASSIC_NAME_STYLE,
              },
              {
                id: 'rooms' as const,
                label: t('tabRooms'),
                count: rooms.length,
                icon: Radio,
              },
              ...(isPlatformOwner
                ? [
                    {
                      id: 'broadcasts' as const,
                      label: t('tabBroadcasts'),
                      count: systemBroadcasts.filter((b) => b.isActive).length,
                      icon: Megaphone,
                    },
                  ]
                : []),
            ]
          )
            .filter((tab) => !('hidden' in tab && tab.hidden))
            .map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#111114] border-zinc-800 text-zinc-300 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded bg-black/50 text-zinc-300">
                  {tab.count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: SCALABLE GLOBAL SEARCH + PAGINATED DATA TABLE + SLIDE-OVER DRAWER */}
        {activeTab === 'accounts' && (
          <div className="space-y-4">
            {/* Primary Global Search Bar & Status Filters */}
            <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-3">
              <form
                onSubmit={(e) => void handleDirectSearchSubmit(e)}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <div className="relative flex-1">
                  <Search
                    className={`w-4 h-4 text-amber-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                      dir === 'rtl' ? 'right-3.5' : 'left-3.5'
                    }`}
                  />
                  <input
                    type="text"
                    value={accountSearch}
                    onChange={(e) => setAccountSearch(e.target.value)}
                    placeholder={t('globalSearchPlaceholder')}
                    aria-label={t('globalSearchPlaceholder')}
                    className={`w-full h-11 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500/60 transition-colors ${
                      dir === 'rtl' ? 'pr-10 pl-9' : 'pl-10 pr-9'
                    }`}
                  />
                  {accountSearch && (
                    <button
                      type="button"
                      onClick={() => setAccountSearch('')}
                      aria-label="Clear lookup"
                      className={`absolute top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white ${
                        dir === 'rtl' ? 'left-2.5' : 'right-2.5'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={directLookupLoading || !accountSearch.trim()}
                  className="h-11 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {directLookupLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  {language === 'ar' ? 'بحث مباشر' : 'Direct Lookup'}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {(
                    [
                      {
                        id: 'all',
                        label: language === 'ar' ? 'الكل' : 'All',
                        count: profiles.length,
                      },
                      {
                        id: 'owner',
                        label: language === 'ar' ? 'المالك' : 'Owner',
                        count: profiles.filter((p) => p.platformRole === 'owner')
                          .length,
                      },
                      {
                        id: 'admin',
                        label: language === 'ar' ? 'المشرفون' : 'Admins',
                        count: profiles.filter((p) => p.platformRole === 'admin')
                          .length,
                      },
                      {
                        id: 'vip',
                        label: 'VIP',
                        count: metrics.vipAccounts,
                      },
                      {
                        id: 'restricted',
                        label:
                          language === 'ar' ? 'محظور / مقفل' : 'Banned / Locked',
                        count: metrics.restrictedTotal,
                      },
                    ] as const
                  ).map((f) => {
                    const active = accountFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setAccountFilter(f.id)}
                        className={`h-8 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? f.id === 'restricted'
                              ? 'border-red-500/60 bg-red-500/15 text-red-300'
                              : f.id === 'owner'
                                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                                : 'border-blue-500/60 bg-blue-500/15 text-sky-300'
                            : 'border-zinc-800 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {f.label}{' '}
                        <span className="font-mono text-[10px] opacity-80">
                          ({f.count.toLocaleString()})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" />
                  <span>
                    {language === 'ar'
                      ? 'انقر على أي صف لفتح لوحة التحكم الكاملة بالحساب'
                      : 'Click any user row to open the full Account Control Drawer'}
                  </span>
                </div>
              </div>
            </div>

            {/* High-Performance Paginated Accounts Data Table */}
            <div className="rounded-xl border border-zinc-800 bg-[#111114] overflow-hidden">
              <div className="overflow-x-auto">
                <table
                  className={`w-full border-collapse min-w-[760px] ${
                    dir === 'rtl' ? 'text-right' : 'text-left'
                  }`}
                >
                  <thead className="bg-[#151519] border-b border-zinc-800 text-[11px] text-zinc-400">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">
                        {language === 'ar'
                          ? 'النيك نيم / الاسم الحقيقي / البريد (للإدارة فقط)'
                          : 'Nickname / Real Name / Email (Admins Only)'}
                      </th>
                      <th className="py-2.5 px-3 font-semibold">
                        {language === 'ar' ? 'الرتبة' : 'Role'}
                      </th>
                      <th className="py-2.5 px-3 font-semibold">
                        {t('balanceLabel')}
                      </th>
                      <th className="py-2.5 px-3 font-semibold">
                        {t('statusLabel')}
                      </th>
                      <th
                        className={`py-2.5 px-4 font-semibold ${
                          dir === 'rtl' ? 'text-left' : 'text-right'
                        }`}
                      >
                        {language === 'ar' ? 'إدارة' : 'Manage'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 text-xs">
                    {paginatedProfiles.map((p) => {
                      const isSelf = p.uid === currentUid;
                      const isDrawerOpenForRow = drawerUserUid === p.uid;
                      return (
                        <tr
                          key={p.uid}
                          tabIndex={0}
                          onClick={() => setDrawerUserUid(p.uid)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDrawerUserUid(p.uid);
                            }
                          }}
                          className={`group cursor-pointer transition-colors focus:outline-none focus:bg-amber-500/10 ${
                            isDrawerOpenForRow
                              ? 'bg-amber-500/10'
                              : 'hover:bg-zinc-900/70'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 text-white font-display text-xs font-bold flex items-center justify-center overflow-hidden shrink-0">
                                {p.avatarUrl ? (
                                  <img
                                    src={p.avatarUrl}
                                    alt={p.nickname}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  p.initials
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {p.platformRole === 'owner' ? (
                                    <RoyalCrownBadge size="xs" />
                                  ) : p.platformRole === 'admin' ? (
                                    <AdminRedBadge size="xs" />
                                  ) : null}
                                  <span
                                    className={`font-semibold truncate ${getNickStyleClass(
                                      p.nickColor,
                                      p.nickGradient
                                    )}`}
                                  >
                                    {p.nickname}
                                    {isSelf
                                      ? language === 'ar'
                                        ? ' (أنت)'
                                        : ' (You)'
                                      : ''}
                                  </span>
                                  {isSimulatedBotUid(p.uid) && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[9px] font-bold shrink-0">
                                      <Bot className="w-2.5 h-2.5" />
                                      BOT
                                    </span>
                                  )}
                                  {p.profileLocked && (
                                    <span
                                      title={t('profileLockedTitle')}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[9px] font-bold shrink-0"
                                    >
                                      <Lock className="w-2.5 h-2.5" />
                                      {t('profileLockedBadge')}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400 truncate max-w-[340px]">
                                  {p.realName ? (
                                    <span className="font-sans text-zinc-300">
                                      {p.realName} ·{' '}
                                    </span>
                                  ) : null}
                                  {p.email ? (
                                    <>
                                      <MaskedEmail email={p.email} /> ·{' '}
                                    </>
                                  ) : null}
                                  <span className="text-zinc-500">{p.uid}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {p.platformRole === 'owner' ? (
                              <RoyalCrownBadge
                                size="xs"
                                showLabel
                                label="OWNER"
                              />
                            ) : p.platformRole === 'admin' ? (
                              <AdminRedBadge
                                size="xs"
                                showLabel
                                label="ADMIN"
                              />
                            ) : p.isVip ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-sky-300 text-[11px] font-semibold">
                                <Sparkles className="w-3 h-3" />
                                VIP
                              </span>
                            ) : (
                              <span className="text-zinc-400">
                                {language === 'ar' ? 'عضو' : 'Member'}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
                            {p.credits.toLocaleString()} {t('creditsUnit')}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {renderBanBadge(p)}
                          </td>

                          <td
                            className={`py-3 px-4 whitespace-nowrap ${
                              dir === 'rtl' ? 'text-left' : 'text-right'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 group-hover:text-amber-300 transition-colors">
                              <span>
                                {language === 'ar' ? 'تحكم' : 'Inspect'}
                              </span>
                              <RowChevron className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}

                    {paginatedProfiles.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-12 text-center text-xs text-zinc-500"
                        >
                          {language === 'ar'
                            ? 'لا توجد حسابات مطابقة لنتيجة البحث الحالية. اضغط "بحث مباشر" للبحث المباشر بالبريد أو UID في Firestore.'
                            : 'No accounts match the current filter. Press "Direct Lookup" to query Firestore directly by exact email or UID.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Production Pagination Footer */}
              <div className="px-4 py-3 border-t border-zinc-800 bg-[#141418] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 text-zinc-400">
                  <span className="font-mono tabular-nums">
                    {language === 'ar'
                      ? `عرض ${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} من ${filteredProfiles.length.toLocaleString()}`
                      : `Showing ${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} of ${filteredProfiles.length.toLocaleString()}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="admin-page-size"
                      className="text-[11px] text-zinc-500"
                    >
                      {language === 'ar' ? 'صفوف/صفحة:' : 'Rows:'}
                    </label>
                    <select
                      id="admin-page-size"
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="h-7 px-2 rounded-md bg-[#0A0A0A] border border-zinc-700 font-mono text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-amber-500/60"
                    >
                      {PAGE_SIZE_OPTIONS.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage(1)}
                    aria-label="First page"
                    className="h-8 w-8 rounded-md border border-zinc-800 bg-[#0A0A0A] hover:bg-zinc-900 disabled:opacity-35 inline-flex items-center justify-center text-zinc-300 transition-colors"
                  >
                    {dir === 'rtl' ? (
                      <ChevronsRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronsLeft className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="h-8 px-2.5 rounded-md border border-zinc-800 bg-[#0A0A0A] hover:bg-zinc-900 disabled:opacity-35 inline-flex items-center gap-1 text-zinc-300 transition-colors"
                  >
                    {dir === 'rtl' ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronLeft className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {language === 'ar' ? 'السابق' : 'Prev'}
                    </span>
                  </button>

                  <span className="px-2.5 font-mono text-xs tabular-nums text-zinc-300">
                    {language === 'ar'
                      ? `صفحة ${safePage} / ${totalPages}`
                      : `Page ${safePage} / ${totalPages}`}
                  </span>

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    aria-label="Next page"
                    className="h-8 px-2.5 rounded-md border border-zinc-800 bg-[#0A0A0A] hover:bg-zinc-900 disabled:opacity-35 inline-flex items-center gap-1 text-zinc-300 transition-colors"
                  >
                    <span className="hidden sm:inline">
                      {language === 'ar' ? 'التالي' : 'Next'}
                    </span>
                    {dir === 'rtl' ? (
                      <ChevronLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage(totalPages)}
                    aria-label="Last page"
                    className="h-8 w-8 rounded-md border border-zinc-800 bg-[#0A0A0A] hover:bg-zinc-900 disabled:opacity-35 inline-flex items-center justify-center text-zinc-300 transition-colors"
                  >
                    {dir === 'rtl' ? (
                      <ChevronsLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronsRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: FINANCIALS & SIMPLE PRICING (CLEANLY SEPARATED FROM MODERATION) */}
        {activeTab === 'finance' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-zinc-800 bg-[#111114] p-5 space-y-5">
              <div>
                <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  {t('tabFinance')}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">{t('financeDesc')}</p>
              </div>

              <div>
                <label
                  htmlFor="admin-finance-user"
                  className="block text-xs font-semibold text-zinc-300 mb-1.5"
                >
                  {t('selectTargetUser')}
                </label>
                <select
                  id="admin-finance-user"
                  value={selectedFinanceUser?.uid || ''}
                  onChange={(e) => setSelectedFinanceUid(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                >
                  {profiles.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.nickname} {p.email ? `(${maskEmail(p.email)})` : ''} —{' '}
                      {p.credits.toLocaleString()} {t('creditsUnit')}
                    </option>
                  ))}
                </select>
              </div>

              {selectedFinanceUser && (
                <>
                  <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/8 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-zinc-300">
                        {t('balanceLabel')}:{' '}
                        <strong className="text-white">
                          {selectedFinanceUser.nickname}
                        </strong>
                      </div>
                      <div className="font-mono text-xl font-bold tabular-nums text-amber-400 mt-0.5">
                        {selectedFinanceUser.credits.toLocaleString()}{' '}
                        {t('creditsUnit')}
                      </div>
                    </div>
                    <Coins className="w-7 h-7 text-amber-400/70" />
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-zinc-300 mb-2">
                      {t('quickRechargePacks')}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {QUICK_RECHARGE_PACKS.map((pack) => (
                        <button
                          key={pack.amount}
                          type="button"
                          disabled={
                            busyId === `credits-${selectedFinanceUser.uid}`
                          }
                          onClick={() =>
                            void handleApplyCredits(
                              selectedFinanceUser,
                              pack.amount
                            )
                          }
                          className="p-3 rounded-lg border border-zinc-800 bg-[#0A0A0A] hover:border-amber-500/60 hover:bg-amber-500/10 text-center transition-colors disabled:opacity-45"
                        >
                          <div className="font-mono text-xs font-bold text-amber-300">
                            +{pack.amount.toLocaleString()} {t('creditsUnit')}
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                            {pack.usd}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-zinc-800">
                    <label
                      htmlFor="admin-custom-credits"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      {t('customAmountLabel')}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="admin-custom-credits"
                        type="number"
                        min={1}
                        max={500000}
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 font-mono text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      />
                      <button
                        type="button"
                        disabled={
                          busyId === `credits-${selectedFinanceUser.uid}`
                        }
                        onClick={() =>
                          void handleApplyCredits(
                            selectedFinanceUser,
                            Math.abs(Number(customAmount) || 0)
                          )
                        }
                        className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        {t('addCoinsBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyId === `credits-${selectedFinanceUser.uid}`
                        }
                        onClick={() =>
                          void handleApplyCredits(
                            selectedFinanceUser,
                            -Math.abs(Number(customAmount) || 0)
                          )
                        }
                        className="h-9 px-3.5 rounded-lg border border-red-500/40 bg-red-500/12 hover:bg-red-500/25 text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45"
                      >
                        <MinusCircle className="w-3.5 h-3.5" />
                        {t('deductCoinsBtn')}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="lg:col-span-5 rounded-xl border border-zinc-800 bg-[#111114] p-5 flex flex-col">
              <h3 className="font-display text-sm font-bold text-white mb-1">
                {t('sessionTransactions')}
              </h3>
              <p className="text-xs text-zinc-400 mb-4">
                {language === 'ar'
                  ? 'يتم حفظ جميع تعديلات الرصيد فوراً في Firestore'
                  : 'All credit adjustments sync immediately to Firestore'}
              </p>

              {rechargeHistory.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-zinc-500">
                  <Wallet className="w-8 h-8 mb-2 opacity-50" />
                  <p className="text-xs text-zinc-400">
                    {t('noTransactionsYet')}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {rechargeHistory.map((tx) => (
                    <div
                      key={tx.id}
                      className="p-3 rounded-lg bg-[#0A0A0A] border border-zinc-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {tx.nickname}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400">
                          {t('balanceLabel')}: {tx.newBalance.toLocaleString()}{' '}
                          {t('creditsUnit')}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className={`font-mono font-bold tabular-nums ${
                            tx.delta >= 0 ? 'text-sky-400' : 'text-red-400'
                          }`}
                        >
                          {tx.delta >= 0 ? '+' : ''}
                          {tx.delta.toLocaleString()} {t('creditsUnit')}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          {tx.time}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: STREAMLINED NICKNAME & ROOM CUSTOMIZATION RULES */}
        {activeTab === 'colorizations' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Assign Nickname Color & Gradient to any User */}
            <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
              <div>
                <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Palette className="w-4 h-4 text-sky-400" />
                  {t('assignGradientUser')}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  {language === 'ar'
                    ? 'تخصيص أنماط وألوان الأسماء (ذهبي للمالك، أحمر للإدارة، أزرق لـ VIP).'
                    : 'Assign curated enterprise nickname colors and gradients (Gold, Red, Blue, Silver).'}
                </p>
              </div>

              <select
                value={selectedColorUser?.uid || ''}
                onChange={(e) => setSelectedColorUserUid(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white"
              >
                {profiles.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.nickname} ({p.platformRole})
                  </option>
                ))}
              </select>

              {selectedColorUser && (
                <>
                  <div className="p-3.5 rounded-lg bg-[#0A0A0A] border border-zinc-800 text-center">
                    <span
                      className={`font-display text-base font-bold ${getNickStyleClass(
                        selectedColorUser.nickColor,
                        selectedColorUser.nickGradient
                      )}`}
                    >
                      {selectedColorUser.nickname}
                    </span>
                  </div>

                  {/* Curated Solid Nick Colors */}
                  <div>
                    <div className="text-[11px] font-semibold text-zinc-400 mb-2">
                      {t('solidColorsTitle')}
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {NICK_COLOR_OPTIONS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={async () => {
                            await assignUserNickCustomization(
                              selectedColorUser.uid,
                              {
                                nickColor: c as NickColorKey,
                                nickGradient: 'none',
                              }
                            );
                            showToast(
                              language === 'ar'
                                ? `تم تعيين اللون ${c} لحساب ${selectedColorUser.nickname}.`
                                : `Assigned ${c} solid color to ${selectedColorUser.nickname}.`
                            );
                          }}
                          className={`px-2.5 py-2 rounded-md border text-xs font-semibold capitalize ${
                            selectedColorUser.nickColor === c &&
                            selectedColorUser.nickGradient === 'none'
                              ? 'border-blue-500 bg-blue-500/15 text-sky-300'
                              : 'border-zinc-800 bg-[#0A0A0A] text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Curated Nickname Gradients */}
                  <div>
                    <div className="text-[11px] font-semibold text-zinc-400 mb-2">
                      {t('premiumGradientsTitle')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {NICK_GRADIENT_CATALOG.map((g) => {
                        const active = selectedColorUser.nickGradient === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={async () => {
                              await assignUserNickCustomization(
                                selectedColorUser.uid,
                                {
                                  nickGradient: g.id as NickGradientId,
                                  existingUnlocked:
                                    selectedColorUser.unlockedNickGradients,
                                }
                              );
                              showToast(
                                language === 'ar'
                                  ? `تم تعيين تدرج ${g.nameAr} لحساب ${selectedColorUser.nickname}.`
                                  : `Assigned ${g.nameEn} gradient to ${selectedColorUser.nickname}.`
                              );
                            }}
                            className={`p-2.5 rounded-lg border text-start transition-colors ${
                              active
                                ? 'border-blue-500 bg-blue-500/15'
                                : 'border-zinc-800 bg-[#0A0A0A] hover:border-zinc-600'
                            }`}
                          >
                            <div
                              className="h-1.5 rounded-full mb-1.5"
                              style={{ background: g.previewBg }}
                            />
                            <div className="text-xs font-semibold text-white truncate">
                              {language === 'ar' ? g.nameAr : g.nameEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Assign Room Name Gradient & Stage Theme */}
            <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
              <div>
                <h2 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  {t('assignRoomStyleTitle')}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  {language === 'ar'
                    ? 'تطبيق فوري لشارة تدرج عنوان الغرفة وخلفية المسرح الداكنة.'
                    : 'Assign room title gradient badges and obsidian stage backdrops.'}
                </p>
              </div>

              <select
                value={selectedColorRoom?.id || ''}
                onChange={(e) => setSelectedColorRoomId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.category})
                  </option>
                ))}
              </select>

              {selectedColorRoom && (
                <>
                  <div className="p-3.5 rounded-lg bg-[#0A0A0A] border border-zinc-800 flex items-center justify-between gap-2">
                    <span
                      className={`font-display text-sm font-bold truncate ${getRoomTitleStyleClass(
                        selectedColorRoom.titleGradient
                      )}`}
                    >
                      {selectedColorRoom.title}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                      {language === 'ar'
                        ? getRoomThemeMeta(selectedColorRoom.roomTheme).nameAr
                        : getRoomThemeMeta(selectedColorRoom.roomTheme).nameEn}
                    </span>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-zinc-400 mb-2">
                      {t('roomNameGradientsTitle')}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {ROOM_TITLE_GRADIENT_CATALOG.map((rg) => {
                        const active =
                          (selectedColorRoom.titleGradient || 'none') === rg.id;
                        return (
                          <button
                            key={rg.id}
                            type="button"
                            onClick={async () => {
                              await updateRoomCustomization(
                                selectedColorRoom.id,
                                { titleGradient: rg.id as RoomTitleGradientId }
                              );
                              showToast(
                                language === 'ar'
                                  ? `تم تحديث تدرج اسم غرفة "${selectedColorRoom.title}".`
                                  : `Updated title gradient for "${selectedColorRoom.title}".`
                              );
                            }}
                            className={`p-2 rounded-lg border text-start transition-colors ${
                              active
                                ? 'border-amber-500 bg-amber-500/15'
                                : 'border-zinc-800 bg-[#0A0A0A] hover:border-zinc-600'
                            }`}
                          >
                            <div
                              className="h-1.5 rounded-full mb-1.5"
                              style={{ background: rg.previewBg }}
                            />
                            <div className="text-[11px] font-semibold text-white truncate">
                              {language === 'ar' ? rg.nameAr : rg.nameEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-zinc-400 mb-2">
                      {t('roomBackdropsTitle')}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ROOM_THEME_CATALOG.map((th) => {
                        const active =
                          (selectedColorRoom.roomTheme || 'default') === th.id;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={async () => {
                              await updateRoomCustomization(
                                selectedColorRoom.id,
                                { roomTheme: th.id as RoomThemeId }
                              );
                              showToast(
                                language === 'ar'
                                  ? `تم تحديث خلفية غرفة "${selectedColorRoom.title}".`
                                  : `Updated stage theme for "${selectedColorRoom.title}".`
                              );
                            }}
                            className={`p-2 rounded-lg border text-start transition-colors ${
                              active
                                ? 'border-amber-500 bg-amber-500/15'
                                : 'border-zinc-800 bg-[#0A0A0A] hover:border-zinc-600'
                            }`}
                          >
                            <div
                              className="h-6 rounded mb-1.5 border border-white/10"
                              style={{ background: th.swatchGradient }}
                            />
                            <div className="text-[11px] font-semibold text-white truncate">
                              {language === 'ar' ? th.nameAr : th.nameEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: ROOMS MANAGEMENT */}
        {activeTab === 'rooms' && (
          <div className="rounded-xl border border-zinc-800 bg-[#111114] overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  {t('tabRooms')}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {language === 'ar'
                    ? 'تمييز الغرف، الدخول المباشر للإشراف، أو الحذف النهائي.'
                    : 'Feature rooms, jump straight into moderation, or delete permanently.'}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  className={`w-3.5 h-3.5 text-zinc-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                    dir === 'rtl' ? 'right-3' : 'left-3'
                  }`}
                />
                <input
                  type="text"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder={
                    language === 'ar'
                      ? 'ابحث باسم الغرفة أو الدولة...'
                      : 'Search rooms or countries...'
                  }
                  className={`w-full h-9 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 ${
                    dir === 'rtl' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table
                className={`w-full border-collapse min-w-[760px] ${
                  dir === 'rtl' ? 'text-right' : 'text-left'
                }`}
              >
                <thead className="bg-[#151519] border-b border-zinc-800 text-[11px] text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">
                      {t('colRoomTitle')}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t('colCountry')} / {t('colCategory')}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-center">
                      {t('colRating')}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t('colUsers')} / {t('colCameras')}
                    </th>
                    <th
                      className={`py-2.5 px-4 font-semibold ${
                        dir === 'rtl' ? 'text-left' : 'text-right'
                      }`}
                    >
                      {language === 'ar' ? 'الإجراءات' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80 text-xs">
                  {filteredRooms.map((room) => (
                    <tr
                      key={room.id}
                      className="hover:bg-zinc-900/60 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold flex items-center gap-1.5">
                          {room.isFeatured && (
                            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                          )}
                          <span
                            className={`truncate max-w-xs ${getRoomTitleStyleClass(
                              room.titleGradient
                            )}`}
                          >
                            {room.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 truncate max-w-sm">
                          {t('hostPrefix')} {room.ownerName} · {room.topic}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-zinc-300 whitespace-nowrap">
                        {room.country || 'Global'} · {room.category}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <RatingBadge rating={room.rating} />
                      </td>

                      <td className="py-3 px-3 font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 mr-3">
                          <Users className="w-3.5 h-3.5 text-zinc-400" />
                          {room.activeUsersCount}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sky-400">
                          <Video className="w-3.5 h-3.5" />
                          {room.activeCamerasCount}
                        </span>
                      </td>

                      <td
                        className={`py-3 px-4 ${
                          dir === 'rtl' ? 'text-left' : 'text-right'
                        }`}
                      >
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            disabled={busyId === `feat-${room.id}`}
                            onClick={async () => {
                              setBusyId(`feat-${room.id}`);
                              try {
                                await setRoomFeatured(
                                  room.id,
                                  !room.isFeatured
                                );
                                showToast(
                                  language === 'ar'
                                    ? `تم تحديث تمييز غرفة "${room.title}".`
                                    : `Updated featured status for "${room.title}".`
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              room.isFeatured
                                ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-amber-500/40 hover:text-amber-300'
                            }`}
                          >
                            <Star className="w-3 h-3" />
                            {room.isFeatured
                              ? language === 'ar'
                                ? 'مميزة'
                                : 'Featured'
                              : language === 'ar'
                                ? 'تمييز'
                                : 'Feature'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJoinRoom(room.id);
                            }}
                            className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            {language === 'ar' ? 'دخول' : 'Join'}
                          </button>

                          <button
                            type="button"
                            disabled={busyId === `bots-${room.id}`}
                            onClick={async () => {
                              setBusyId(`bots-${room.id}`);
                              try {
                                const spawned = await spawnRoomBots(
                                  room.id,
                                  room.title,
                                  room.category,
                                  5,
                                  true
                                );
                                if (spawned.length > 0) {
                                  await sendBotChatWave(room.id, spawned, 2);
                                }
                                showToast(
                                  language === 'ar'
                                    ? `تم إضافة ${spawned.length} يوزر وهميين إلى "${room.title}" ومزامنتهم في لوحة التحكم.`
                                    : `Spawned ${spawned.length} simulated bots into "${room.title}" & synced to Firestore.`
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            title={t('botSimulatorTitle')}
                            className="h-7 px-2 rounded-md border border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/22 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Bot className="w-3 h-3" />
                            +5
                          </button>

                          <button
                            type="button"
                            disabled={busyId === `clear-bots-${room.id}`}
                            onClick={async () => {
                              setBusyId(`clear-bots-${room.id}`);
                              try {
                                const removed = await clearRoomBots(room.id);
                                showToast(
                                  language === 'ar'
                                    ? `تم إزالة ${removed} يوزر وهميين من "${room.title}".`
                                    : `Cleared ${removed} simulated bots from "${room.title}".`
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            title={t('clearBotsBtn')}
                            className="h-7 px-2 rounded-md border border-zinc-700 bg-zinc-900 hover:border-rose-500/40 hover:text-rose-300 text-zinc-300 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <X className="w-3 h-3" />
                            {language === 'ar' ? 'تنظيف' : 'Bots'}
                          </button>

                          {confirmDeleteId === room.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteRoom(room.id);
                                  setConfirmDeleteId(null);
                                  showToast(
                                    language === 'ar'
                                      ? `تم حذف غرفة "${room.title}" نهائياً.`
                                      : `Permanently deleted "${room.title}".`
                                  );
                                }}
                                className="h-7 px-2 rounded-md bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold"
                              >
                                {t('confirmDelete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-7 px-2 rounded-md border border-zinc-700 text-zinc-300 text-[11px]"
                              >
                                {t('cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(room.id)}
                              className="h-7 px-2.5 rounded-md border border-red-500/45 bg-red-500/12 hover:bg-red-500/25 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              {language === 'ar' ? 'حذف' : 'Delete'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: SYSTEM TAG BROADCASTING CENTER (Platform Owner Exclusive) */}
        {activeTab === 'broadcasts' && isPlatformOwner && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Composer Panel */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!broadcastMessage.trim()) return;
                setBusyId('send-broadcast');
                try {
                  const chosenRoomId =
                    broadcastScope === 'room'
                      ? broadcastTargetRoomId || rooms[0]?.id || ''
                      : '';
                  await sendSystemBroadcast({
                    scope:
                      broadcastScope === 'room' && chosenRoomId
                        ? 'room'
                        : 'global',
                    targetRoomId: chosenRoomId,
                    tagLabel: broadcastTagLabel.trim() || 'OWNER ALERT',
                    tagColor: broadcastTagColor,
                    message: broadcastMessage.trim(),
                    sentByUid: currentUid,
                    sentByName: currentNickname,
                  });
                  setBroadcastMessage('');
                  showToast(
                    language === 'ar'
                      ? 'تم إرسال التاج الإداري وبثه مباشرة في الغرف النشطة.'
                      : 'System Tag broadcasted live to active room chats.'
                  );
                } finally {
                  setBusyId(null);
                }
              }}
              className="lg:col-span-5 rounded-xl border border-amber-500/35 bg-[#111114] p-5 space-y-4"
            >
              <div>
                <div className="flex items-center gap-2 text-amber-400">
                  <Megaphone className="w-4 h-4" />
                  <h2 className="font-display text-sm font-bold text-white">
                    {t('systemBroadcastTitle')}
                  </h2>
                </div>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {t('systemBroadcastDesc')}
                </p>
              </div>

              {/* Quick Tag Presets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  'OWNER ALERT',
                  'SYSTEM NOTICE',
                  'VIP EVENT',
                  'ROOM RULES',
                  'إعلان إداري',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBroadcastTagLabel(preset)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                      broadcastTagLabel === preset
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-800 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {t('tagLabelInput')}
                </label>
                <input
                  type="text"
                  maxLength={32}
                  required
                  value={broadcastTagLabel}
                  onChange={(e) => setBroadcastTagLabel(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {t('tagColorLabel')}
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'gold', label: 'Gold', swatch: 'bg-amber-500' },
                      { id: 'crimson', label: 'Crimson', swatch: 'bg-red-600' },
                      { id: 'sky', label: 'Sky', swatch: 'bg-sky-500' },
                      { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-500' },
                      { id: 'violet', label: 'Violet', swatch: 'bg-violet-500' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setBroadcastTagColor(c.id)}
                      className={`p-2 rounded-lg border flex flex-col items-center gap-1 transition-colors ${
                        broadcastTagColor === c.id
                          ? 'border-amber-400 bg-zinc-900'
                          : 'border-zinc-800 bg-[#0A0A0A] hover:border-zinc-700'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded-full ${c.swatch}`} />
                      <span className="text-[10px] text-zinc-300">
                        {c.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {t('broadcastScopeLabel')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBroadcastScope('global')}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      broadcastScope === 'global'
                        ? 'border-red-500 bg-red-500/15 text-red-200'
                        : 'border-zinc-800 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t('scopeGlobalAllRooms')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBroadcastScope('room')}
                    className={`h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      broadcastScope === 'room'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                        : 'border-zinc-800 bg-[#0A0A0A] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t('scopeSingleRoom')}
                  </button>
                </div>

                {broadcastScope === 'room' && (
                  <select
                    value={broadcastTargetRoomId || rooms[0]?.id || ''}
                    onChange={(e) => setBroadcastTargetRoomId(e.target.value)}
                    className="mt-2 w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.activeUsersCount} {t('inRoom')})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  {t('broadcastMessageLabel')}
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  required
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder={
                    language === 'ar'
                      ? 'اكتب رسالة التنبيه أو التاج الإداري المميز هنا...'
                      : 'Write your highlighted system tag announcement here...'
                  }
                  className="w-full p-3 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none"
                />
              </div>

              {/* Live Tag Preview */}
              <div
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  broadcastTagColor === 'crimson'
                    ? 'bg-red-500/18 border-red-500/55 text-red-50'
                    : broadcastTagColor === 'sky'
                      ? 'bg-sky-500/18 border-sky-500/55 text-sky-50'
                      : broadcastTagColor === 'emerald'
                        ? 'bg-emerald-500/18 border-emerald-500/55 text-emerald-50'
                        : broadcastTagColor === 'violet'
                          ? 'bg-violet-500/18 border-violet-500/55 text-violet-50'
                          : 'bg-amber-500/18 border-amber-500/55 text-amber-50'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      broadcastTagColor === 'crimson'
                        ? 'bg-red-600 text-white'
                        : broadcastTagColor === 'sky'
                          ? 'bg-sky-600 text-white'
                          : broadcastTagColor === 'emerald'
                            ? 'bg-emerald-600 text-white'
                            : broadcastTagColor === 'violet'
                              ? 'bg-violet-600 text-white'
                              : 'bg-amber-500 text-zinc-950'
                    }`}
                  >
                    {broadcastTagLabel || 'SYSTEM TAG'}
                  </span>
                  <span className="text-[10px] font-mono uppercase opacity-75">
                    {broadcastScope === 'global'
                      ? 'GLOBAL ALERT'
                      : 'ROOM NOTICE'}
                  </span>
                </div>
                <p className="font-semibold">
                  {broadcastMessage.trim() ||
                    (language === 'ar'
                      ? 'معاينة التاج كما سيظهر في دردشة الغرف...'
                      : 'Live preview of how this system tag appears inside active room chats...')}
                </p>
              </div>

              <button
                type="submit"
                disabled={busyId === 'send-broadcast' || !broadcastMessage.trim()}
                className="w-full h-10 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                {t('broadcastNowBtn')}
              </button>
            </form>

            {/* Live Broadcast History Panel */}
            <div className="lg:col-span-7 rounded-xl border border-zinc-800 bg-[#111114] p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800">
                <h3 className="font-display text-sm font-bold text-white">
                  {t('activeBroadcastsHistory')}
                </h3>
                <span className="font-mono text-xs text-zinc-400">
                  {systemBroadcasts.length}
                </span>
              </div>

              {systemBroadcasts.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-14 text-center text-xs text-zinc-500">
                  <Megaphone className="w-7 h-7 mb-2 text-zinc-700" />
                  <p>{t('noBroadcastsYet')}</p>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {systemBroadcasts.map((b) => {
                    const targetRoomTitle =
                      b.scope === 'room'
                        ? rooms.find((r) => r.id === b.targetRoomId)?.title ||
                          b.targetRoomId
                        : language === 'ar'
                          ? 'جميع الغرف النشطة'
                          : 'All Active Rooms';
                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-xl border transition-opacity ${
                          b.isActive
                            ? 'bg-[#0A0A0A] border-zinc-800'
                            : 'bg-[#0A0A0A]/50 border-zinc-900 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  b.tagColor === 'crimson'
                                    ? 'bg-red-600 text-white'
                                    : b.tagColor === 'sky'
                                      ? 'bg-sky-600 text-white'
                                      : b.tagColor === 'emerald'
                                        ? 'bg-emerald-600 text-white'
                                        : b.tagColor === 'violet'
                                          ? 'bg-violet-600 text-white'
                                          : 'bg-amber-500 text-zinc-950'
                                }`}
                              >
                                {b.tagLabel}
                              </span>
                              <span className="text-[11px] font-medium text-zinc-300">
                                {targetRoomTitle}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500">
                                {b.timestamp}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  b.isActive
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-zinc-800 text-zinc-400'
                                }`}
                              >
                                {b.isActive
                                  ? language === 'ar'
                                    ? 'نشط'
                                    : 'LIVE'
                                  : language === 'ar'
                                    ? 'متوقف'
                                    : 'PAUSED'}
                              </span>
                            </div>
                            <p className="text-xs text-white leading-relaxed break-words">
                              {b.message}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === `toggle-tag-${b.id}`}
                              onClick={async () => {
                                setBusyId(`toggle-tag-${b.id}`);
                                try {
                                  await toggleSystemBroadcastActive(
                                    b.id,
                                    !b.isActive
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              title={b.isActive ? 'Pause tag' : 'Activate tag'}
                              className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 ${
                                b.isActive
                                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === `del-tag-${b.id}`}
                              onClick={async () => {
                                setBusyId(`del-tag-${b.id}`);
                                try {
                                  await deleteSystemBroadcast(b.id);
                                  showToast(
                                    language === 'ar'
                                      ? 'تم حذف التاج الإداري.'
                                      : 'Deleted system tag broadcast.'
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              title="Delete broadcast"
                              className="h-7 px-2 rounded-md border border-red-500/40 bg-red-500/10 hover:bg-red-500/25 text-red-300 inline-flex items-center"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Slide-Over Drawer for Individual User Actions */}
      <UserInspectorDrawer
        profile={drawerProfile}
        currentUid={currentUid}
        isPlatformOwner={isPlatformOwner}
        busyId={busyId}
        onClose={() => setDrawerUserUid(null)}
        onCopyUid={(uid) => {
          void navigator.clipboard?.writeText(uid);
          showToast(
            language === 'ar'
              ? 'تم نسخ معرف الحساب (UID).'
              : 'Copied User ID to clipboard.'
          );
        }}
        onApplyCredits={handleApplyCredits}
        onToggleLock={handleToggleLock}
        onToggleProfileLock={handleToggleProfileLock}
        onAdminOverrideNickname={handleAdminOverrideNickname}
        onOpenBanModal={(target, mode) => {
          setBanModalTarget(target);
          setBanMode(mode);
          setBanReason('');
        }}
        onLiftBan={handleLiftBan}
        onToggleVip={handleToggleVip}
        onToggleAdmin={handleToggleAdmin}
        onJumpToFinance={(target) => {
          setSelectedFinanceUid(target.uid);
          setDrawerUserUid(null);
          setActiveTab('finance');
        }}
        onJumpToStyling={(target) => {
          setSelectedColorUserUid(target.uid);
          setDrawerUserUid(null);
          setActiveTab('colorizations');
        }}
        onPreviewRestriction={(target) => setPreviewRestrictedUser(target)}
      />

      {/* Server-Side Ban & Suspension Modal */}
      {banModalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <form
            onSubmit={handleExecuteBan}
            className="w-full max-w-md rounded-xl border border-red-500/40 bg-[#111115] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-400">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="font-display text-sm font-bold text-white">
                  {t('banModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBanModalTarget(null)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-[#0A0A0A] border border-zinc-800 text-xs">
              <span className="text-zinc-400">
                {language === 'ar' ? 'الحساب المستهدف:' : 'Target Account:'}
              </span>{' '}
              <strong className="text-white">{banModalTarget.nickname}</strong>
              {banModalTarget.email && (
                <div className="font-mono text-[11px] text-zinc-400 mt-0.5">
                  <MaskedEmail email={banModalTarget.email} />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              {(
                [
                  { id: 'server', label: t('banModeServer') },
                  { id: 'temporary', label: t('banModeTemp') },
                  { id: 'permanent', label: t('banModePerm') },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs ${
                    banMode === opt.id
                      ? 'border-red-500 bg-red-500/15 text-white'
                      : 'border-zinc-800 bg-[#0A0A0A] text-zinc-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="ban-mode"
                    checked={banMode === opt.id}
                    onChange={() => setBanMode(opt.id)}
                    className="accent-red-500"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            {banMode === 'temporary' && (
              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">
                  {t('banDurationLabel')}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {BAN_DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset.hours}
                      type="button"
                      onClick={() => setBanDurationHours(preset.hours)}
                      className={`h-8 rounded-md border text-[11px] font-semibold ${
                        banDurationHours === preset.hours
                          ? 'border-red-500 bg-red-500/20 text-red-200'
                          : 'border-zinc-700 bg-[#0A0A0A] text-zinc-300'
                      }`}
                    >
                      {language === 'ar' ? preset.labelAr : preset.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <textarea
                rows={2}
                maxLength={200}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder={t('banReasonPlaceholder')}
                className="w-full p-2.5 rounded-lg bg-[#0A0A0A] border border-zinc-700 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-500/50 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBanModalTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-900"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={busyId === `ban-${banModalTarget.uid}`}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                {t('applyBanBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QA Restriction Screen Simulator Modal */}
      {previewRestrictedUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div className="max-w-md w-full p-6 rounded-xl border border-red-500/45 bg-[#111115] shadow-2xl space-y-4 text-center">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-amber-300 uppercase">
              <Eye className="w-3 h-3" />
              {language === 'ar'
                ? 'معاينة QA لشاشة المستخدم المحظور'
                : 'QA Preview — Restricted User View'}
            </div>

            <div
              className={`w-12 h-12 rounded-xl mx-auto flex items-center justify-center ${
                previewRestrictedUser.isBanned
                  ? 'bg-red-500/15 text-red-400 border border-red-500/40'
                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/40'
              }`}
            >
              {previewRestrictedUser.isBanned ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <Lock className="w-6 h-6" />
              )}
            </div>

            <div>
              <h3 className="font-display text-base font-bold text-white">
                {previewRestrictedUser.isBanned
                  ? t('accountBannedTitle')
                  : t('accountLockedTitle')}
              </h3>
              <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                {previewRestrictedUser.isBanned
                  ? t('accountBannedDesc')
                  : t('accountLockedDesc')}
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#0A0A0A] border border-zinc-800 text-start text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">
                  {language === 'ar' ? 'الحساب:' : 'Account:'}
                </span>
                <span className="font-semibold text-white">
                  {previewRestrictedUser.nickname}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">{t('banTypeLabel')}:</span>
                <span className="font-semibold text-red-300">
                  {previewRestrictedUser.isBanned
                    ? previewRestrictedUser.banType === 'server'
                      ? t('banTypeServer')
                      : previewRestrictedUser.banType === 'temporary'
                        ? t('banTypeTemporary')
                        : t('banTypePermanent')
                    : t('banTypeLocked')}
                </span>
              </div>
              {previewRestrictedUser.banReason && (
                <div className="flex items-start justify-between gap-2">
                  <span className="text-zinc-400 shrink-0">
                    {t('banReasonLabel')}:
                  </span>
                  <span className="text-zinc-200 text-end">
                    {previewRestrictedUser.banReason}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPreviewRestrictedUser(null)}
              className="w-full h-9 px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold transition-colors"
            >
              {t('closeBtn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
