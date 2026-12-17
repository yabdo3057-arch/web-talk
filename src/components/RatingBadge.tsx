import React from 'react';
import { AgeRating } from '../types/talkstage';

interface RatingBadgeProps {
  rating: AgeRating;
}

const RATING_CONFIG: Record<
  AgeRating,
  { label: string; classes: string }
> = {
  G: {
    label: 'G — General Audience',
    classes:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  },
  R: {
    label: 'R — Restricted (18+)',
    classes:
      'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30',
  },
  A: {
    label: 'A — Adult (21+)',
    classes:
      'bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/30',
  },
};

export const RatingBadge: React.FC<RatingBadgeProps> = ({ rating }) => {
  const cfg = RATING_CONFIG[rating];
  return (
    <span
      title={cfg.label}
      className={`inline-flex items-center justify-center w-6 h-5 rounded-[4px] border font-mono text-[11px] font-semibold tracking-tight select-none shrink-0 ${cfg.classes}`}
    >
      {rating}
    </span>
  );
};
