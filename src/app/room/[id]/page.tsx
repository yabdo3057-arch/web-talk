import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bot,
  Gift,
  Hand,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Mic,
  MicOff,
  Radio,
  Send,
  SkipForward,
  Sparkles,
  Trash2,
  Unlock,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  BanType,
  ChatRoom,
  CurrentUser,
  QueueEntry,
  RoomMember,
  SystemBroadcast,
  SystemTagColor,
  UserProfile,
  VirtualGift,
} from '../../../types/talkstage';
import { VIRTUAL_GIFTS } from '../../../data/mockData';
import {
  getNickStyleClass,
  getRoomThemeMeta,
  getRoomTitleStyleClass,
} from '../../../data/customizations';
import {
  adjustUserCredits,
  adminOverrideUserProfile,
  clearRoomBots,
  enforceServerBan,
  isSimulatedBotUid,
  liftServerBan,
  lookupUserByUidOrEmail,
  sendBotChatWave,
  sendSystemBroadcast,
  setPlatformUserAdmin,
  setPlatformUserLocked,
  setPlatformUserProfileLocked,
  setPlatformUserVip,
  spawnRoomBots,
  useLiveRoomSession,
} from '../../../hooks/useFirestoreRooms';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useRoomSocket } from '../../../hooks/useRoomSocket';
import { useLiveKitRoom } from '../../../hooks/useLiveKitRoom';
import { AudioEqualizer } from '../../../components/AudioEqualizer';
import { RatingBadge } from '../../../components/RatingBadge';
import { ActiveDmTarget } from '../../../components/DirectMessageDrawer';
import {
  StageCameraSlot,
  StageCameras,
} from '../../../components/Room/StageCameras';
import { RoomChat } from '../../../components/Room/RoomChat';
import { MembersList } from '../../../components/Room/MembersList';
import {
  GodModeContextState,
  GodModeMenu,
} from '../../../components/Room/GodModeMenu';
import { UserInspectorDrawer } from '../../../components/Admin/UserInspectorDrawer';
import { computeInitials, sanitizePublicNickname } from '../../../lib/firebase';
import {
  AdminRedBadge,
  RoyalCrownBadge,
} from '../../../components/ui/RoyalCrownBadge';

