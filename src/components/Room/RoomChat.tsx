import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bold,
  Italic,
  Megaphone,
  MessageSquareLock,
  Palette,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  CurrentUser,
  FloatingStageMessage,
  RoomMember,
  SystemBroadcast,
  SystemTagColor,
} from '../../types/talkstage';
import { CHAT_TEXT_COLORS } from '../../data/mockData';
import { getNameClass, getNickStyleClass } from '../../data/customizations';
import { computeInitials, sanitizePublicNickname } from '../../lib/firebase';
import { useLanguage } from '../../contexts/LanguageContext';
import { TagBadge, tagIdForMember } from '../ui/TagBadge';
import { RoyalCrownBadge } from '../ui/RoyalCrownBadge';
import { isOwnerNickname } from '../../lib/owner';

interface RoomChatProps {
  roomId: string;
  roomTitle: string;
  messages: ChatMessage[];
  members?: RoomMember[];
  systemBroadcasts?: SystemBroadcast[];
  floatingMessages: FloatingStageMessage[];
  liveNicknames?: Record<string, string>;
  currentUser: CurrentUser;
  isPlatformOwner: boolean;
  canModerate: boolean;
  whisperTarget: RoomMember | null;
  onClearWhisperTarget: () => void;
  onSendMessage: (opts: {
    text: string;
    textColor?: string;
    isBold?: boolean;
    isItalic?: boolean;
    type?: 'message' | 'whisper';
    whisperToUid?: string;
    whisperToName?: string;
  }) => Promise<void>;
  onSendFloat: (text: string) => void;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onContextUser?: (target: RoomMember, x: number, y: number) => void;
}

const EMOJI_PALETTE = [
  '👏', '🎙️', '🔥', '🎵', '🙌', '😂', '❤️', '✨',
  '🎸', '🎹', '☕', '🌟', '👍', '🎉', '😎', '🤝',
];

const FLOAT_ACCENT_STYLES: Record<
  NonNullable<FloatingStageMessage['accent']>,
  string
> = {
  gold: 'bg-amber-500/92 text-slate-950 border-amber-300',
  sky: 'bg-sky-600/92 text-white border-sky-400',
  rose: 'bg-rose-600/92 text-white border-rose-400',
  emerald: 'bg-emerald-600/92 text-white border-emerald-400',
};

const SYSTEM_TAG_STYLES: Record<
  SystemTagColor,
  { card: string; badge: string; icon: string }
> = {
  gold: {
    card: 'bg-amber-500/12 dark:bg-amber-500/18 border-amber-500/50 text-amber-950 dark:text-amber-50',
    badge: 'bg-amber-500 text-zinc-950',
    icon: 'text-amber-500 dark:text-amber-400',
  },
  crimson: {
    card: 'bg-red-500/12 dark:bg-red-500/20 border-red-500/55 text-red-950 dark:text-red-50',
    badge: 'bg-red-600 text-white',
    icon: 'text-red-500 dark:text-red-400',
  },
  sky: {
    card: 'bg-sky-500/12 dark:bg-sky-500/18 border-sky-500/50 text-sky-950 dark:text-sky-50',
    badge: 'bg-sky-600 text-white',
    icon: 'text-sky-500 dark:text-sky-400',
  },
  emerald: {
    card: 'bg-emerald-500/12 dark:bg-emerald-500/18 border-emerald-500/50 text-emerald-950 dark:text-emerald-50',
    badge: 'bg-emerald-600 text-white',
    icon: 'text-emerald-500 dark:text-emerald-400',
  },
  violet: {
    card: 'bg-violet-500/12 dark:bg-violet-500/20 border-violet-500/50 text-violet-950 dark:text-violet-50',
    badge: 'bg-violet-600 text-white',
    icon: 'text-violet-500 dark:text-violet-400',
  },
};

