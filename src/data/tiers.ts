/**
 * Subscription tiers and the colored circle that shows them (Paltalk: the avatar placeholder is a
 * colored circle with the first two letters of the nickname, and its color is the subscription
 * level; VIP is purple). Only VIP's color is confirmed from Paltalk, the rest are TalkStage's own.
 */
export type TierKey = 'standard' | 'vip' | 'admin' | 'owner';

export const TIER_STYLE: Record<TierKey, { label: string; color: string }> = {
  standard: { label: 'Standard', color: '#64748B' },
  vip: { label: 'VIP', color: '#7E57C2' },
  admin: { label: 'Admin', color: '#D32F2F' },
  owner: { label: 'Owner', color: '#F5B301' },
};

export function tierOf(user: {
  platformRole?: string;
  isVip?: boolean;
}): TierKey {
  if (user.platformRole === 'owner') return 'owner';
  if (user.platformRole === 'admin') return 'admin';
  if (user.isVip) return 'vip';
  return 'standard';
}
