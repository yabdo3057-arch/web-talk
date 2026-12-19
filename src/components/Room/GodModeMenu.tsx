import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Ban,
  Bot,
  Eye,
  Lock,
  MessageSquareLock,
  Mic,
  MicOff,
  Shield,
  ShieldOff,
  Skull,
  Unlock,
  UserMinus,
  Volume2,
} from 'lucide-react';
import { RoomMember } from '../../types/talkstage';
import { getNickStyleClass } from '../../data/customizations';
import { isSimulatedBotUid } from '../../hooks/useFirestoreRooms';
import { useLanguage } from '../../contexts/LanguageContext';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

export interface GodModeContextState {
  member: RoomMember;
  x: number;
  y: number;
}

interface GodModeMenuProps {
  context: GodModeContextState | null;
  currentUid: string;
  currentSpeakerId: string;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  isRoomOwner: boolean;
  /** Room Admin / Super Admin: moderates ordinary members only. */
  isRoomStaff?: boolean;
  targetProfileLocked?: boolean;
  onClose: () => void;
  onToggleMute: (member: RoomMember) => Promise<void> | void;
  onGiveMic: (member: RoomMember) => Promise<void> | void;
  onRevokeMic?: (member: RoomMember) => Promise<void> | void;
  onWhisper: (member: RoomMember) => void;
  onSetRoomRole: (
    member: RoomMember,
    nextRole: 'superAdmin' | 'admin' | 'member'
  ) => Promise<void> | void;
  /** Red dot: restrict / allow voice, video or text for a member. */
  onSetRestriction?: (
    member: RoomMember,
    patch: {
      restrictVoice?: boolean;
      restrictVideo?: boolean;
      restrictText?: boolean;
    }
  ) => Promise<void> | void;
  /** Bounce: 24 hour kick. */
  onBounce?: (member: RoomMember) => Promise<void> | void;
  onKick: (member: RoomMember) => Promise<void> | void;
  onBanFromStage: (member: RoomMember) => Promise<void> | void;
  onGlobalBan?: (member: RoomMember) => Promise<void> | void;
  onInspectUser?: (member: RoomMember) => void;
  onToggleLockNickname?: (
    member: RoomMember,
    nextLocked: boolean
  ) => Promise<void> | void;
}

/**
 * Complete God-Mode right-click context menu across TalkStage rooms, cameras,
 * member lists, mic queues, and chat streams for Platform Owners, Admins & Room Owners.
 */
