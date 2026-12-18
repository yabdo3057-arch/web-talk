import type { TagDefinition } from '../types/talkstage';

/**
 * Seed values for `tag_definitions`. Confirmed from Paltalk's help pages: Admin shows an "A",
 * the Room Owner shows a grey star, and subscription tiers are colored letter circles
 * (VIP is purple). Everything else is TalkStage's own and can be edited by the owner.
 */
export const DEFAULT_TAGS: TagDefinition[] = [
  { id: 'platform_owner', kind: 'staff', label: 'Platform Owner', letter: '★', color: '#f5b301', rank: 100 },
  { id: 'platform_admin', kind: 'staff', label: 'TalkStage Admin', letter: 'A', color: '#d32f2f', rank: 90 },
  { id: 'room_owner', kind: 'role', label: 'Room Owner', letter: '★', color: '#9e9e9e', rank: 80 },
  { id: 'room_super_admin', kind: 'role', label: 'Super Admin', letter: 'SA', color: '#c62828', rank: 70 },
  { id: 'room_admin', kind: 'role', label: 'Admin', letter: 'A', color: '#e53935', rank: 60 },
  { id: 'vip', kind: 'subscription', label: 'VIP', letter: 'V', color: '#7e57c2', rank: 50 },
];
