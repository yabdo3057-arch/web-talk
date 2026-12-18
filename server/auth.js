/**
 * Server-side identity for the TalkStage WebSocket + REST APIs.
 * Nothing the browser says about who it is (uid / role) is trusted: the Firebase ID token
 * is verified and the role is read from Firestore (or derived from the verified owner email).
 */
import { readFileSync } from 'fs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const cfg = JSON.parse(
  readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')
);

if (!getApps().length) initializeApp({ projectId: cfg.projectId });
const adminAuth = getAuth();
const db = getFirestore(cfg.firestoreDatabaseId);

export const ROLE_RANK = { member: 1, admin: 2, superAdmin: 3, owner: 4 };
export const rankOf = (role) => ROLE_RANK[role] || 1;

export async function verifyToken(idToken) {
  if (typeof idToken !== 'string' || idToken.length < 20) return null;
  try {
    return await adminAuth.verifyIdToken(idToken);
  } catch {
    return null;
  }
}

/** The platform owner is whoever carries the server-issued `owner` custom claim. */
export function isOwnerToken(decoded) {
  return decoded?.email_verified === true && decoded?.owner === true;
}

/**
 * Resolve the trusted identity of a verified token holder.
 * Safe default on any Firestore failure: 'member' (the verified owner email still wins).
 */
export async function resolveIdentity(decoded, roomId = '') {
  const uid = decoded.uid;
  const owner = isOwnerToken(decoded);
  const identity = {
    uid,
    nickname: 'Member',
    platformRole: owner ? 'owner' : 'member',
    roomRole: 'member',
    role: owner ? 'owner' : 'member',
    isPlatformOwner: owner,
    isBanned: false,
  };
  try {
    const reads = [
      db.doc(`profiles/${uid}`).get(),
      db.doc(`admins/${uid}`).get(),
      db.doc(`server_bans/${uid}`).get(),
      roomId ? db.doc(`rooms/${roomId}/members/${uid}`).get() : null,
      roomId ? db.doc(`rooms/${roomId}`).get() : null,
    ];
    const [profile, admin, ban, member, room] = await Promise.all(reads);
    if (profile?.exists) {
      identity.nickname = String(profile.get('nickname') || 'Member').slice(0, 32);
      identity.isBanned = profile.get('isBanned') === true;
    }
    if (ban?.exists) identity.isBanned = true;
    if (!owner && admin?.exists) identity.platformRole = 'admin';
    if (member?.exists) {
      const r = member.get('role');
      if (r === 'owner' || r === 'superAdmin' || r === 'admin') identity.roomRole = r;
    }
    if (room?.exists && room.get('ownerId') === uid) identity.roomRole = 'owner';
    identity.role = [identity.platformRole, identity.roomRole].sort(
      (a, b) => rankOf(b) - rankOf(a)
    )[0];
  } catch (e) {
    console.warn('[auth] Firestore lookup failed, defaulting to member:', e?.message);
  }
  return identity;
}

/** Platform-level role of any uid (used to protect the owner from being targeted). */
export async function platformRoleOf(uid) {
  try {
    const profile = await db.doc(`profiles/${uid}`).get();
    if (profile.exists && profile.get('platformRole') === 'owner') return 'owner';
    const admin = await db.doc(`admins/${uid}`).get();
    if (admin.exists) return 'admin';
  } catch (e) {
    console.warn('[auth] platformRoleOf failed:', e?.message);
  }
  return 'member';
}

/** Immutable audit trail of every moderation / administration action. */
export async function audit(entry) {
  const record = { ...entry, createdAt: FieldValue.serverTimestamp() };
  console.log('[audit]', JSON.stringify({ ...entry }));
  try {
    await db.collection('platform_audit').add(record);
    // Admin Monitor: the Room Owner can read what admins did in their own room.
    if (typeof entry.roomId === 'string' && entry.roomId) {
      await db.collection(`rooms/${entry.roomId}/admin_log`).add(record);
    }
  } catch (e) {
    console.warn('[audit] could not persist:', e?.message);
  }
}

/** Express middleware: requires a verified platform owner / admin. */
export function requirePlatformStaff(minRole = 'admin') {
  return async (req, res, next) => {
    const header = String(req.headers.authorization || '');
    const decoded = await verifyToken(header.startsWith('Bearer ') ? header.slice(7) : '');
    if (!decoded) {
      res.status(401).json({ ok: false, error: 'Sign in required' });
      return;
    }
    const identity = await resolveIdentity(decoded);
    if (rankOf(identity.platformRole) < rankOf(minRole)) {
      res.status(403).json({ ok: false, error: 'Not allowed' });
      return;
    }
    req.actor = identity;
    next();
  };
}