export interface LiveRoomPageProps {
  room: ChatRoom;
  currentUser: CurrentUser;
  allProfiles?: UserProfile[];
  systemBroadcasts?: SystemBroadcast[];
  liveNicknames?: Record<string, string>;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  maxCamsAllowed: number;
  onLeaveRoom: () => void;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onSpendCredits: (amount: number) => Promise<boolean>;
  onOpenDm: (target: ActiveDmTarget) => void;
  onKickedNotice: (reason: string) => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Main live TalkStage room page (/room/[id]) combining:
 * - StageCameras (8-webcam live grid + optional WebRTC preview)
 * - RoomChat (Firestore live feed + whispers + floating stage messages)
 * - Mic Queue & MembersList (Owner gold crown <- Admin red badge <- Members)
 * - GodModeMenu (absolute right-click moderation menu for Owner & Admins)
 * - Bottom Action Dock (Push-to-Talk, Raise Hand, Camera, Virtual Gifts)
 */
export default function LiveRoomPage({
  room,
  currentUser,
  allProfiles = [],
  systemBroadcasts = [],
  liveNicknames = {},
  isPlatformOwner,
  isAdmin,
  maxCamsAllowed,
  onLeaveRoom,
  onDeleteRoom,
  onSpendCredits,
  onOpenDm,
  onKickedNotice,
}: LiveRoomPageProps) {
  const { language, t } = useLanguage();
  const roomThemeMeta = getRoomThemeMeta(room.roomTheme);
  const {
    members,
    messages,
    bans,
    isCameraOn,
    isHandRaised,
    isSelfMutedByMod,
    isRoomOwner,
    isRoomStaff,
    canModerate,
    setMemberRestriction,
    bounceMember,
    removeAllHands,
    sendMessage,
    toggleCamera,
    toggleRaiseHand,
    setSpeaker,
    revokeSpeaker,
    toggleMuteMember,
    setMemberRoomRole,
    kickUserFromStage,
    kickAndBanUser,
    unbanUser,
    deleteMessage,
  } = useLiveRoomSession(
    room,
    currentUser,
    isPlatformOwner,
    isAdmin,
    onKickedNotice
  );

  // Local UI state
  const [speakerSeconds, setSpeakerSeconds] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - room.speakerStartedAt) / 1000))
  );
  const [isPushToTalkHeld, setIsPushToTalkHeld] = useState(false);
  const [isMicLocked, setIsMicLocked] = useState(false);
  const [pinnedCamId, setPinnedCamId] = useState<string | null>(null);
  const [mutedCamIds, setMutedCamIds] = useState<Record<string, boolean>>({});
  const [camCountLimit, setCamCountLimit] = useState<4 | 8>(
    maxCamsAllowed <= 4 ? 4 : 8
  );
  const [whisperTarget, setWhisperTarget] = useState<RoomMember | null>(null);
  const [godModeContext, setGodModeContext] =
    useState<GodModeContextState | null>(null);
  const [giftPopoverOpen, setGiftPopoverOpen] = useState(false);
  const [giftRecipientId, setGiftRecipientId] = useState<string>(
    room.currentSpeakerId || room.ownerId
  );
  const [bansPopoverOpen, setBansPopoverOpen] = useState(false);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);
  const [giftToast, setGiftToast] = useState<{
    icon: string;
    text: string;
  } | null>(null);

  // Room Bot Simulator state (Admins)
  const [botPopoverOpen, setBotPopoverOpen] = useState(false);
  const [botCount, setBotCount] = useState(5);
  const [botIncludeCams, setBotIncludeCams] = useState(true);
  const [botAutoChat, setBotAutoChat] = useState(false);
  const [botBusy, setBotBusy] = useState(false);

  // Quick System Tag Broadcast state (Platform Owner)
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);
  const [tagLabel, setTagLabel] = useState('OWNER ALERT');
  const [tagColor, setTagColor] = useState<SystemTagColor>('gold');
  const [tagScope, setTagScope] = useState<'room' | 'global'>('room');
  const [tagMessage, setTagMessage] = useState('');
  const [tagSending, setTagSending] = useState(false);

  // In-Room User Inspector Drawer state (Admins)
  const [inspectedUserUid, setInspectedUserUid] = useState<string | null>(null);
  const [fetchedInspectorProfile, setFetchedInspectorProfile] =
    useState<UserProfile | null>(null);
  const [inspectorBusyId, setInspectorBusyId] = useState<string | null>(null);

  const giftPopoverRef = useRef<HTMLDivElement>(null);
  const bansRef = useRef<HTMLDivElement>(null);
  const botPopoverRef = useRef<HTMLDivElement>(null);
  const tagPopoverRef = useRef<HTMLDivElement>(null);

  const showRoomToast = useCallback((icon: string, text: string) => {
    setGiftToast({ icon, text });
    window.setTimeout(() => setGiftToast(null), 3500);
  }, []);

  const handleRemoteModAction = useCallback(
    (payload: {
      action: string;
      targetUid: string;
      actorName?: string;
      reason?: string;
    }) => {
      if (payload.targetUid !== currentUser.id || isPlatformOwner) return;
      if (payload.action === 'kick') {
        onKickedNotice(
          `You were kicked from "${room.title}" by ${payload.actorName || 'a moderator'}.`
        );
      } else if (payload.action === 'mute') {
        setIsPushToTalkHeld(false);
        setIsMicLocked(false);
      }
    },
    [currentUser.id, isPlatformOwner, onKickedNotice, room.title]
  );

  // Real-time WebSocket signaling layer (server/socketServer.js + server/mediaServer.js)
  const {
    remoteSpeakingMap,
    floatingMessages,
    emitSpeaking,
    emitMediaProduce,
    emitFloat,
    emitModAction,
  } = useRoomSocket({
    roomId: room.id,
    uid: currentUser.id,
    nickname: currentUser.nickname,
    role: isPlatformOwner
      ? 'owner'
      : isAdmin
        ? 'admin'
        : isRoomOwner
          ? 'owner'
          : 'member',
    enabled: Boolean(currentUser.id),
    onRemoteModAction: handleRemoteModAction,
    onSessionRevoked: (payload) => {
      onKickedNotice(
        `Session revoked (${payload.banType}): ${payload.reason}`
      );
    },
  });

  const isMicTransmitting =
    !isSelfMutedByMod && (isPushToTalkHeld || isMicLocked);

  // Real voice/video transport (LiveKit SFU)
  const { error: voiceError } = useLiveKitRoom({
    roomId: room.id,
    micActive: isMicTransmitting,
    camActive: isCameraOn,
  });
  useEffect(() => {
    if (voiceError) console.warn('[LiveKit]', voiceError);
  }, [voiceError]);

  // Broadcast live speaking state over WebSocket
  useEffect(() => {
    emitSpeaking(isMicTransmitting);
  }, [isMicTransmitting, emitSpeaking]);

  // Drop active mic if muted by moderator
  useEffect(() => {
    if (isSelfMutedByMod) {
      setIsPushToTalkHeld(false);
      setIsMicLocked(false);
    }
  }, [isSelfMutedByMod]);

  // Live speaker timer synced to Firestore speakerStartedAt
  useEffect(() => {
    const syncElapsed = () => {
      setSpeakerSeconds(
        Math.max(0, Math.floor((Date.now() - room.speakerStartedAt) / 1000))
      );
    };
    syncElapsed();
    const interval = window.setInterval(syncElapsed, 1000);
    return () => window.clearInterval(interval);
  }, [room.speakerStartedAt, room.currentSpeakerId]);

  // Global Spacebar Push-to-Talk listener
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !e.repeat &&
        !isTypingTarget(e.target) &&
        !isSelfMutedByMod
      ) {
        e.preventDefault();
        setIsPushToTalkHeld(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setIsPushToTalkHeld(false);
      }
    };
    const handleBlur = () => setIsPushToTalkHeld(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isSelfMutedByMod]);

  // Outside click popover dismissal
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        giftPopoverRef.current &&
        !giftPopoverRef.current.contains(e.target as Node)
      ) {
        setGiftPopoverOpen(false);
      }
      if (bansRef.current && !bansRef.current.contains(e.target as Node)) {
        setBansPopoverOpen(false);
      }
      if (
        botPopoverRef.current &&
        !botPopoverRef.current.contains(e.target as Node)
      ) {
        setBotPopoverOpen(false);
      }
      if (
        tagPopoverRef.current &&
        !tagPopoverRef.current.contains(e.target as Node)
      ) {
        setTagPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Active simulated bots inside this room
  const activeRoomBots = useMemo(
    () => members.filter((m) => isSimulatedBotUid(m.uid)),
    [members]
  );

  // Auto live bot chatter loop when enabled by Admin
  const activeBotsRef = useRef<RoomMember[]>([]);
  activeBotsRef.current = activeRoomBots;
  useEffect(() => {
    if (!isAdmin || !botAutoChat) return;
    const timer = window.setInterval(() => {
      if (activeBotsRef.current.length > 0) {
        void sendBotChatWave(room.id, activeBotsRef.current, 1);
      }
    }, 5500);
    return () => window.clearInterval(timer);
  }, [isAdmin, botAutoChat, room.id]);

  // Live reactive profile for the in-room UserInspectorDrawer
  const inspectedProfile = useMemo(() => {
    if (!inspectedUserUid) return null;
    const live = allProfiles.find((p) => p.uid === inspectedUserUid);
    if (live) return live;
    if (
      fetchedInspectorProfile &&
      fetchedInspectorProfile.uid === inspectedUserUid
    ) {
      return fetchedInspectorProfile;
    }
    return null;
  }, [inspectedUserUid, allProfiles, fetchedInspectorProfile]);

  const godModeTargetProfile = useMemo(() => {
    if (!godModeContext) return null;
    return allProfiles.find((p) => p.uid === godModeContext.member.uid) || null;
  }, [godModeContext, allProfiles]);

  const handleOpenInspectorForMember = useCallback(
    async (member: RoomMember) => {
      if (!isAdmin) return;
      const existing = allProfiles.find((p) => p.uid === member.uid);
      if (existing) {
        setInspectedUserUid(existing.uid);
        return;
      }
      const found = await lookupUserByUidOrEmail(member.uid);
      if (found) {
        setFetchedInspectorProfile(found);
        setInspectedUserUid(found.uid);
      } else {
        showRoomToast(
          '⚠️',
          language === 'ar'
            ? 'تعذر العثور على ملف المستخدم في قاعدة البيانات.'
            : 'Could not locate profile record in Firestore.'
        );
      }
    },
    [isAdmin, allProfiles, language, showRoomToast]
  );

  const handleSpawnBots = async () => {
    if (!isAdmin || botBusy) return;
    setBotBusy(true);
    try {
      const spawned = await spawnRoomBots(
        room.id,
        room.title,
        room.category,
        botCount,
        botIncludeCams
      );
      if (spawned.length > 0) {
        await sendBotChatWave(room.id, spawned, Math.min(2, spawned.length));
        showRoomToast(
          '🤖',
          language === 'ar'
            ? `تم إضافة ${spawned.length} يوزر وهميين ومزامنتهم في الغرفة ولوحة التحكم.`
            : `Spawned ${spawned.length} simulated users into "${room.title}" & synced to Firestore.`
        );
      }
    } finally {
      setBotBusy(false);
    }
  };

  const handleSendBotWave = async () => {
    if (!isAdmin || botBusy || activeRoomBots.length === 0) return;
    setBotBusy(true);
    try {
      const count = await sendBotChatWave(room.id, activeRoomBots, 2);
      showRoomToast(
        '💬',
        language === 'ar'
          ? `تم إرسال ${count} رسائل اختبار حية من اليوزر الوهميين.`
          : `Sent ${count} simulated chat messages.`
      );
    } finally {
      setBotBusy(false);
    }
  };

  const handleClearBots = async () => {
    if (!isAdmin || botBusy) return;
    setBotBusy(true);
    try {
      setBotAutoChat(false);
      const removed = await clearRoomBots(room.id);
      showRoomToast(
        '🧹',
        language === 'ar'
          ? `تم إزالة ${removed} يوزر وهميين من الغرفة.`
          : `Cleared ${removed} simulated bots from this room.`
      );
    } finally {
      setBotBusy(false);
    }
  };

  const handleSendQuickSystemTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPlatformOwner || tagSending || !tagMessage.trim()) return;
    setTagSending(true);
    try {
      await sendSystemBroadcast({
        scope: tagScope,
        targetRoomId: tagScope === 'room' ? room.id : '',
        tagLabel: tagLabel.trim() || 'SYSTEM TAG',
        tagColor,
        message: tagMessage.trim(),
        sentByUid: currentUser.id,
        sentByName: currentUser.nickname,
      });
      setTagMessage('');
      setTagPopoverOpen(false);
      showRoomToast(
        '📣',
        language === 'ar'
          ? tagScope === 'global'
            ? 'تم بث التاج الإداري عالمياً لجميع الغرف النشطة.'
            : 'تم إرسال التاج الإداري داخل هذه الغرفة.'
          : tagScope === 'global'
            ? 'System Tag broadcasted globally to all active rooms.'
            : 'System Tag sent to this room chat.'
      );
    } finally {
      setTagSending(false);
    }
  };

  // Live active Stage Nickname lookup map (Firestore /profiles + currentUser override)
  const resolvedNicknames = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = { ...liveNicknames };
    members.forEach((m) => {
      if (!map[m.uid]) {
        map[m.uid] = sanitizePublicNickname(
          m.nickname,
          m.uid,
          m.role === 'owner'
        );
      }
    });
    map[currentUser.id] = sanitizePublicNickname(
      currentUser.nickname,
      currentUser.id,
      isPlatformOwner
    );
    return map;
  }, [liveNicknames, members, currentUser.id, currentUser.nickname, isPlatformOwner]);

  const resolvedCurrentSpeakerName = useMemo(() => {
    const speakerUid = room.currentSpeakerId || room.ownerId;
    return sanitizePublicNickname(
      resolvedNicknames[speakerUid] || room.currentSpeakerName,
      speakerUid
    );
  }, [resolvedNicknames, room.currentSpeakerId, room.ownerId, room.currentSpeakerName]);

  // Derive chronological Mic Queue from live Firestore members with isHandRaised
  const micQueue: QueueEntry[] = useMemo(() => {
    return members
      .filter((m) => m.isHandRaised)
      .sort((a, b) => a.handRaisedAt - b.handRaisedAt)
      .map((m) => {
        const d = m.handRaisedAt ? new Date(m.handRaisedAt) : new Date();
        const nick = sanitizePublicNickname(
          resolvedNicknames[m.uid] || m.nickname,
          m.uid,
          m.role === 'owner'
        );
        return {
          memberId: m.uid,
          nickname: nick,
          role: m.role,
          nickColor: m.nickColor,
          nickGradient: m.nickGradient,
          isVip: m.isVip,
          handRaisedAt: m.handRaisedAt,
          raisedAt: `${String(d.getHours()).padStart(2, '0')}:${String(
            d.getMinutes()
          ).padStart(2, '0')}`,
        };
      });
  }, [members, resolvedNicknames]);

  // Build up to maxCamsAllowed simultaneous webcam boxes
  const webcamSlots: StageCameraSlot[] = useMemo(() => {
    const effectiveLimit = Math.min(camCountLimit, maxCamsAllowed);
    const liveSlots: StageCameraSlot[] = members.map((m) => {
      const isSelf = m.uid === currentUser.id;
      const displayNick = isSelf
        ? sanitizePublicNickname(
            currentUser.nickname,
            currentUser.id,
            isPlatformOwner
          )
        : sanitizePublicNickname(
            resolvedNicknames[m.uid] || m.nickname,
            m.uid,
            m.role === 'owner'
          );
      return {
        id: m.uid,
        nickname: displayNick,
        initials: computeInitials(displayNick),
        role: m.role,
        nickColor: isSelf ? currentUser.nickColor : m.nickColor,
        nickGradient: isSelf ? currentUser.nickGradient : m.nickGradient,
        isVip: m.isVip,
        image: (isSelf ? currentUser.avatarUrl : m.avatarUrl) || m.camImage || undefined,
        isSpeaking:
          !m.isMuted &&
          (room.currentSpeakerId === m.uid ||
            Boolean(remoteSpeakingMap[m.uid]) ||
            (isSelf && isMicTransmitting)),
        isSelf,
        isCameraOn: isSelf ? isCameraOn : m.hasCamera,
        isMutedByMod: Boolean(m.isMuted),
        memberRef: { ...m, nickname: displayNick },
      };
    });

    if (!liveSlots.some((s) => s.isSelf)) {
      const selfNick = sanitizePublicNickname(
        currentUser.nickname,
        currentUser.id,
        isPlatformOwner
      );
      liveSlots.unshift({
        id: currentUser.id,
        nickname: selfNick,
        initials: computeInitials(selfNick),
        role:
          isPlatformOwner || isRoomOwner
            ? 'owner'
            : isAdmin
              ? 'admin'
              : 'member',
        nickColor: currentUser.nickColor,
        nickGradient: currentUser.nickGradient,
        isVip: currentUser.isVip,
        image: currentUser.avatarUrl || undefined,
        isSpeaking:
          !isSelfMutedByMod &&
          (isMicTransmitting || room.currentSpeakerId === currentUser.id),
        isSelf: true,
        isCameraOn,
        isMutedByMod: isSelfMutedByMod,
      });
    }

    if (liveSlots.length < effectiveLimit) {
      liveSlots.push({
        id: 'stage-audio-deck',
        nickname: 'Stage Audio Deck',
        initials: 'SD',
        role: 'member',
        nickColor: 'teal',
        isVip: false,
        isSpeaking: Boolean(room.currentSpeakerId),
        isCameraOn: false,
        isAudioDeck: true,
      });
    }

    return liveSlots.slice(0, effectiveLimit);
  }, [
    members,
    camCountLimit,
    maxCamsAllowed,
    currentUser,
    room.currentSpeakerId,
    isPlatformOwner,
    isAdmin,
    isRoomOwner,
    remoteSpeakingMap,
    isMicTransmitting,
    isCameraOn,
    isSelfMutedByMod,
    resolvedNicknames,
  ]);

  const handleAdvanceStage = async () => {
    if (micQueue.length > 0) {
      const next = micQueue[0];
      await setSpeaker({
        uid: next.memberId,
        nickname: next.nickname,
        nickColor: next.nickColor,
      });
    } else {
      await setSpeaker({
        uid: currentUser.id,
        nickname: currentUser.nickname,
        nickColor: currentUser.nickColor,
      });
    }
  };

  const handleSendGift = async (gift: VirtualGift) => {
    const matchedMember =
      members.find((m) => m.uid === giftRecipientId) ??
      members.find((m) => m.uid === room.currentSpeakerId);
    const recipient = {
      nickname: matchedMember
        ? resolvedNicknames[matchedMember.uid] || matchedMember.nickname
        : resolvedCurrentSpeakerName ||
          resolvedNicknames[room.ownerId] ||
          room.ownerName,
    };

    const spent = await onSpendCredits(gift.cost);
    if (!spent) {
      setGiftToast({
        icon: '⚠️',
        text: 'Insufficient credits for this virtual gift.',
      });
      window.setTimeout(() => setGiftToast(null), 3200);
      return;
    }

    await sendMessage({
      type: 'gift',
      text: `sent a ${gift.name} to ${recipient.nickname}`,
      giftMeta: {
        giftName: gift.name,
        recipientName: recipient.nickname,
        credits: gift.cost,
        icon: gift.icon,
      },
    });

    emitFloat(`sent ${gift.name} to ${recipient.nickname}!`, {
      icon: gift.icon,
      accent: 'gold',
    });

    setGiftToast({
      icon: gift.icon,
      text: `You sent ${gift.name} to ${recipient.nickname} (${gift.cost} cr)`,
    });
    setGiftPopoverOpen(false);
    window.setTimeout(() => setGiftToast(null), 3600);
  };

  const myQueuePosition = useMemo(() => {
    const idx = micQueue.findIndex((q) => q.memberId === currentUser.id);
    return idx >= 0 ? idx + 1 : null;
  }, [micQueue, currentUser.id]);

  const liveCamCount = members.filter((m) => m.hasCamera).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-slate-50 dark:bg-[#0B0E14]">
      {/* Slim Room Context Strip */}
      <div
        className={`h-11 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-3 transition-colors ${roomThemeMeta.headerBgClass}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="md:hidden inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('roomsBack')}
          </button>
          <RatingBadge rating={room.rating} />
          <h1
            className={`font-display text-sm font-bold truncate ${getRoomTitleStyleClass(
              room.titleGradient
            )}`}
          >
            {room.title}
          </h1>
          <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3" />
              {room.country || 'Global'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{room.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {Math.max(members.length, room.activeUsersCount)} {t('inRoom')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {liveCamCount} {t('liveCams')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Room Bot Simulator Popover (Admins & Owner) */}
          {isAdmin && (
            <div className="relative" ref={botPopoverRef}>
              <button
                type="button"
                onClick={() => {
                  setBotPopoverOpen((prev) => !prev);
                  setTagPopoverOpen(false);
                  setBansPopoverOpen(false);
                }}
                className={`h-7 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  activeRoomBots.length > 0
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Bot className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="hidden md:inline">{t('botSimulatorBtn')}</span>
                {activeRoomBots.length > 0 && (
                  <span className="px-1 rounded bg-sky-500/25 font-mono text-[10px]">
                    {activeRoomBots.length}
                  </span>
                )}
              </button>

              {botPopoverOpen && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-xl border border-slate-200 dark:border-sky-500/40 bg-white dark:bg-[#111622] shadow-2xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161D2C] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Bot className="w-4 h-4 text-sky-400" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {t('botSimulatorTitle')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBotPopoverOpen(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-3.5 space-y-3 text-xs">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {t('botSimulatorDesc')}
                    </p>

                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-600 dark:text-slate-300">
                        {t('activeBotsLabel')}
                      </span>
                      <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                        {activeRoomBots.length}
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        <span>{t('botCountLabel')}</span>
                        <span className="font-mono font-bold text-sky-500">
                          {botCount}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        value={botCount}
                        onChange={(e) => setBotCount(Number(e.target.value))}
                        className="w-full accent-sky-500"
                      />
                    </div>

                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] text-slate-700 dark:text-slate-200">
                        {t('botIncludeCams')}
                      </span>
                      <input
                        type="checkbox"
                        checked={botIncludeCams}
                        onChange={(e) => setBotIncludeCams(e.target.checked)}
                        className="accent-sky-500"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] text-slate-700 dark:text-slate-200">
                        {t('botAutoChat')}
                      </span>
                      <input
                        type="checkbox"
                        checked={botAutoChat}
                        onChange={(e) => setBotAutoChat(e.target.checked)}
                        className="accent-emerald-500"
                      />
                    </label>

                    <div className="grid grid-cols-1 gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={botBusy}
                        onClick={() => void handleSpawnBots()}
                        className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {t('spawnBotsBtn')} (+{botCount})
                      </button>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={botBusy || activeRoomBots.length === 0}
                          onClick={() => void handleSendBotWave()}
                          className="h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 disabled:opacity-40 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] inline-flex items-center justify-center gap-1"
                        >
                          <Radio className="w-3 h-3" />
                          {t('sendBotWaveBtn')}
                        </button>
                        <button
                          type="button"
                          disabled={botBusy || activeRoomBots.length === 0}
                          onClick={() => void handleClearBots()}
                          className="h-8 px-2.5 rounded-lg border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/20 disabled:opacity-40 text-rose-700 dark:text-rose-300 font-semibold text-[11px] inline-flex items-center justify-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          {t('clearBotsBtn')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick System Tag Broadcast Popover (Platform Owner Exclusive) */}
          {isPlatformOwner && (
            <div className="relative" ref={tagPopoverRef}>
              <button
                type="button"
                onClick={() => {
                  setTagPopoverOpen((prev) => !prev);
                  setBotPopoverOpen(false);
                  setBansPopoverOpen(false);
                }}
                className="h-7 px-2.5 rounded-md border border-amber-500/45 bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">{t('systemBroadcastBtn')}</span>
              </button>

              {tagPopoverOpen && (
                <form
                  onSubmit={(e) => void handleSendQuickSystemTag(e)}
                  className="absolute right-0 mt-1.5 w-80 rounded-xl border border-amber-500/45 bg-white dark:bg-[#111520] shadow-2xl z-40 overflow-hidden text-xs"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-amber-500/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-bold">
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>{t('systemBroadcastTitle')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTagPopoverOpen(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-3.5 space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {t('tagLabelInput')}
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={tagLabel}
                        onChange={(e) => setTagLabel(e.target.value)}
                        className="w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0A0E16] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {t('tagColorLabel')}
                      </label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {(
                          [
                            { id: 'gold', dot: 'bg-amber-500' },
                            { id: 'crimson', dot: 'bg-red-600' },
                            { id: 'sky', dot: 'bg-sky-500' },
                            { id: 'emerald', dot: 'bg-emerald-500' },
                            { id: 'violet', dot: 'bg-violet-500' },
                          ] as const
                        ).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setTagColor(c.id)}
                            className={`h-7 rounded-md border flex items-center justify-center ${
                              tagColor === c.id
                                ? 'border-white ring-2 ring-amber-400/50 bg-slate-100 dark:bg-slate-800'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0A0E16]'
                            }`}
                          >
                            <span className={`w-3.5 h-3.5 rounded-full ${c.dot}`} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTagScope('room')}
                        className={`h-7 rounded-md border text-[11px] font-semibold ${
                          tagScope === 'room'
                            ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {t('scopeSingleRoom')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTagScope('global')}
                        className={`h-7 rounded-md border text-[11px] font-semibold ${
                          tagScope === 'global'
                            ? 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {language === 'ar' ? 'عالمي للكل' : 'Global All'}
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      maxLength={300}
                      required
                      value={tagMessage}
                      onChange={(e) => setTagMessage(e.target.value)}
                      placeholder={
                        language === 'ar'
                          ? 'اكتب نص التاج أو التنبيه الفوري...'
                          : 'Enter system tag alert or notice...'
                      }
                      className="w-full p-2 rounded-lg bg-slate-50 dark:bg-[#0A0E16] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white resize-none"
                    />

                    <button
                      type="submit"
                      disabled={tagSending || !tagMessage.trim()}
                      className="w-full h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {t('broadcastNowBtn')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {canModerate && (
            <button
              type="button"
              onClick={() => void removeAllHands()}
              title="Lower all raised hands"
              className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span aria-hidden>✋</span>
              <span className="hidden sm:inline">Lower hands</span>
            </button>
          )}

          {/* Moderator Bans List Popover */}
          {canModerate && (
            <div className="relative" ref={bansRef}>
              <button
                type="button"
                onClick={() => setBansPopoverOpen((prev) => !prev)}
                className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Ban className="w-3.5 h-3.5 text-rose-500" />
                <span>Bans ({bans.length})</span>
              </button>

              {bansPopoverOpen && (
                <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141A27] shadow-2xl z-40 overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Stage Bans ({bans.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setBansPopoverOpen(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-56 overflow-y-auto p-2 space-y-1.5">
                    {bans.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">
                        No banned users in this room.
                      </p>
                    ) : (
                      bans.map((b) => (
                        <div
                          key={b.uid}
                          className="p-2 rounded-lg bg-slate-50 dark:bg-[#1A2132] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {b.nickname}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              By {b.bannedByName} · {b.reason}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void unbanUser(b.uid)}
                            className="px-2 py-1 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-600/25 shrink-0"
                          >
                            Unban
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Owner / Admin Exclusive Permanent Delete Room */}
          {isAdmin &&
            (confirmDeleteRoom ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteRoom(room.id);
                    onLeaveRoom();
                  }}
                  className="h-7 px-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteRoom(false)}
                  className="h-7 px-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteRoom(true)}
                className="h-7 px-2.5 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete Room</span>
              </button>
            ))}

          {/* Grid density switcher */}
          <div
            className="hidden sm:inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-[#181F2E] border border-slate-200/80 dark:border-slate-800"
            role="group"
            aria-label="Camera grid size"
          >
            <button
              type="button"
              onClick={() => setCamCountLimit(8)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                camCountLimit === 8
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {maxCamsAllowed} Cams
            </button>
            <button
              type="button"
              onClick={() => setCamCountLimit(4)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                camCountLimit === 4
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              4 Cams
            </button>
          </div>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-rose-500/50 hover:bg-rose-500/10 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave Stage
          </button>
        </div>
      </div>

      {/* Main Split Workspace: 75% Left/Center Stage + 25% Right Sidebar */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden relative">
        {giftToast && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg bg-slate-900/95 dark:bg-[#192235]/95 border border-amber-500/40 text-slate-50 shadow-xl flex items-center gap-2 text-xs font-medium">
            <span className="text-base leading-none">{giftToast.icon}</span>
            <span>{giftToast.text}</span>
          </div>
        )}

        {/* LEFT/CENTER MAIN STAGE (75% width on desktop) */}
        <section
          aria-label="Main video stage and live chat"
          className="w-full lg:w-[75%] lg:flex-1 shrink-0 lg:shrink min-w-0 min-h-[78dvh] lg:min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800/90"
        >
          {/* TOP HALF: 8-Webcam Live Stage Grid */}
          <div className="max-h-[42dvh] overflow-y-auto shrink-0 lg:max-h-none lg:overflow-visible lg:shrink lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
          <StageCameras
            slots={webcamSlots}
            liveNicknames={resolvedNicknames}
            camCountLimit={camCountLimit}
            pinnedCamId={pinnedCamId}
            mutedCamIds={mutedCamIds}
            stageBgClass={roomThemeMeta.stageBgClass}
            onTogglePin={(id) =>
              setPinnedCamId((prev) => (prev === id ? null : id))
            }
            onToggleLocalMute={(id) =>
              setMutedCamIds((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onToggleSelfCam={() => void toggleCamera()}
            onContextMember={(member, x, y) =>
              setGodModeContext({ member, x, y })
            }
            onMediaProduceChange={emitMediaProduce}
          />
          </div>

          {/* BOTTOM HALF: Live Firestore Chat, System Tags, Whispers & Floating Messages */}
          <div className="flex-1 min-h-[300px] lg:min-h-0 flex flex-col">
          <RoomChat
            roomId={room.id}
            roomTitle={room.title}
            messages={messages}
            members={members}
            systemBroadcasts={systemBroadcasts}
            floatingMessages={floatingMessages}
            liveNicknames={resolvedNicknames}
            currentUser={currentUser}
            isPlatformOwner={isPlatformOwner}
            canModerate={canModerate}
            whisperTarget={whisperTarget}
            onClearWhisperTarget={() => setWhisperTarget(null)}
            onSendMessage={sendMessage}
            onSendFloat={(text) =>
              emitFloat(text, {
                icon: isPlatformOwner ? '👑' : '✨',
                accent: isPlatformOwner ? 'gold' : 'sky',
              })
            }
            onDeleteMessage={deleteMessage}
            onContextUser={(member, x, y) =>
              setGodModeContext({ member, x, y })
            }
          />
          </div>
        </section>

        {/* RIGHT SIDEBAR (25% width - Stage Mic Queue & Hierarchical Members) */}
        <aside
          aria-label="Stage mic queue and room members"
          className="w-full lg:w-[25%] lg:min-w-[290px] shrink-0 flex flex-col min-h-0 bg-white dark:bg-[#0F131C]"
        >
          {/* TOP BOX: The Stage / Mic Queue */}
          <div className="shrink-0 max-h-[42%] flex flex-col border-b border-slate-200 dark:border-slate-800/90">
            <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <h2 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                  {t('theStageMicQueue')}
                </h2>
              </div>
              {currentUser.emailVerified && !isSelfMutedByMod && (
                <button
                  type="button"
                  onClick={() => void handleAdvanceStage()}
                  title={
                    micQueue.length > 0
                      ? 'Pass microphone to next speaker in queue'
                      : 'Take the stage microphone'
                  }
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  {micQueue.length > 0 ? t('nextSpeaker') : t('takeMic')}
                  <SkipForward className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Current Speaker Card (Right-click for God-Mode Menu) */}
            <div
              onContextMenu={(e) => {
                if (!room.currentSpeakerId) return;
                const speakerMember = members.find(
                  (m) => m.uid === room.currentSpeakerId
                );
                if (!speakerMember) return;
                e.preventDefault();
                setGodModeContext({
                  member: {
                    ...speakerMember,
                    nickname: resolvedCurrentSpeakerName,
                  },
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
              className="p-3 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-[#141A26] cursor-context-menu"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                <span className="font-medium">{t('currentSpeaker')}</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatTimer(speakerSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-display text-xs font-bold flex items-center justify-center shrink-0">
                    {computeInitials(resolvedCurrentSpeakerName)}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1">
                      <span
                        className={`text-xs font-semibold truncate ${getNickStyleClass(
                          room.currentSpeakerColor,
                          members.find((m) => m.uid === room.currentSpeakerId)
                            ?.nickGradient
                        )}`}
                      >
                        {resolvedCurrentSpeakerName}
                        {room.currentSpeakerId === currentUser.id ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('onStageMic')}
                    </span>
                  </div>
                </div>
                <AudioEqualizer
                  active={Boolean(room.currentSpeakerId)}
                  size="md"
                  tone="emerald"
                />
              </div>
            </div>

            {/* Chronological Raised Hands Queue (Right-click any user for God-Mode) */}
            <div className="flex-1 overflow-y-auto px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                <span>{t('raisedHands')}</span>
                <span className="font-mono tabular-nums">
                  {micQueue.length} {t('waiting')}
                </span>
              </div>
              {micQueue.length === 0 ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 py-2">
                  {t('micQueueEmpty')}
                </p>
              ) : (
                <ol className="space-y-1">
                  {micQueue.map((entry, idx) => {
                    const isSelf = entry.memberId === currentUser.id;
                    const queueMember = members.find(
                      (m) => m.uid === entry.memberId
                    );
                    return (
                      <li
                        key={entry.memberId}
                        onContextMenu={(e) => {
                          if (!queueMember) return;
                          e.preventDefault();
                          setGodModeContext({
                            member: { ...queueMember, nickname: entry.nickname },
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        className={`px-2 py-1.5 rounded-md flex items-center justify-between gap-2 text-xs cursor-context-menu ${
                          isSelf
                            ? 'bg-blue-500/10 border border-blue-500/30'
                            : 'bg-slate-50/70 dark:bg-[#151B28]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-400 dark:text-slate-50 w-4 shrink-0">
                            {idx + 1}.
                          </span>
                          <Hand className="w-3 h-3 text-amber-500 shrink-0" />
                          {entry.role === 'owner' ? (
                            <RoyalCrownBadge size="xs" />
                          ) : entry.role === 'admin' ? (
                            <AdminRedBadge size="xs" />
                          ) : null}
                          <span
                            className={`font-medium truncate ${getNickStyleClass(
                              entry.nickColor,
                              entry.nickGradient
                            )}`}
                          >
                            {entry.nickname}
                            {isSelf ? ' (You)' : ''}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                          {entry.raisedAt}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>

          {/* BOTTOM BOX: Hierarchical Room Members List */}
          <MembersList
            members={members}
            liveNicknames={resolvedNicknames}
            currentUserId={currentUser.id}
            currentSpeakerId={room.currentSpeakerId}
            remoteSpeakingMap={remoteSpeakingMap}
            canModerate={canModerate}
            onOpenDm={onOpenDm}
            onWhisperMember={(member) => setWhisperTarget(member)}
            onOpenGodMode={(member, x, y) =>
              setGodModeContext({ member, x, y })
            }
          />
        </aside>
      </div>

      {/* BOTTOM ACTION DOCK */}
      <footer className="h-16 shrink-0 border-t border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F131C] px-4 flex items-center justify-between gap-3 z-20">
        {/* Left: Primary Push-to-Talk & Mic Lock */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isSelfMutedByMod}
            onPointerDown={() => !isSelfMutedByMod && setIsPushToTalkHeld(true)}
            onPointerUp={() => setIsPushToTalkHeld(false)}
            onPointerLeave={() => setIsPushToTalkHeld(false)}
            onPointerCancel={() => setIsPushToTalkHeld(false)}
            className={`h-11 px-4 sm:px-5 rounded-lg font-display text-xs sm:text-sm font-bold inline-flex items-center gap-2.5 select-none transition-all whitespace-nowrap shrink-0 ${
              isSelfMutedByMod
                ? 'bg-rose-600/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 cursor-not-allowed'
                : isMicTransmitting
                  ? 'bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.45)] scale-[0.99]'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-sm'
            }`}
          >
            {isSelfMutedByMod ? (
              <>
                <MicOff className="w-4 h-4 shrink-0" />
                <span>{t('mutedByMod')}</span>
              </>
            ) : isMicTransmitting ? (
              <>
                <Mic className="w-4 h-4 shrink-0" />
                <span>{t('onAirTransmitting')}</span>
                <AudioEqualizer active={true} size="sm" tone="emerald" />
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 shrink-0" />
                <span>{t('pushToTalk')}</span>
                <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-white/15 text-blue-100 border border-white/20">
                  {t('holdSpace')}
                </kbd>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSelfMutedByMod}
            onClick={() => setIsMicLocked((prev) => !prev)}
            aria-pressed={isMicLocked}
            title={isMicLocked ? 'Release hands-free mic lock' : 'Lock mic open'}
            className={`h-11 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:pointer-events-none ${
              isMicLocked
                ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isMicLocked ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">
              {isMicLocked ? t('micLocked') : t('lockMic')}
            </span>
          </button>
        </div>

        {/* Center/Right: Raise Hand, Toggle Camera, Send Virtual Gift */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!currentUser.emailVerified}
            onClick={() => void toggleRaiseHand()}
            aria-pressed={isHandRaised}
            className={`h-10 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
              isHandRaised
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Hand className="w-4 h-4 shrink-0" />
            <span>
              {isHandRaised
                ? `${t('handRaised')}${myQueuePosition ? ` (#${myQueuePosition})` : ''}`
                : t('raiseHand')}
            </span>
          </button>

          <button
            type="button"
            disabled={!currentUser.emailVerified}
            onClick={() => void toggleCamera()}
            aria-pressed={isCameraOn}
            className={`h-10 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
              isCameraOn
                ? 'border-sky-500/50 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#171E2E] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isCameraOn ? (
              <Video className="w-4 h-4 shrink-0" />
            ) : (
              <VideoOff className="w-4 h-4 shrink-0 text-slate-400" />
            )}
            <span className="hidden sm:inline">
              {isCameraOn ? t('cameraOn') : t('toggleCamera')}
            </span>
          </button>

          {/* Send Virtual Gift Popover (Decoupled from Colorizations & Recharges) */}
          <div className="relative" ref={giftPopoverRef}>
            <button
              type="button"
              disabled={!currentUser.emailVerified}
              onClick={() => setGiftPopoverOpen((prev) => !prev)}
              aria-expanded={giftPopoverOpen}
              className="h-10 px-3.5 rounded-lg border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              <Gift className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t('sendVirtualGift')}</span>
            </button>

            {giftPopoverOpen && (
              <div className="absolute bottom-13 right-0 z-40 w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141A27] shadow-2xl overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                      Send a Virtual Stage Gift
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Balance: {currentUser.credits.toLocaleString()} credits
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGiftPopoverOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                    aria-label="Close gifts panel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="px-3.5 pt-2.5 pb-1">
                  <label
                    htmlFor="gift-recipient-select"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Recipient
                  </label>
                  <select
                    id="gift-recipient-select"
                    value={giftRecipientId}
                    onChange={(e) => setGiftRecipientId(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E131D] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  >
                    <option value={room.currentSpeakerId || room.ownerId}>
                      Current Speaker ({resolvedCurrentSpeakerName})
                    </option>
                    {members
                      .filter((m) => m.uid !== room.currentSpeakerId)
                      .map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {resolvedNicknames[m.uid] || m.nickname}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="p-3 grid grid-cols-2 gap-2">
                  {VIRTUAL_GIFTS.map((gift) => {
                    const canAfford = currentUser.credits >= gift.cost;
                    return (
                      <button
                        key={gift.id}
                        type="button"
                        disabled={!canAfford}
                        onClick={() => void handleSendGift(gift)}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#192132] hover:border-amber-500/50 hover:bg-amber-500/8 disabled:opacity-40 text-left transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg leading-none">{gift.icon}</span>
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                            {gift.cost} cr
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {gift.name}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {gift.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* Absolute Right-Click GodMode Context Menu for Owner, Admins & Room Owners */}
      <GodModeMenu
        context={godModeContext}
        currentUid={currentUser.id}
        currentSpeakerId={room.currentSpeakerId}
        isPlatformOwner={isPlatformOwner}
        isAdmin={isAdmin}
        isRoomOwner={isRoomOwner}
        isRoomStaff={isRoomStaff}
        targetProfileLocked={Boolean(godModeTargetProfile?.profileLocked)}
        onClose={() => setGodModeContext(null)}
        onToggleMute={async (member) => {
          await toggleMuteMember(member);
          emitModAction(member.isMuted ? 'unmute' : 'mute', member.uid);
        }}
        onGiveMic={async (member) => {
          await setSpeaker({
            uid: member.uid,
            nickname: member.nickname,
            nickColor: member.nickColor,
          });
        }}
        onRevokeMic={async (member) => {
          await revokeSpeaker(member.nickname);
        }}
        onWhisper={(member) => setWhisperTarget(member)}
        onSetRoomRole={async (member, nextRole) => {
          await setMemberRoomRole(member, nextRole);
        }}
        onSetRestriction={async (member, patch) => {
          await setMemberRestriction(member, patch);
        }}
        onBounce={async (member) => {
          await bounceMember(member);
          emitModAction('kick', member.uid, 'Bounced for 24 hours');
        }}
        onKick={async (member) => {
          await kickUserFromStage(member);
          emitModAction('kick', member.uid, 'Kicked from stage');
        }}
        onBanFromStage={async (member) => {
          await kickAndBanUser(member, 'Banned from stage via GodMode');
          emitModAction('ban', member.uid, 'Banned from stage');
        }}
        onInspectUser={
          isAdmin ? (member) => void handleOpenInspectorForMember(member) : undefined
        }
        onToggleLockNickname={
          isAdmin
            ? async (member, nextLocked) => {
                await setPlatformUserProfileLocked(member.uid, nextLocked);
                showRoomToast(
                  nextLocked ? '🔒' : '🔓',
                  language === 'ar'
                    ? nextLocked
                      ? `تم تثبيت النيك نيم لحساب ${member.nickname}.`
                      : `تم إلغاء تثبيت النيك نيم لحساب ${member.nickname}.`
                    : nextLocked
                      ? `Locked Stage Nickname for ${member.nickname}.`
                      : `Unlocked Stage Nickname for ${member.nickname}.`
                );
              }
            : undefined
        }
        onGlobalBan={
          isAdmin
            ? async (member) => {
                await enforceServerBan({
                  targetUid: member.uid,
                  targetNickname: member.nickname,
                  banType: 'server',
                  reason: 'Server ban enforced via GodMode',
                  bannedByUid: currentUser.id,
                  bannedByName: currentUser.nickname,
                });
                await kickAndBanUser(
                  member,
                  'Globally server-banned by Administration'
                );
                emitModAction('ban', member.uid, 'Global server ban');
                showRoomToast(
                  '⛔',
                  language === 'ar'
                    ? `تم تنفيذ حظر السيرفر وإنهاء جلسة ${member.nickname} فوراً.`
                    : `Enforced Server Ban & revoked session for ${member.nickname}.`
                );
              }
            : undefined
        }
      />

      {/* In-Room Admin User Inspection Drawer (Private PII & Full Account Control) */}
      {isAdmin && (
        <UserInspectorDrawer
          profile={inspectedProfile}
          currentUid={currentUser.id}
          isPlatformOwner={isPlatformOwner}
          busyId={inspectorBusyId}
          onClose={() => setInspectedUserUid(null)}
          onCopyUid={(uid) => {
            void navigator.clipboard?.writeText(uid);
            showRoomToast('📋', 'Copied UID to clipboard.');
          }}
          onApplyCredits={async (target, delta) => {
            setInspectorBusyId(`credits-${target.uid}`);
            try {
              const nextBal = await adjustUserCredits(
                target.uid,
                target.credits,
                delta
              );
              showRoomToast(
                '🪙',
                `${target.nickname} balance updated to ${nextBal.toLocaleString()} cr.`
              );
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onToggleLock={async (target) => {
            setInspectorBusyId(`lock-${target.uid}`);
            try {
              await setPlatformUserLocked(target.uid, !target.isLocked);
              showRoomToast(
                target.isLocked ? '🔓' : '🔒',
                target.isLocked
                  ? `Activated ${target.nickname}.`
                  : `Locked/frozen ${target.nickname}.`
              );
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onToggleProfileLock={async (target) => {
            setInspectorBusyId(`profile-lock-${target.uid}`);
            try {
              await setPlatformUserProfileLocked(
                target.uid,
                !target.profileLocked
              );
              showRoomToast(
                !target.profileLocked ? '🔒' : '🔓',
                !target.profileLocked
                  ? `Locked nickname for ${target.nickname}.`
                  : `Unlocked nickname for ${target.nickname}.`
              );
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onAdminOverrideNickname={async (target, nextNickname) => {
            setInspectorBusyId(`override-nick-${target.uid}`);
            try {
              await adminOverrideUserProfile(target.uid, {
                nickname: nextNickname,
                lockProfile: true,
                currentRoomId: room.id,
              });
              showRoomToast(
                '✏️',
                `Overrode nickname to "${nextNickname}" & locked permanently.`
              );
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onOpenBanModal={(target, mode: Exclude<BanType, 'none'>) => {
            void (async () => {
              setInspectorBusyId(`ban-${target.uid}`);
              try {
                await enforceServerBan({
                  targetUid: target.uid,
                  targetNickname: target.nickname,
                  banType: mode,
                  reason: `Enforced ${mode} ban from live room inspector`,
                  durationHours: mode === 'temporary' ? 24 : 0,
                  bannedByUid: currentUser.id,
                  bannedByName: currentUser.nickname,
                });
                const roomMember = members.find((m) => m.uid === target.uid);
                if (roomMember) {
                  await kickAndBanUser(roomMember, `Server ${mode} ban`);
                }
                emitModAction('ban', target.uid, `Server ${mode} ban`);
                showRoomToast(
                  '⛔',
                  `Enforced ${mode} ban on ${target.nickname}.`
                );
              } finally {
                setInspectorBusyId(null);
              }
            })();
          }}
          onLiftBan={async (target) => {
            setInspectorBusyId(`unban-${target.uid}`);
            try {
              await liftServerBan(target.uid);
              showRoomToast('🛡️', `Lifted ban for ${target.nickname}.`);
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onToggleVip={async (target) => {
            setInspectorBusyId(`vip-${target.uid}`);
            try {
              await setPlatformUserVip(target.uid, !target.isVip);
              showRoomToast('✨', `Updated VIP status for ${target.nickname}.`);
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onToggleAdmin={async (target) => {
            setInspectorBusyId(`admin-${target.uid}`);
            try {
              await setPlatformUserAdmin(
                target.uid,
                target.platformRole !== 'admin',
                currentUser.id
              );
              showRoomToast('🛡️', `Updated Admin role for ${target.nickname}.`);
            } finally {
              setInspectorBusyId(null);
            }
          }}
          onJumpToFinance={() => setInspectedUserUid(null)}
          onJumpToStyling={() => setInspectedUserUid(null)}
          onPreviewRestriction={() => setInspectedUserUid(null)}
        />
      )}
    </div>
  );
}
