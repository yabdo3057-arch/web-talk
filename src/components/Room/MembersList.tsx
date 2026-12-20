import React, { useMemo, useState } from 'react';
import {
  Hand,
  MessageSquare,
  MessageSquareLock,
  MicOff,
  MoreVertical,
  Search,
  Users,
  Video,
} from 'lucide-react';
import { RoomMember } from '../../types/talkstage';
import { getNameClass } from '../../data/customizations';
import { computeInitials, sanitizePublicNickname } from '../../lib/firebase';
import { useLanguage } from '../../contexts/LanguageContext';
import { AudioEqualizer } from '../AudioEqualizer';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';
import { RedDot, TagBadge, tagIdForMember } from '../ui/TagBadge';
import { isOwnerNickname } from '../../lib/owner';
import { ActiveDmTarget } from '../DirectMessageDrawer';

interface MembersListProps {
  members: RoomMember[];
  liveNicknames?: Record<string, string>;
  currentUserId: string;
  currentSpeakerId: string;
  remoteSpeakingMap?: Record<string, boolean>;
  canModerate: boolean;
  onOpenDm: (target: ActiveDmTarget) => void;
  onWhisperMember: (member: RoomMember) => void;
  onOpenGodMode: (member: RoomMember, x: number, y: number) => void;
}

/**
 * Hierarchical Paltalk-style room members list:
 * Owner (3D Gold Crown) <- Admins (Red Shield Badge) <- Regular Members
 */
