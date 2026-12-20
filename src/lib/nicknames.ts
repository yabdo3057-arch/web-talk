import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

/** Members need 4+ characters. 1-3 character names are for the owner and TalkStage staff only. */
export const MIN_NICKNAME_LENGTH = 4;
export const MAX_NICKNAME_LENGTH = 32;

/** Registry key: nicknames are unique case-insensitively ("Geo" and "geo" are the same name). */
export function nicknameKey(nickname: string): string {
  return nickname.trim().toLowerCase();
}

/**
 * Client-side check (the Firestore rules enforce the same limits).
 * Returns an error message, or null when the nickname is acceptable.
 */
export function validateNickname(
  nickname: string,
  canUseShortNames: boolean
): string | null {
  const clean = nickname.trim();
  if (!clean) return 'Choose a nickname.';
  if (clean.length > MAX_NICKNAME_LENGTH) {
    return `Nickname can be at most ${MAX_NICKNAME_LENGTH} characters.`;
  }
  if (/[\s@]/.test(clean)) {
    return 'Nickname cannot contain spaces or "@".';
  }
  if (!canUseShortNames && clean.length < MIN_NICKNAME_LENGTH) {
    return `Nickname must be at least ${MIN_NICKNAME_LENGTH} characters. Shorter names are reserved for TalkStage staff.`;
  }
  if (!canUseShortNames && nicknameKey(clean).startsWith('stage_')) {
    return 'Nicknames starting with "Stage_" are reserved.';
  }
  return null;
}

/** True when nobody holds this nickname yet (the registry is readable without signing in). */
export async function isNicknameAvailable(nickname: string): Promise<boolean> {
  const key = nicknameKey(nickname);
  if (!key) return false;
  const snap = await getDoc(doc(db, 'nicknames', key));
  return !snap.exists();
}
