export type RoomCategory =
  | 'All Rooms'
  | 'Music & Singing'
  | 'Culture & History'
  | 'Tech & AI'
  | 'General Chat';

export type RoomCategoryValue = Exclude<RoomCategory, 'All Rooms'>;

export type RoomCountry =
  | 'All Countries'
  | 'Global'
  | 'United States'
  | 'United Kingdom'
  | 'Egypt & MENA'
  | 'Canada'
  | 'Germany'
  | 'Japan';

export type RoomCountryValue = Exclude<RoomCountry, 'All Countries'>;

export type AgeRating = 'G' | 'R' | 'A';

export type OnlineStatus = 'Online' | 'Away' | 'Invisible';

/** Room-level tiers (Paltalk): Room Owner > Super Admin > Admin > Member. */
export type MemberRole = 'owner' | 'superAdmin' | 'admin' | 'member';

/** Who may assign / remove room Admins (the room owner chooses). */
export type AdminAssignPolicy = 'owner' | 'superAdminAndOwner';

/** How the room mic is shared: raise-hand queue or free-for-all. */
export type MicMode = 'queue' | 'free';

/** Kinds of visible tag (the colored letter circle / star next to a name). */
export type TagKind = 'role' | 'subscription' | 'staff' | 'custom';

/** Tags are data (collection `tag_definitions`), so the owner can add/edit them. */
export interface TagDefinition {
  id: string;
  kind: TagKind;
  label: string;
  /** One or two characters shown in the circle, e.g. "A" or "VIP". */
  letter: string;
  /** Hex color of the circle. */
  color: string;
  /** Sort / precedence; higher shows first. */
  rank: number;
}

/** Red dot (Paltalk "Restrict"): an admin limits what a member may do in a room. */
export interface MemberRestrictions {
  restrictVoice?: boolean;
  restrictVideo?: boolean;
  restrictText?: boolean;
}

export type BanType = 'none' | 'temporary' | 'permanent' | 'server';

export type NickColorKey =
  | 'gold'
  | 'sky'
  | 'rose'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'teal'
  | 'coral'
  | 'slate';

export type NickGradientId =
  | 'none'
  | 'royal-gold'
  | 'crimson-ember'
  | 'ocean-aurora'
  | 'emerald-jade'
  | 'amethyst-pulse'
  | 'sunset-copper'
  | 'platinum-frost'
  | 'rose-velvet';

export type RoomTitleGradientId =
  | 'none'
  | 'gold-stage'
  | 'electric-sky'
  | 'ruby-velvet'
  | 'emerald-club'
  | 'midnight-violet'
  | 'desert-amber';

export type RoomThemeId =
  | 'default'
  | 'obsidian'
  | 'midnight-blue'
  | 'royal-amber'
  | 'emerald-studio'
  | 'crimson-lounge';

export interface ServerBanRecord {
  uid: string;
  nickname: string;
  banType: Exclude<BanType, 'none'>;
  reason: string;
  expiresAt: number;
  bannedBy: string;
  bannedByName: string;
  timestamp?: string;
}

export interface UserProfile {
  uid: string;
  nickname: string;
  initials: string;
  avatarUrl: string;
  email?: string; // Hydrated exclusively for Platform Owner & Admins via /users_private
  realName?: string; // Hydrated exclusively for Platform Owner & Admins via /users_private (never public)
  nickColor: NickColorKey;
  nickGradient: NickGradientId;
  unlockedNickGradients: NickGradientId[];
  unlockedRoomThemes: RoomThemeId[];
  isVip: boolean;
  credits: number;
  status: OnlineStatus;
  platformRole: MemberRole;
  isBanned: boolean;
  isLocked: boolean;
  profileLocked: boolean; // Admin-enforced lock preventing user nickname/profile edits
  banType: BanType;
  banReason: string;
  banExpiresAt: number;
  currentRoomId: string;
  currentRoomTitle: string;
}

