import React from 'react';
import { TIER_STYLE, type TierKey } from '../../data/tiers';

interface InitialsAvatarProps {
  initials: string;
  nickname: string;
  avatarUrl?: string | null;
  tier: TierKey;
  /** Pixel size of the circle. */
  size?: number;
}

/** Profile picture, or a colored circle with the first two letters (color = subscription tier). */
export const InitialsAvatar: React.FC<InitialsAvatarProps> = ({
  initials,
  nickname,
  avatarUrl,
  tier,
  size = 28,
}) => (
  <div
    title={`${nickname} (${TIER_STYLE[tier].label})`}
    style={{
      width: size,
      height: size,
      backgroundColor: avatarUrl ? undefined : TIER_STYLE[tier].color,
      fontSize: Math.max(10, Math.round(size * 0.4)),
    }}
    className="relative rounded-full text-white font-display font-bold flex items-center justify-center shrink-0 overflow-hidden select-none"
  >
    {avatarUrl ? (
      <img
        src={avatarUrl}
        alt={nickname}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
    ) : (
      initials.slice(0, 2).toUpperCase()
    )}
  </div>
);
