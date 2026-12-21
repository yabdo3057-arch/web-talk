import React, { useState } from 'react';
import { maskEmail } from '../../lib/privacy';

/** Shows a masked email; the eye button reveals it for this item only (not remembered). */
export const MaskedEmail: React.FC<{ email?: string | null; className?: string }> = ({
  email,
  className = '',
}) => {
  const [shown, setShown] = useState(false);
  if (!email) return <span className={className}>—</span>;
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span>{shown ? email : maskEmail(email)}</span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShown((v) => !v);
        }}
        aria-label={shown ? 'Hide email' : 'Show email'}
        title={shown ? 'Hide email' : 'Show email'}
        className="text-[10px] leading-none opacity-60 hover:opacity-100 transition-opacity"
      >
        {shown ? '🙈' : '👁'}
      </button>
    </span>
  );
};
