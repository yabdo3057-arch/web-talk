/**
 * "Geo" is reserved for the platform owner: the Firestore rules only let the owner register or use
 * this nickname, so the name itself is a reliable owner marker for display purposes.
 */
export function isOwnerNickname(nickname?: string | null): boolean {
  return (nickname ?? '').trim().toLowerCase() === 'geo';
}
