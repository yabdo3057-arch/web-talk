import React from 'react';
import { DEFAULT_TAGS } from '../../data/tagDefaults';
import type { TagDefinition } from '../../types/talkstage';

const TAGS_BY_ID: Record<string, TagDefinition> = Object.fromEntries(
  DEFAULT_TAGS.map((t) => [t.id, t])
);

/** Which tag (if any) a room member shows next to their name. Highest rank wins. */
export function tagIdForMember(member: {
  role?: string;
  isVip?: boolean;
}): string | null {
  if (member.role === 'owner') return 'room_owner';
  if (member.role === 'superAdmin') return 'room_super_admin';
  if (member.role === 'admin') return 'room_admin';
  if (member.isVip) return 'vip';
  return null;
}

interface TagBadgeProps {
  tagId: string | null;
  size?: 'xs' | 'sm';
  /** Override the registry (e.g. definitions loaded from Firestore). */
  registry?: Record<string, TagDefinition>;
}

/** Paltalk-style tag: a colored circle with a letter / star, shown next to a name. */
export const TagBadge: React.FC<TagBadgeProps> = ({
  tagId,
  size = 'xs',
  registry = TAGS_BY_ID,
}) => {
  if (!tagId) return null;
  const tag = registry[tagId];
  if (!tag) return null;
  const dim = size === 'sm' ? 'w-5 h-5 text-[10px]' : 'w-4 h-4 text-[9px]';
  return (
    <span
      title={tag.label}
      aria-label={tag.label}
      style={{ backgroundColor: tag.color }}
      className={`${dim} shrink-0 inline-flex items-center justify-center rounded-full font-bold leading-none text-white select-none`}
    >
      {tag.letter}
    </span>
  );
};

/** Red dot shown when an admin restricted the member (voice / video / text). */
export const RedDot: React.FC<{ voice?: boolean; video?: boolean; text?: boolean }> = ({
  voice,
  video,
  text,
}) => {
  if (!voice && !video && !text) return null;
  const parts = [voice && 'voice', video && 'video', text && 'text'].filter(Boolean);
  return (
    <span
      title={`Restricted: ${parts.join(', ')}`}
      aria-label={`Restricted: ${parts.join(', ')}`}
      className="w-2.5 h-2.5 shrink-0 rounded-full bg-red-600 ring-2 ring-red-600/30"
    />
  );
};