export const MembersList: React.FC<MembersListProps> = ({
  members,
  liveNicknames = {},
  currentUserId,
  currentSpeakerId,
  remoteSpeakingMap = {},
  canModerate,
  onOpenDm,
  onWhisperMember,
  onOpenGodMode,
}) => {
  const { t } = useLanguage();
  const [memberSearch, setMemberSearch] = useState('');

  const resolvedMembers = useMemo(() => {
    return members.map((m) => {
      const displayNick = sanitizePublicNickname(
        liveNicknames[m.uid] || m.nickname,
        m.uid,
        m.role === 'owner'
      );
      return {
        ...m,
        nickname: displayNick,
        initials: computeInitials(displayNick),
      };
    });
  }, [members, liveNicknames]);

  const { owners, superAdmins, admins, regularMembers } = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const filtered = resolvedMembers
      .filter((m) => (q ? m.nickname.toLowerCase().includes(q) : true))
      .sort((a, b) => a.nickname.localeCompare(b.nickname));
    return {
      owners: filtered.filter((m) => m.role === 'owner'),
      superAdmins: filtered.filter((m) => m.role === 'superAdmin'),
      admins: filtered.filter((m) => m.role === 'admin'),
      regularMembers: filtered.filter((m) => m.role === 'member'),
    };
  }, [resolvedMembers, memberSearch]);

  const sections = [
    {
      key: 'owner',
      title: t('ownersSection'),
      items: owners,
      headerIcon: <RoyalCrownBadge size="xs" />,
      accentText: 'text-amber-600 dark:text-amber-400',
    },
    {
      key: 'superAdmin',
      title: t('superAdminsSection'),
      items: superAdmins,
      headerIcon: <AdminRedBadge size="xs" />,
      accentText: 'text-red-700 dark:text-red-400',
    },
    {
      key: 'admin',
      title: t('adminsSection'),
      items: admins,
      headerIcon: <AdminRedBadge size="xs" />,
      accentText: 'text-red-600 dark:text-red-400',
    },
    {
      key: 'member',
      title: t('membersSection'),
      items: regularMembers,
      headerIcon: <Users className="w-3 h-3 text-slate-400" />,
      accentText: 'text-slate-500 dark:text-slate-400',
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <h2 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
            {t('roomMembers')}
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          {canModerate && (
            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium hidden xl:inline">
              {t('rightClickToMod')}
            </span>
          )}
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {members.length} {t('liveLabel')}
          </span>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800/70 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder={t('findMember')}
            aria-label={t('findMember')}
            className="w-full h-7 pl-8 pr-2.5 text-xs rounded-md bg-slate-100 dark:bg-[#161C28] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
      </div>

      {/* Hierarchical Member Groups */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3.5">
        {sections.map(
          (group) =>
            group.items.length > 0 && (
              <div key={group.key}>
                <div className="px-2 mb-1 flex items-center justify-between text-[11px] font-semibold">
                  <span
                    className={`inline-flex items-center gap-1.5 ${group.accentText}`}
                  >
                    {group.headerIcon}
                    <span>{group.title}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {group.items.length}
                  </span>
                </div>

                <div className="space-y-0.5">
                  {group.items.map((member) => {
                    const isSelf = member.uid === currentUserId;
                    const isSpeaking =
                      !member.isMuted &&
                      (currentSpeakerId === member.uid ||
                        Boolean(remoteSpeakingMap[member.uid]));

                    return (
                      <div
                        key={member.uid}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onOpenGodMode(member, e.clientX, e.clientY);
                        }}
                        title={
                          canModerate
                            ? 'Right-click for GodMode moderation menu'
                            : 'Right-click to whisper'
                        }
                        className="group px-2 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-[#161D2B] flex items-center justify-between gap-2 transition-colors cursor-context-menu"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOwnerNickname(member.nickname) ? (
                            <RoyalCrownBadge size="xs" label="TalkStage Owner" />
                          ) : (
                            <TagBadge tagId={tagIdForMember(member)} />
                          )}
                          <RedDot
                            voice={member.restrictVoice}
                            video={member.restrictVideo}
                            text={member.restrictText}
                          />

                          <span
                            className={`text-xs font-medium truncate ${
                              getNameClass({
                                nickname: member.nickname,
                                role: member.role,
                                isVip: member.isVip,
                                nickColor: member.nickColor,
                                nickGradient: member.nickGradient,
                              })
                            } ${member.isMuted ? 'line-through opacity-65' : ''}`}
                          >
                            {member.nickname}
                            {isSelf ? ' (You)' : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {member.isMuted && (
                            <span
                              title="Muted by moderator"
                              className="inline-flex items-center justify-center text-rose-500"
                            >
                              <MicOff className="w-3 h-3" />
                            </span>
                          )}
                          {isSpeaking && (
                            <AudioEqualizer active={true} size="sm" tone="emerald" />
                          )}
                          {member.isHandRaised && (
                            <Hand
                              className="w-3 h-3 text-amber-500"
                              aria-label="Hand raised"
                            />
                          )}
                          {member.hasCamera && (
                            <Video
                              className="w-3 h-3 text-sky-500"
                              aria-label="Camera active"
                            />
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => onWhisperMember(member)}
                              title={`Private whisper to ${member.nickname}`}
                              aria-label={`Private whisper to ${member.nickname}`}
                              className="p-0.5 rounded text-slate-400 hover:text-sky-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                            >
                              <MessageSquareLock className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenDm({
                                  id: member.uid,
                                  nickname: member.nickname,
                                  initials: member.initials,
                                  nickColor: member.nickColor,
                                  isVip: member.isVip,
                                  isOnline: true,
                                  subtitle: 'In this stage right now',
                                })
                              }
                              title={`Private message ${member.nickname}`}
                              aria-label={`Private message ${member.nickname}`}
                              className="p-0.5 rounded text-slate-400 hover:text-blue-500 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canModerate && !isSelf && (
                            <button
                              type="button"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                onOpenGodMode(member, rect.left - 180, rect.bottom + 4);
                              }}
                              title={`GodMode actions for ${member.nickname}`}
                              aria-label={`Moderation menu for ${member.nickname}`}
                              className="p-0.5 rounded text-slate-400 hover:text-amber-500 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
        )}

        {owners.length === 0 && admins.length === 0 && regularMembers.length === 0 && (
          <p className="text-xs text-slate-400 text-center py-6">
            No members match &ldquo;{memberSearch}&rdquo;
          </p>
        )}
      </div>
    </div>
  );
};
