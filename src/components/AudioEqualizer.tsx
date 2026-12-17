import React from 'react';

interface AudioEqualizerProps {
  active: boolean;
  size?: 'sm' | 'md';
  tone?: 'emerald' | 'blue' | 'amber';
}

export const AudioEqualizer: React.FC<AudioEqualizerProps> = ({
  active,
  size = 'sm',
  tone = 'emerald',
}) => {
  const heightClass = size === 'md' ? 'h-4' : 'h-3';
  const widthClass = size === 'md' ? 'w-[3px]' : 'w-[2.5px]';

  const activeColor =
    tone === 'blue'
      ? 'bg-blue-400'
      : tone === 'amber'
        ? 'bg-amber-400'
        : 'bg-emerald-400';

  const idleColor = 'bg-slate-400/50 dark:bg-slate-500/60';

  return (
    <span
      className={`inline-flex items-end gap-[2px] ${heightClass} shrink-0`}
      aria-label={active ? 'Speaking' : 'Audio idle'}
      role="img"
    >
      <span
        className={`${widthClass} h-full rounded-[1px] ${
          active ? `${activeColor} animate-eq-1` : `${idleColor} scale-y-[0.25] origin-bottom`
        }`}
      />
      <span
        className={`${widthClass} h-full rounded-[1px] ${
          active ? `${activeColor} animate-eq-2` : `${idleColor} scale-y-[0.4] origin-bottom`
        }`}
      />
      <span
        className={`${widthClass} h-full rounded-[1px] ${
          active ? `${activeColor} animate-eq-3` : `${idleColor} scale-y-[0.25] origin-bottom`
        }`}
      />
      <span
        className={`${widthClass} h-full rounded-[1px] ${
          active ? `${activeColor} animate-eq-4` : `${idleColor} scale-y-[0.3] origin-bottom`
        }`}
      />
    </span>
  );
};
