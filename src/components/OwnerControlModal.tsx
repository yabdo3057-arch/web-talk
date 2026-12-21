import React, { useEffect, useMemo, useState } from 'react';
import { MaskedEmail } from './ui/MaskedEmail';
import {
  Ban,
  Check,
  Lock,
  Megaphone,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { ChatRoom, PlatformSettings, UserProfile } from '../types/talkstage';
import { getNickStyleClass } from '../data/customizations';
import {
  enforceServerBan,
  liftServerBan,
  setPlatformUserAdmin,
  setPlatformUserLocked,
} from '../hooks/useFirestoreRooms';
import { useLanguage } from '../contexts/LanguageContext';
import { RatingBadge } from './RatingBadge';
import { AdminRedBadge, RoyalCrownBadge } from './ui/RoyalCrownBadge';

interface OwnerControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  isPlatformOwner: boolean;
  currentUid: string;
  currentNickname: string;
  settings: PlatformSettings;
  onSaveSettings: (next: Partial<PlatformSettings>) => Promise<void>;
  rooms: ChatRoom[];
  onDeleteRoom: (roomId: string) => Promise<void>;
  profiles: UserProfile[];
}

type AdminTab = 'announcements' | 'settings' | 'rooms' | 'users';

export const OwnerControlModal: React.FC<OwnerControlModalProps> = ({
  isOpen,
  onClose,
  isPlatformOwner,
  currentUid,
  currentNickname,
  settings,
  onSaveSettings,
  rooms,
  onDeleteRoom,
  profiles,
}) => {
  const { dir, t, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<AdminTab>('announcements');
  const [userLookup, setUserLookup] = useState('');
  const [announcementText, setAnnouncementText] = useState(
    settings.announcementText
  );
  const [announcementActive, setAnnouncementActive] = useState(
    settings.announcementActive
  );
  const [allowRoomCreation, setAllowRoomCreation] = useState(
    settings.allowRoomCreation
  );
  const [maxCamsPerRoom, setMaxCamsPerRoom] = useState(
    settings.maxCamsPerRoom
  );
  const [maintenanceNotice, setMaintenanceNotice] = useState(
    settings.maintenanceNotice
  );
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(
    null
  );

  const filteredProfiles = useMemo(() => {
    const q = userLookup.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.nickname.toLowerCase().includes(q) ||
        (p.realName || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q) ||
        p.platformRole.toLowerCase().includes(q)
    );
  }, [profiles, userLookup]);

  useEffect(() => {
    setAnnouncementText(settings.announcementText);
    setAnnouncementActive(settings.announcementActive);
    setAllowRoomCreation(settings.allowRoomCreation);
    setMaxCamsPerRoom(settings.maxCamsPerRoom);
    setMaintenanceNotice(settings.maintenanceNotice);
  }, [settings, isOpen]);

  if (!isOpen) return null;

  const triggerSaved = (msg: string) => {
    setSavedFeedback(msg);
    window.setTimeout(() => setSavedFeedback(null), 2600);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        announcementText: announcementText.trim(),
        announcementActive: announcementText.trim().length > 0 && announcementActive,
        announcementPinnedBy: currentNickname,
      });
      triggerSaved('Global announcement synced to all users.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearAnnouncement = async () => {
    setSaving(true);
    try {
      setAnnouncementText('');
      setAnnouncementActive(false);
      await onSaveSettings({
        announcementText: '',
        announcementActive: false,
        announcementPinnedBy: currentNickname,
      });
      triggerSaved('Global announcement unpinned.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePlatformConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        allowRoomCreation,
        maxCamsPerRoom,
        maintenanceNotice: maintenanceNotice.trim(),
      });
      triggerSaved('Platform settings updated live.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-console-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-2xl max-h-[85vh] rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#111622] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 flex items-center justify-center">
              {isPlatformOwner ? (
                <RoyalCrownBadge size="sm" />
              ) : (
                <AdminRedBadge size="sm" />
              )}
            </div>
            <div>
              <h2
                id="owner-console-title"
                className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
              >
                {isPlatformOwner ? 'Owner Control Console' : 'Admin Moderation Console'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time Firestore announcements, room moderation, and platform governance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close owner console"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto shrink-0">
          {(
            [
              { id: 'announcements', label: 'Global Announcements', icon: Megaphone },
              { id: 'settings', label: 'Platform Settings', icon: Settings },
              { id: 'rooms', label: `Active Rooms (${rooms.length})`, icon: Radio },
              { id: 'users', label: `Users & Roles (${profiles.length})`, icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-500 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Feedback Banner */}
        {savedFeedback && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2 shrink-0">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{savedFeedback}</span>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'announcements' && (
            <form onSubmit={handleSaveAnnouncement} className="space-y-4">
              <div>
                <label
                  htmlFor="global-announcement-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Pinned Global Announcement Banner
                </label>
                <textarea
                  id="global-announcement-input"
                  rows={3}
                  maxLength={280}
                  value={announcementText}
                  onChange={(e) => setAnnouncementText(e.target.value)}
                  placeholder="Broadcast a live announcement across every user's TalkStage directory and active room..."
                  className="w-full p-3 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E16] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Shown live at the top of the workspace for all connected members.</span>
                  <span className="font-mono tabular-nums">
                    {announcementText.length}/280
                  </span>
                </div>
              </div>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B28] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Pin Banner Live
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Toggle visibility without erasing your announcement draft
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={announcementActive}
                  onChange={(e) => setAnnouncementActive(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
              </label>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={saving || !settings.announcementActive}
                  onClick={handleClearAnnouncement}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
                >
                  Unpin Banner
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save & Publish Announcement'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'settings' && (
            <form onSubmit={handleSavePlatformConfig} className="space-y-4">
              <label className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B28] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Allow Members to Create Rooms
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enforced in Firestore security rules. When off, only Owner/Admins can open new stages.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allowRoomCreation}
                  onChange={(e) => setAllowRoomCreation(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
              </label>

              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B28] flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Default Max Simultaneous Webcams
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Controls the upper camera grid cap across chatrooms (4 to 8 cams)
                  </div>
                </div>
                <select
                  value={maxCamsPerRoom}
                  onChange={(e) => setMaxCamsPerRoom(Number(e.target.value))}
                  className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131D] text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value={4}>4 Cams</option>
                  <option value={6}>6 Cams</option>
                  <option value={8}>8 Cams</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="maintenance-notice"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Platform Status / Maintenance Notice (Optional)
                </label>
                <input
                  id="maintenance-notice"
                  type="text"
                  maxLength={200}
                  value={maintenanceNotice}
                  onChange={(e) => setMaintenanceNotice(e.target.value)}
                  placeholder="Leave blank for normal operation"
                  className="w-full h-9 px-3 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0E16] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Platform Settings'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'rooms' && (
            <div className="space-y-2">
              {rooms.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  No active rooms in Firestore.
                </p>
              ) : (
                rooms.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#151B28] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <RatingBadge rating={r.rating} />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {r.title}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {r.category} · Owner: {r.ownerName} · {r.activeUsersCount} users
                      </div>
                    </div>

                    {confirmDeleteRoomId === r.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteRoom(r.id);
                            setConfirmDeleteRoomId(null);
                            triggerSaved(`Deleted room "${r.title}".`);
                          }}
                          className="h-7 px-2.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoomId(null)}
                          className="h-7 px-2 rounded border border-slate-300 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoomId(r.id)}
                        className="h-7 px-2.5 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Room
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'users' && (
            <div dir={dir} className="space-y-3">
              {/* Global User Lookup Bar (username, email, or UID) */}
              <div className="relative">
                <Search
                  className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                    dir === 'rtl' ? 'right-3' : 'left-3'
                  }`}
                />
                <input
                  type="text"
                  value={userLookup}
                  onChange={(e) => setUserLookup(e.target.value)}
                  placeholder={t('globalSearchPlaceholder')}
                  className={`w-full h-9 rounded-lg bg-slate-50 dark:bg-[#0B0E16] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 ${
                    dir === 'rtl' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>

              {filteredProfiles.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  {language === 'ar'
                    ? 'لا توجد حسابات مطابقة للبحث.'
                    : 'No matching registered user profiles.'}
                </p>
              ) : (
                filteredProfiles.map((p) => {
                  const isSelf = p.uid === currentUid;
                  const isRowOwner = p.platformRole === 'owner';
                  return (
                    <div
                      key={p.uid}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#151B28] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-slate-200 dark:bg-[#1F2739] text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden">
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
                        <div className="min-w-0 leading-tight">
                          <div className="flex items-center gap-1.5">
                            {p.platformRole === 'owner' && (
                              <RoyalCrownBadge size="xs" />
                            )}
                            {p.platformRole === 'admin' && (
                              <AdminRedBadge size="xs" />
                            )}
                            <span
                              className={`text-xs font-semibold truncate ${getNickStyleClass(
                                p.nickColor,
                                p.nickGradient
                              )}`}
                            >
                              {p.nickname}
                              {isSelf ? ' (You)' : ''}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                            {p.realName ? `${p.realName} · ` : ''}
                            {p.email ? (
                              <>
                                <MaskedEmail email={p.email} /> ·{' '}
                              </>
                            ) : null}
                            {p.platformRole} · {p.credits.toLocaleString()} cr
                            {p.profileLocked ? ' · NICK LOCKED' : ''}
                            {p.isLocked ? ' · LOCKED' : ''}
                            {p.isBanned ? ` · ${p.banType.toUpperCase()} BAN` : ''}
                          </div>
                        </div>
                      </div>

                      {!isSelf && !isRowOwner && (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {isPlatformOwner && (
                            <button
                              type="button"
                              onClick={async () => {
                                const promote = p.platformRole !== 'admin';
                                await setPlatformUserAdmin(
                                  p.uid,
                                  promote,
                                  currentUid
                                );
                                triggerSaved(
                                  promote
                                    ? `Promoted ${p.nickname} to Platform Admin.`
                                    : `Revoked Admin role from ${p.nickname}.`
                                );
                              }}
                              className="h-7 px-2.5 rounded-md border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                            >
                              {p.platformRole === 'admin' ? (
                                <>
                                  <ShieldOff className="w-3 h-3" />
                                  Revoke Admin
                                </>
                              ) : (
                                <>
                                  <Shield className="w-3 h-3" />
                                  Make Admin
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={async () => {
                              await setPlatformUserLocked(p.uid, !p.isLocked);
                              triggerSaved(
                                p.isLocked
                                  ? `Unlocked ${p.nickname}.`
                                  : `Locked/frozen ${p.nickname}'s account.`
                              );
                            }}
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              p.isLocked
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                            }`}
                          >
                            {p.isLocked ? (
                              <Unlock className="w-3 h-3" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                            {p.isLocked
                              ? t('unlockAccountBtn')
                              : t('lockAccountBtn')}
                          </button>

                          {p.isBanned ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await liftServerBan(p.uid);
                                triggerSaved(`Lifted server ban for ${p.nickname}.`);
                              }}
                              className="h-7 px-2.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              {t('liftBanBtn')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                await enforceServerBan({
                                  targetUid: p.uid,
                                  targetNickname: p.nickname,
                                  banType: 'server',
                                  reason: 'Server ban enforced from Owner Console',
                                  bannedByUid: currentUid,
                                  bannedByName: currentNickname,
                                });
                                triggerSaved(
                                  `Server-banned ${p.nickname} and revoked live session.`
                                );
                              }}
                              className="h-7 px-2.5 rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                            >
                              <Ban className="w-3 h-3" />
                              {t('serverBanBtn')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