function resolveMessageTextClass(storedColor?: string): string {
  if (!storedColor || storedColor === 'text-slate-800 dark:text-slate-200') {
    return 'text-slate-900 dark:text-white';
  }
  const matched = CHAT_TEXT_COLORS.find((c) => c.className === storedColor);
  if (matched) return matched.className;

  // Upgrade previously stored Firestore dark-400 classes to bright high-contrast shades
  if (storedColor.includes('sky')) return 'text-sky-700 dark:text-sky-300';
  if (storedColor.includes('emerald')) return 'text-emerald-700 dark:text-emerald-300';
  if (storedColor.includes('amber')) return 'text-amber-700 dark:text-amber-300';
  if (storedColor.includes('rose')) return 'text-rose-700 dark:text-rose-300';
  if (storedColor.includes('violet')) return 'text-violet-700 dark:text-violet-300';
  if (storedColor.includes('teal')) return 'text-teal-700 dark:text-teal-300';
  if (storedColor.includes('orange')) return 'text-orange-700 dark:text-orange-300';
  return 'text-slate-900 dark:text-white';
}

/**
 * Real-time TalkStage chat stream with Firestore sync, private whispers,
 * floating stage banners/reactions, and classic formatting toolbar.
 */
export const RoomChat: React.FC<RoomChatProps> = ({
  roomId,
  roomTitle,
  messages,
  members = [],
  systemBroadcasts = [],
  floatingMessages,
  liveNicknames = {},
  currentUser,
  isPlatformOwner,
  canModerate,
  whisperTarget,
  onClearWhisperTarget,
  onSendMessage,
  onSendFloat,
  onDeleteMessage,
  onContextUser,
}) => {
  const { language, t } = useLanguage();
  const [draft, setDraft] = useState('');
  const [textColorId, setTextColorId] = useState<string>('default');
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [dismissedTagId, setDismissedTagId] = useState<string | null>(null);

  const resolveDisplayNick = (
    uid?: string,
    fallbackName?: string,
    isOwnerRole = false
  ): string => {
    if (uid && uid === currentUser.id) {
      return sanitizePublicNickname(
        currentUser.nickname,
        currentUser.id,
        isPlatformOwner
      );
    }
    if (uid && liveNicknames[uid]) {
      return sanitizePublicNickname(liveNicknames[uid], uid, isOwnerRole);
    }
    return sanitizePublicNickname(fallbackName, uid || '', isOwnerRole);
  };

  const whisperTargetNick = whisperTarget
    ? resolveDisplayNick(
        whisperTarget.uid,
        whisperTarget.nickname,
        whisperTarget.role === 'owner'
      )
    : '';

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const activeColorMeta =
    CHAT_TEXT_COLORS.find((c) => c.id === textColorId) ?? CHAT_TEXT_COLORS[0];

  // Active System Tag Broadcasts matching this room (Global + Room-specific)
  const matchingBroadcasts = useMemo(() => {
    return systemBroadcasts
      .filter(
        (b) =>
          b.isActive &&
          (b.scope === 'global' || b.targetRoomId === roomId)
      )
      .slice(0, 12);
  }, [systemBroadcasts, roomId]);

  const latestBroadcast = matchingBroadcasts[0] || null;

  // Filter whispers so only sender, recipient, or Platform Owner sees them
  const visibleMessages = useMemo(() => {
    return messages.filter((msg) => {
      if (msg.type !== 'whisper') return true;
      return (
        isPlatformOwner ||
        msg.senderId === currentUser.id ||
        msg.whisperToUid === currentUser.id
      );
    });
  }, [messages, currentUser.id, isPlatformOwner]);

  // Unified chronological stream of chat messages + highlighted System Tag broadcasts
  const timelineItems = useMemo(() => {
    const items: Array<
      | { kind: 'msg'; sortMs: number; msg: ChatMessage }
      | { kind: 'tag'; sortMs: number; broadcast: SystemBroadcast }
    > = [
      ...visibleMessages.map((msg, idx) => ({
        kind: 'msg' as const,
        sortMs: msg.createdAtMs ?? idx,
        msg,
      })),
      ...matchingBroadcasts.map((broadcast) => ({
        kind: 'tag' as const,
        sortMs: broadcast.createdAtMs,
        broadcast,
      })),
    ];
    return items.sort((a, b) => a.sortMs - b.sortMs);
  }, [visibleMessages, matchingBroadcasts]);

  const handleSenderContextMenu = (
    e: React.MouseEvent,
    msg: ChatMessage,
    resolvedName: string
  ) => {
    if (!onContextUser || !msg.senderId) return;
    e.preventDefault();
    const existingMember = members.find((m) => m.uid === msg.senderId);
    if (existingMember) {
      onContextUser({ ...existingMember, nickname: resolvedName }, e.clientX, e.clientY);
      return;
    }
    const syntheticMember: RoomMember = {
      id: msg.senderId,
      uid: msg.senderId,
      roomId,
      nickname: resolvedName,
      initials: computeInitials(resolvedName),
      role: msg.senderRole || 'member',
      nickColor: msg.senderColor || 'sky',
      nickGradient: msg.senderGradient || 'none',
      isVip: Boolean(msg.isVip),
      hasCamera: false,
      isHandRaised: false,
      handRaisedAt: 0,
      isMuted: false,
    };
    onContextUser(syntheticMember, e.clientX, e.clientY);
  };

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [timelineItems]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setColorPickerOpen(false);
        setEmojiPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');

    if (whisperTarget) {
      await onSendMessage({
        text: trimmed,
        textColor: activeColorMeta.className,
        isBold,
        isItalic,
        type: 'whisper',
        whisperToUid: whisperTarget.uid,
        whisperToName: whisperTargetNick,
      });
    } else {
      await onSendMessage({
        text: trimmed,
        textColor: activeColorMeta.className,
        isBold,
        isItalic,
        type: 'message',
      });
    }
  };

  const handleFloatShout = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    onSendFloat(trimmed);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#10141E] relative overflow-hidden">
      {/* Live Floating Stage Messages Overlay */}
      <div
        aria-live="off"
        className="pointer-events-none absolute top-2.5 right-4 z-20 flex flex-col items-end gap-1.5 max-w-sm"
      >
        <AnimatePresence>
          {floatingMessages.map((fm) => (
            <motion.div
              key={fm.id}
              initial={{ opacity: 0, x: 28, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={`px-3 py-1.5 rounded-lg border shadow-lg text-xs font-medium flex items-center gap-1.5 backdrop-blur-xs ${
                FLOAT_ACCENT_STYLES[fm.accent || 'sky']
              }`}
            >
              {fm.icon && <span className="text-sm leading-none">{fm.icon}</span>}
              <span className="font-bold">
                {sanitizePublicNickname(fm.senderName)}:
              </span>
              <span className="truncate max-w-[220px]">{fm.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Pinned Top Live Highlight Bar for Latest System Tag Broadcast */}
      {latestBroadcast && dismissedTagId !== latestBroadcast.id && (
        <div
          className={`shrink-0 px-3.5 py-2 border-b text-xs flex items-center justify-between gap-2.5 ${
            SYSTEM_TAG_STYLES[latestBroadcast.tagColor]?.card ||
            SYSTEM_TAG_STYLES.gold.card
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone
              className={`w-3.5 h-3.5 shrink-0 ${
                SYSTEM_TAG_STYLES[latestBroadcast.tagColor]?.icon ||
                SYSTEM_TAG_STYLES.gold.icon
              }`}
            />
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                SYSTEM_TAG_STYLES[latestBroadcast.tagColor]?.badge ||
                SYSTEM_TAG_STYLES.gold.badge
              }`}
            >
              {latestBroadcast.tagLabel}
            </span>
            <span className="font-semibold truncate">
              {latestBroadcast.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedTagId(latestBroadcast.id)}
            aria-label="Dismiss system tag"
            className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Real-Time Chat Stream */}
      <div
        ref={chatScrollRef}
        className="flex-1 overflow-y-auto px-4 py-3 space-y-2 text-[13px]"
        aria-live="polite"
      >
        {timelineItems.length === 0 ? (
          <div className="px-3 py-2 rounded-md bg-slate-100 dark:bg-[#182133] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-100">
            Welcome to TalkStage — Say hello in &ldquo;{roomTitle}&rdquo;. Messages sync live via Firestore.
          </div>
        ) : (
          timelineItems.map((item) => {
            if (item.kind === 'tag') {
              const b = item.broadcast;
              const style =
                SYSTEM_TAG_STYLES[b.tagColor] || SYSTEM_TAG_STYLES.gold;
              const senderLabel = resolveDisplayNick(
                b.sentBy,
                b.sentByName,
                true
              );
              return (
                <div
                  key={`tag-${b.id}`}
                  className={`px-3 py-2 rounded-lg border shadow-xs text-xs flex items-start justify-between gap-3 ${style.card}`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Megaphone className={`w-3.5 h-3.5 shrink-0 ${style.icon}`} />
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${style.badge}`}
                      >
                        {b.tagLabel}
                      </span>
                      <span className="text-[10px] font-mono uppercase opacity-75">
                        {b.scope === 'global'
                          ? language === 'ar'
                            ? 'بث عالمي'
                            : 'GLOBAL ALERT'
                          : language === 'ar'
                            ? 'إعلان للغرفة'
                            : 'ROOM NOTICE'}
                      </span>
                      <span className="text-[11px] opacity-75">
                        · {senderLabel}
                      </span>
                    </div>
                    <p className="font-semibold leading-snug break-words">
                      {b.message}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] tabular-nums opacity-75 shrink-0">
                    {b.timestamp}
                  </span>
                </div>
              );
            }

            const msg = item.msg;
            if (msg.type === 'system') {
              return (
                <div
                  key={msg.id}
                  className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-[#182133] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-100 flex items-baseline justify-between gap-3"
                >
                  <span>{msg.text}</span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-300 shrink-0">
                    {msg.timestamp}
                  </span>
                </div>
              );
            }

            const resolvedSenderName = resolveDisplayNick(
              msg.senderId,
              msg.senderName,
              msg.senderRole === 'owner'
            );

            if (msg.type === 'gift' && msg.giftMeta) {
              return (
                <div
                  key={msg.id}
                  className="px-3 py-1.5 rounded-md bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/35 text-xs flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm leading-none" aria-hidden="true">
                      {msg.giftMeta.icon}
                    </span>
                    <span
                      onContextMenu={(e) =>
                        handleSenderContextMenu(e, msg, resolvedSenderName)
                      }
                      title={
                        onContextUser
                          ? language === 'ar'
                            ? 'كليك يمين للتحكم'
                            : 'Right-click for God-Mode menu'
                          : undefined
                      }
                      className={`font-semibold ${
                        onContextUser ? 'cursor-context-menu hover:underline' : ''
                      } ${getNickStyleClass(
                        msg.senderColor,
                        msg.senderGradient
                      )}`}
                    >
                      {resolvedSenderName}
                    </span>
                    <span className="text-slate-700 dark:text-slate-100">
                      sent a{' '}
                      <strong className="text-amber-700 dark:text-amber-300">
                        {msg.giftMeta.giftName}
                      </strong>{' '}
                      to
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {sanitizePublicNickname(msg.giftMeta.recipientName)}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-amber-700 dark:text-amber-300">
                      · {msg.giftMeta.credits} cr
                    </span>
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-300 shrink-0">
                    {msg.timestamp}
                  </span>
                </div>
              );
            }

            if (msg.type === 'whisper') {
              const isIncoming = msg.whisperToUid === currentUser.id;
              const resolvedWhisperPeer = isIncoming
                ? resolvedSenderName
                : resolveDisplayNick(msg.whisperToUid, msg.whisperToName);
              return (
                <div
                  key={msg.id}
                  className="px-3 py-1.5 rounded-md bg-blue-500/12 dark:bg-blue-500/18 border border-blue-500/40 text-xs flex items-baseline justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <span
                      onContextMenu={(e) =>
                        handleSenderContextMenu(e, msg, resolvedSenderName)
                      }
                      className={`inline-flex items-center gap-1 mr-1.5 text-blue-700 dark:text-sky-200 font-semibold ${
                        onContextUser ? 'cursor-context-menu hover:underline' : ''
                      }`}
                    >
                      <MessageSquareLock className="w-3 h-3 inline shrink-0" />
                      <span>
                        Whisper {isIncoming ? 'from' : 'to'} {resolvedWhisperPeer}:
                      </span>
                    </span>
                    <span className="text-slate-900 dark:text-white italic">
                      {msg.text}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-blue-600 dark:text-sky-300 shrink-0">
                    {msg.timestamp}
                  </span>
                </div>
              );
            }

            const canDeleteMsg = canModerate || msg.senderId === currentUser.id;

            return (
              <div
                key={msg.id}
                className="group flex items-baseline gap-2 leading-relaxed hover:bg-slate-50 dark:hover:bg-slate-800/45 px-1.5 py-0.5 -mx-1.5 rounded"
              >
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0 select-none">
                  {msg.timestamp}
                </span>
                <div className="min-w-0 flex-1 break-words">
                  <span
                    onContextMenu={(e) =>
                      handleSenderContextMenu(e, msg, resolvedSenderName)
                    }
                    title={
                      onContextUser
                        ? language === 'ar'
                          ? 'كليك يمين للتحكم'
                          : 'Right-click for God-Mode menu'
                        : undefined
                    }
                    className={`inline-flex items-center gap-1 mr-1.5 align-middle ${
                      onContextUser ? 'cursor-context-menu' : ''
                    }`}
                  >
                    {isOwnerNickname(resolvedSenderName) ? (
                      <RoyalCrownBadge size="xs" label="TalkStage Owner" />
                    ) : (
                      <TagBadge
                        tagId={tagIdForMember({ role: msg.senderRole, isVip: msg.isVip })}
                      />
                    )}
                    <span
                      className={`font-semibold ${
                        onContextUser ? 'hover:underline' : ''
                      } ${
                        getNameClass({
                          nickname: resolvedSenderName,
                          role: msg.senderRole,
                          isVip: msg.isVip,
                          nickColor: msg.senderColor,
                          nickGradient: msg.senderGradient,
                        })
                      }`}
                    >
                      {resolvedSenderName}:
                    </span>
                  </span>
                  <span
                    className={`${resolveMessageTextClass(msg.textColor)} ${
                      msg.isBold ? 'font-semibold' : ''
                    } ${msg.isItalic ? 'italic' : ''}`}
                  >
                    {msg.text}
                  </span>
                </div>
                {canDeleteMsg && (
                  <button
                    type="button"
                    onClick={() => void onDeleteMessage(msg.id)}
                    title="Delete message"
                    aria-label="Delete message"
                    className="p-1 text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Text Formatting Toolbar + Whisper Banner + Message Input */}
      <div className="shrink-0 border-t border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#131824] px-3.5 py-2">
        {whisperTarget && (
          <div className="mb-2 px-2.5 py-1 rounded-md bg-blue-500/12 border border-blue-500/35 text-xs text-blue-700 dark:text-sky-300 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-medium truncate">
              <MessageSquareLock className="w-3.5 h-3.5 shrink-0" />
              {t('whisperingPrivately')} <strong>{whisperTargetNick}</strong>
            </span>
            <button
              type="button"
              onClick={onClearWhisperTarget}
              className="p-0.5 rounded hover:bg-blue-500/20"
              aria-label="Cancel whisper"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          ref={toolbarRef}
          className="flex items-center justify-between gap-2 mb-2 relative"
        >
          <div className="flex items-center gap-1">
            {/* Font Color Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setColorPickerOpen((p) => !p);
                  setEmojiPickerOpen(false);
                }}
                title="Font Color"
                aria-label="Select text color"
                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#192030] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <Palette className="w-3.5 h-3.5 text-slate-400" />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
                  style={{ backgroundColor: activeColorMeta.swatch }}
                />
              </button>

              {colorPickerOpen && (
                <div className="absolute bottom-9 left-0 z-30 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2C] shadow-xl flex items-center gap-1.5">
                  {CHAT_TEXT_COLORS.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      title={color.label}
                      aria-label={`Color ${color.label}`}
                      onClick={() => {
                        setTextColorId(color.id);
                        setColorPickerOpen(false);
                      }}
                      className={`w-6 h-6 rounded-full flex items-center justify-center border transition-transform hover:scale-110 ${
                        textColorId === color.id
                          ? 'border-blue-500 ring-2 ring-blue-500/40'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{ backgroundColor: color.swatch }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Bold */}
            <button
              type="button"
              onClick={() => setIsBold((p) => !p)}
              aria-pressed={isBold}
              title="Bold text"
              aria-label="Toggle bold text"
              className={`h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors ${
                isBold
                  ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#192030] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>

            {/* Italic */}
            <button
              type="button"
              onClick={() => setIsItalic((p) => !p)}
              aria-pressed={isItalic}
              title="Italic text"
              aria-label="Toggle italic text"
              className={`h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors ${
                isItalic
                  ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#192030] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>

            {/* Emoji Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setEmojiPickerOpen((p) => !p);
                  setColorPickerOpen(false);
                }}
                title="Insert Emoji"
                aria-label="Insert emoji"
                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#192030] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors"
              >
                <Smile className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('chatEmoji')}</span>
              </button>

              {emojiPickerOpen && (
                <div className="absolute bottom-9 left-0 z-30 w-56 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161D2C] shadow-xl grid grid-cols-8 gap-1">
                  {EMOJI_PALETTE.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => `${prev}${emoji}`);
                        setEmojiPickerOpen(false);
                      }}
                      className="h-6 w-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-sm"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stage Float Shout */}
            <button
              type="button"
              disabled={!draft.trim() || !currentUser.emailVerified}
              onClick={handleFloatShout}
              title="Float your typed message across the stage"
              className="h-7 px-2 rounded-md border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 text-amber-700 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Sparkles className="w-3 h-3" />
              <span className="hidden md:inline">{t('chatFloat')}</span>
            </button>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-300">
            {draft.length}/500
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            maxLength={500}
            disabled={!currentUser.emailVerified}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              !currentUser.emailVerified
                ? t('chatVerifyPlaceholder')
                : whisperTarget
                  ? `${t('chatWhisperPlaceholder')} ${whisperTargetNick}...`
                  : `${t('chatMessagePlaceholder')} ${roomTitle}...`
            }
            aria-label="Chat message"
            className={`flex-1 h-9 px-3 text-sm rounded-lg bg-white dark:bg-[#0F1523] border placeholder:text-slate-500 dark:placeholder:text-slate-400 caret-blue-600 dark:caret-white focus:outline-none focus:ring-2 disabled:opacity-65 ${
              whisperTarget
                ? 'border-sky-500/70 focus:ring-sky-500/50'
                : 'border-slate-300 dark:border-slate-600/90 focus:ring-blue-500/50'
            } ${activeColorMeta.className} ${isBold ? 'font-semibold' : ''} ${
              isItalic ? 'italic' : ''
            }`}
          />
          <button
            type="submit"
            disabled={!draft.trim() || !currentUser.emailVerified}
            className={`h-9 px-4 rounded-lg disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              whisperTarget
                ? 'bg-sky-600 hover:bg-sky-500'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {whisperTarget ? (
              <MessageSquareLock className="w-3.5 h-3.5" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {whisperTarget ? t('chatWhisper') : t('chatSend')}
          </button>
        </form>
      </div>
    </div>
  );
};