export interface CurrentUser {
  id: string;
  nickname: string;
  email: string;
  realName: string; // Private account name (only visible to self in private settings & Admins in dashboard)
  emailVerified: boolean;
  avatarUrl: string;
  credits: number;
  isVip: boolean;
  status: OnlineStatus;
  nickColor: NickColorKey;
  nickGradient: NickGradientId;
  unlockedNickGradients: NickGradientId[];
  unlockedRoomThemes: RoomThemeId[];
  initials: string;
  platformRole: MemberRole;
  isBanned: boolean;
  isLocked: boolean;
  profileLocked: boolean;
  banType: BanType;
  banReason: string;
  banExpiresAt: number;
}

export interface Pal {
  id: string;
  nickname: string;
  initials: string;
  avatarUrl?: string;
  nickColor: NickColorKey;
  nickGradient?: NickGradientId;
  isVip: boolean;
  isOnline: boolean;
  statusText: string;
  platformRole?: MemberRole;
  currentRoomId?: string;
  currentRoomTitle?: string;
  lastSeen?: string;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: string;
}

export interface RoomMember {
  id: string;
  uid: string;
  roomId: string;
  nickname: string;
  initials: string;
  avatarUrl?: string;
  role: MemberRole;
  nickColor: NickColorKey;
  nickGradient?: NickGradientId;
  isVip: boolean;
  hasCamera: boolean;
  isHandRaised: boolean;
  handRaisedAt: number;
  isMuted?: boolean;
  restrictVoice?: boolean;
  restrictVideo?: boolean;
  restrictText?: boolean;
  camImage?: string;
  camLabel?: string;
}

export interface QueueEntry {
  memberId: string;
  nickname: string;
  role: MemberRole;
  nickColor: NickColorKey;
  nickGradient?: NickGradientId;
  isVip: boolean;
  raisedAt: string;
  handRaisedAt: number;
}

export interface ChatMessage {
  id: string;
  type: 'message' | 'system' | 'gift' | 'whisper';
  senderId?: string;
  senderName?: string;
  senderRole?: MemberRole;
  senderColor?: NickColorKey;
  senderGradient?: NickGradientId;
  isVip?: boolean;
  text: string;
  textColor?: string;
  isBold?: boolean;
  isItalic?: boolean;
  whisperToUid?: string;
  whisperToName?: string;
  timestamp: string;
  createdAtMs?: number;
  giftMeta?: {
    giftName: string;
    recipientName: string;
    credits: number;
    icon: string;
  };
}

export interface FloatingStageMessage {
  id: string;
  senderName: string;
  text: string;
  icon?: string;
  accent?: 'gold' | 'sky' | 'rose' | 'emerald';
  createdAt: number;
}

export interface ChatRoom {
  id: string;
  title: string;
  topic: string;
  category: RoomCategoryValue;
  country: RoomCountryValue;
  rating: AgeRating;
  titleGradient?: RoomTitleGradientId;
  roomTheme?: RoomThemeId;
  ownerId: string;
  ownerName: string;
  isFeatured: boolean;
  isPublic: boolean;
  activeUsersCount: number;
  activeCamerasCount: number;
  currentSpeakerId: string;
  currentSpeakerName: string;
  currentSpeakerColor: NickColorKey;
  speakerStartedAt: number;
}

export interface RoomBan {
  uid: string;
  roomId: string;
  roomOwnerId: string;
  nickname: string;
  reason: string;
  bannedBy: string;
  bannedByName: string;
  timestamp: string;
}

export interface PlatformSettings {
  announcementText: string;
  announcementActive: boolean;
  announcementPinnedBy: string;
  allowRoomCreation: boolean;
  maxCamsPerRoom: number;
  maintenanceNotice: string;
  updatedBy: string;
}

export type SystemTagColor = 'gold' | 'crimson' | 'sky' | 'emerald' | 'violet';

export interface SystemBroadcast {
  id: string;
  scope: 'global' | 'room';
  targetRoomId: string;
  tagLabel: string;
  tagColor: SystemTagColor;
  message: string;
  isActive: boolean;
  sentBy: string;
  sentByName: string;
  createdAtMs: number;
  timestamp: string;
}

export interface VirtualGift {
  id: string;
  name: string;
  cost: number;
  icon: string;
  description: string;
}