export const GodModeMenu: React.FC<GodModeMenuProps> = ({
  context,
  currentUid,
  currentSpeakerId,
  isPlatformOwner,
  isAdmin,
  isRoomOwner,
  isRoomStaff = false,
  targetProfileLocked = false,
  onClose,
  onToggleMute,
  onGiveMic,
  onRevokeMic,
  onWhisper,
  onSetRoomRole,
  onKick,
  onBanFromStage,
  onSetRestriction,
  onBounce,
  onGlobalBan,
  onInspectUser,
  onToggleLockNickname,
}) => {
  const { language, dir, t } = useLanguage();
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: context?.x ?? 0,
    top: context?.y ?? 0,
  });

  useLayoutEffect(() => {
    if (!context) return;
    const menuWidth = menuRef.current?.offsetWidth ?? 256;
    const menuHeight = menuRef.current?.offsetHeight ?? 420;
    const pad = 10;
    const clampedLeft = Math.min(
      Math.max(pad, context.x),
      window.innerWidth - menuWidth - pad
    );
    const clampedTop = Math.min(
      Math.max(pad, context.y),
      window.innerHeight - menuHeight - pad
    );
    setCoords({ left: clampedLeft, top: clampedTop });
  }, [context]);

  useEffect(() => {
    if (!context) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleScroll = () => onClose();

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScroll);
    };
  }, [context, onClose]);

  if (!context) return null;

  const { member } = context;
  const isSelf = member.uid === currentUid;
  const isBot = isSimulatedBotUid(member.uid);
  const isCurrentSpeaker = currentSpeakerId === member.uid;
  const canModerateTarget =
    !isSelf &&
    (isPlatformOwner ||
      ((isAdmin || isRoomOwner) && member.role !== 'owner') ||
      (isRoomStaff && member.role === 'member'));

  const canPromoteRoomAdmin =
    !isSelf &&
    (isPlatformOwner || isAdmin || isRoomOwner) &&
    member.role !== 'owner';

  const canInspectAccount = isAdmin && Boolean(onInspectUser);
  const canToggleNickLock =
    isAdmin &&
    Boolean(onToggleLockNickname) &&
    (isPlatformOwner || (!isSelf && member.role !== 'owner'));
  const canServerBan =
    isAdmin &&
    !isSelf &&
    member.role !== 'owner' &&
    Boolean(onGlobalBan);

  const runAndClose = (fn: () => void | Promise<void>) => {
    void fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      dir={dir}
      role="menu"
      aria-label={`Moderation actions for ${member.nickname}`}
      style={{ left: coords.left, top: coords.top }}
      className="fixed z-50 w-64 rounded-xl border border-slate-200 dark:border-amber-500/40 bg-white/98 dark:bg-[#0F1420]/98 backdrop-blur-md shadow-2xl overflow-hidden text-xs select-none"
    >
      {/* Target Header & Privilege Tier */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#151C2C] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {member.role === 'owner' ? (
            <RoyalCrownBadge size="xs" />
          ) : member.role === 'admin' ? (
            <AdminRedBadge size="xs" />
          ) : isBot ? (
            <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : null}
          <span
            className={`font-semibold truncate ${getNickStyleClass(
              member.nickColor,
              member.nickGradient
            )}`}
          >
            {member.nickname}
            {isSelf ? (language === 'ar' ? ' (أنت)' : ' (You)') : ''}
          </span>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 shrink-0">
          {isBot ? 'BOT' : isPlatformOwner ? 'GOD MODE' : 'MOD'}
        </span>
      </div>

      {/* Stage Communication & Mic Stage Access */}
      <div className="p-1.5 space-y-0.5">
        {!isSelf && (
          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(() => onWhisper(member))}
            className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-blue-500/12 hover:text-blue-700 dark:hover:text-sky-300 flex items-center gap-2 transition-colors"
          >
            <MessageSquareLock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{t('godModeWhisper')}</span>
          </button>
        )}

        {(isPlatformOwner || isAdmin || isRoomOwner) &&
          (isCurrentSpeaker && onRevokeMic ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onRevokeMic(member))}
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 flex items-center gap-2 transition-colors font-medium"
            >
              <MicOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{t('godModeRevokeMic')}</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onGiveMic(member))}
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-emerald-500/12 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center gap-2 transition-colors"
            >
              <Mic className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{t('godModeGrantMic')}</span>
            </button>
          ))}
      </div>

      {/* Admin Inspection & Nickname Lock Controls */}
      {(canInspectAccount || canToggleNickLock) && (
        <div className="p-1.5 border-t border-slate-100 dark:border-slate-800/90 space-y-0.5">
          {canInspectAccount && onInspectUser && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onInspectUser(member))}
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 flex items-center gap-2 transition-colors font-medium"
            >
              <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{t('godModeInspect')}</span>
            </button>
          )}

          {canToggleNickLock && onToggleLockNickname && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onToggleLockNickname(member, !targetProfileLocked)
                )
              }
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-amber-500/12 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-2 transition-colors"
            >
              {targetProfileLocked ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>{t('godModeUnlockNick')}</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{t('godModeLockNick')}</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Room Moderation & Role Controls */}
      {canModerateTarget && (
        <div className="p-1.5 border-t border-slate-100 dark:border-slate-800/90 space-y-0.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(() => onToggleMute(member))}
            className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-amber-500/12 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-2 transition-colors"
          >
            {member.isMuted ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{t('godModeUnmute')}</span>
              </>
            ) : (
              <>
                <MicOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{t('godModeMute')}</span>
              </>
            )}
          </button>

          {onSetRestriction && (
            <div className="px-2.5 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800/90 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                <span>Red dot</span>
              </div>
              <div className="flex gap-1">
                {(
                  [
                    ['restrictVoice', 'Voice'],
                    ['restrictVideo', 'Video'],
                    ['restrictText', 'Text'],
                  ] as const
                ).map(([key, label]) => {
                  const on = Boolean(member[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      role="menuitem"
                      onClick={() =>
                        runAndClose(() => onSetRestriction(member, { [key]: !on }))
                      }
                      className={`flex-1 px-1.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                        on
                          ? 'bg-red-600 text-white border-red-600'
                          : 'text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-red-500/10'
                      }`}
                    >
                      {label}
                      {on ? ' ✕' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {canPromoteRoomAdmin && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                runAndClose(() =>
                  onSetRoomRole(
                    member,
                    member.role === 'admin' ? 'member' : 'admin'
                  )
                )
              }
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-red-500/12 hover:text-red-700 dark:hover:text-red-300 flex items-center gap-2 transition-colors"
            >
              {member.role === 'admin' ? (
                <>
                  <ShieldOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{t('godModeDemoteAdmin')}</span>
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  <span>{t('godModePromoteAdmin')}</span>
                </>
              )}
            </button>
          )}

          {!isSelf &&
            (isPlatformOwner || isRoomOwner) &&
            member.role !== 'owner' && (
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runAndClose(() =>
                    onSetRoomRole(
                      member,
                      member.role === 'superAdmin' ? 'member' : 'superAdmin'
                    )
                  )
                }
                className="w-full px-2.5 py-1.5 rounded-lg text-start text-slate-700 dark:text-slate-200 hover:bg-red-500/12 hover:text-red-700 dark:hover:text-red-300 flex items-center gap-2 transition-colors"
              >
                <Shield className="w-3.5 h-3.5 text-red-700 shrink-0" />
                <span>
                  {member.role === 'superAdmin'
                    ? 'Remove Super Admin'
                    : 'Make Super Admin'}
                </span>
              </button>
            )}
        </div>
      )}

      {/* Kick, Room Ban & Server-Side Ban Controls */}
      {canModerateTarget && (
        <div className="p-1.5 border-t border-slate-100 dark:border-slate-800/90 space-y-0.5">
          {onBounce && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onBounce(member))}
              className="w-full px-2.5 py-1.5 rounded-lg text-start text-orange-700 dark:text-orange-300 hover:bg-orange-500/15 flex items-center gap-2 transition-colors font-medium"
            >
              <UserMinus className="w-3.5 h-3.5 shrink-0" />
              <span>Bounce (24h)</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(() => onKick(member))}
            className="w-full px-2.5 py-1.5 rounded-lg text-start text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 flex items-center gap-2 transition-colors font-medium"
          >
            <UserMinus className="w-3.5 h-3.5 shrink-0" />
            <span>{t('godModeKick')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(() => onBanFromStage(member))}
            className="w-full px-2.5 py-1.5 rounded-lg text-start text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 flex items-center gap-2 transition-colors font-semibold"
          >
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>{t('godModeRoomBan')}</span>
          </button>

          {canServerBan && onGlobalBan && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onGlobalBan(member))}
              className="w-full px-2.5 py-1.5 rounded-lg text-start bg-rose-600/12 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white flex items-center gap-2 transition-colors font-bold"
            >
              <Skull className="w-3.5 h-3.5 shrink-0" />
              <span>{t('godModeServerBan')}</span>
            </button>
          )}
        </div>
      )}

      {!canModerateTarget && isSelf && !canInspectAccount && (
        <div className="px-3 py-2 text-[11px] text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-slate-800">
          {language === 'ar'
            ? 'اضغط كليك يمين على أي مستخدم آخر لإظهار أدوات الإدارة الكاملة.'
            : 'Right-click any other user for full God-Mode controls.'}
        </div>
      )}
    </div>
  );
};
