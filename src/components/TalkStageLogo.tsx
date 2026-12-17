import React from 'react';

interface TalkStageLogoProps {
  onClick?: () => void;
}

export const TalkStageLogo: React.FC<TalkStageLogoProps> = ({ onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg py-1 pr-1 shrink-0 whitespace-nowrap"
      aria-label="TalkStage Home"
    >
      <span className="relative flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white shadow-xs group-hover:bg-blue-500 transition-colors">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Broadcast Microphone Capsule */}
          <rect x="9.25" y="3" width="5.5" height="9.5" rx="2.75" fill="currentColor" />
          {/* Acoustic Grille Lines */}
          <path d="M10.75 6H13.25M10.75 8.25H13.25" stroke="#2563EB" strokeWidth="1.2" strokeLinecap="round" />
          {/* Stage Cradle Arc */}
          <path
            d="M6.25 10.5C6.25 13.6756 8.82436 16.25 12 16.25C15.1756 16.25 17.75 13.6756 17.75 10.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Mic Stand */}
          <path d="M12 16.25V19.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          {/* Stage Platform Arc */}
          <path
            d="M4.5 20.5C7 19.2 17 19.2 19.5 20.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="font-display text-[18px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
        Talk<span className="text-blue-600 dark:text-blue-400">Stage</span>
      </span>
    </button>
  );
};
