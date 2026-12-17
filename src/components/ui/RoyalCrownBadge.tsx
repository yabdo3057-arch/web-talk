import React, { useId } from 'react';

interface RoyalCrownBadgeProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  label?: string;
  className?: string;
}

const CROWN_SIZES: Record<'xs' | 'sm' | 'md' | 'lg', { svg: string; text: string; pad: string }> = {
  xs: { svg: 'w-3.5 h-3.5', text: 'text-[10px]', pad: 'px-1.5 py-0.5 gap-1' },
  sm: { svg: 'w-4 h-4', text: 'text-[10px]', pad: 'px-1.5 py-0.5 gap-1' },
  md: { svg: 'w-5 h-5', text: 'text-[11px]', pad: 'px-2 py-0.5 gap-1.5' },
  lg: { svg: 'w-6 h-6', text: 'text-xs', pad: 'px-2.5 py-1 gap-1.5' },
};

/**
 * 3D-styled pure gold royal crown badge for the TalkStage Platform Owner & Room Owners.
 */
export const RoyalCrownBadge: React.FC<RoyalCrownBadgeProps> = ({
  size = 'sm',
  showLabel = false,
  label = 'OWNER',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const dims = CROWN_SIZES[size];

  const crownSvg = (
    <svg
      viewBox="0 0 32 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${dims.svg} shrink-0 drop-shadow-[0_1px_2px_rgba(217,119,6,0.55)]`}
      aria-hidden={showLabel ? 'true' : undefined}
      aria-label={showLabel ? undefined : label}
    >
      <defs>
        <linearGradient id={`goldBody-${uid}`} x1="3" y1="3" x2="29" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF6B7" />
          <stop offset="28%" stopColor="#FDE047" />
          <stop offset="62%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={`goldHighlight-${uid}`} x1="16" y1="2" x2="16" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
          <stop offset="45%" stopColor="#FEF08A" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#D97706" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id={`goldBand-${uid}`} x1="4" y1="20" x2="28" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B45309" />
          <stop offset="35%" stopColor="#FBBF24" />
          <stop offset="65%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
      </defs>

      {/* Back crown shadow depth */}
      <path
        d="M4.5 20.5L2.5 9.5L10.5 14L16 5.5L21.5 14L29.5 9.5L27.5 20.5H4.5Z"
        fill="#78350F"
        transform="translate(0, 1.1)"
        opacity="0.45"
      />

      {/* Primary sculpted gold crown body */}
      <path
        d="M4.5 20L2.5 9L10.5 13.8L16 5L21.5 13.8L29.5 9L27.5 20H4.5Z"
        fill={`url(#goldBody-${uid})`}
        stroke="#92400E"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />

      {/* 3D center facet bevel highlight */}
      <path
        d="M16 5.6L11.2 14.2L16 19.3L20.8 14.2L16 5.6Z"
        fill={`url(#goldHighlight-${uid})`}
      />

      {/* Sculpted gold base band */}
      <rect
        x="4.5"
        y="19.6"
        width="23"
        height="4.4"
        rx="1.6"
        fill={`url(#goldBand-${uid})`}
        stroke="#92400E"
        strokeWidth="1.1"
      />

      {/* Tip pearls */}
      <circle cx="2.6" cy="8.2" r="2" fill="#FEF08A" stroke="#B45309" strokeWidth="0.9" />
      <circle cx="16" cy="4.2" r="2.35" fill="#FFFBEB" stroke="#B45309" strokeWidth="0.95" />
      <circle cx="29.4" cy="8.2" r="2" fill="#FEF08A" stroke="#B45309" strokeWidth="0.9" />

      {/* Center ruby & flanking sapphires on band */}
      <circle cx="16" cy="21.8" r="1.25" fill="#DC2626" stroke="#FEF08A" strokeWidth="0.5" />
      <circle cx="10.2" cy="21.8" r="0.95" fill="#FEF08A" />
      <circle cx="21.8" cy="21.8" r="0.95" fill="#FEF08A" />
    </svg>
  );

  if (!showLabel) {
    return (
      <span
        title={label}
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
      >
        {crownSvg}
      </span>
    );
  }

  return (
    <span
      title={label}
      className={`inline-flex items-center ${dims.pad} rounded-md border border-amber-400/50 bg-gradient-to-b from-amber-300/25 via-amber-500/20 to-amber-700/25 text-amber-800 dark:text-amber-300 font-display font-bold tracking-wide leading-none shadow-xs shrink-0 ${className}`}
    >
      {crownSvg}
      <span className={dims.text}>{label}</span>
    </span>
  );
};

interface AdminRedBadgeProps {
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  label?: string;
  className?: string;
}

/**
 * Distinct crimson/red Admin badge for TalkStage Room & Platform Administrators.
 */
export const AdminRedBadge: React.FC<AdminRedBadgeProps> = ({
  size = 'sm',
  showLabel = false,
  label = 'ADMIN',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const svgSize =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-4.5 h-4.5' : 'w-4 h-4';

  const shieldSvg = (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${svgSize} shrink-0 drop-shadow-[0_1px_2px_rgba(220,38,38,0.45)]`}
      aria-hidden={showLabel ? 'true' : undefined}
      aria-label={showLabel ? undefined : label}
    >
      <defs>
        <linearGradient id={`redShield-${uid}`} x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCA5A5" />
          <stop offset="30%" stopColor="#EF4444" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2L4.2 5.4V11.6C4.2 16.5 7.5 20.5 12 22C16.5 20.5 19.8 16.5 19.8 11.6V5.4L12 2.2Z"
        fill={`url(#redShield-${uid})`}
        stroke="#7F1D1D"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M9.5 12.2L11.3 14L14.8 9.8"
        stroke="#FFF1F2"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (!showLabel) {
    return (
      <span
        title={label}
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
      >
        {shieldSvg}
      </span>
    );
  }

  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-red-500/45 bg-gradient-to-b from-red-500/20 to-red-700/25 text-red-700 dark:text-red-300 font-display text-[10px] font-bold tracking-wide leading-none shrink-0 ${className}`}
    >
      {shieldSvg}
      <span>{label}</span>
    </span>
  );
};
