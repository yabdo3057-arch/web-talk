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

/**
 * Nickname login support (Paltalk style): a nickname + password is checked here, and only after the
 * password is verified the matching email is handed back so the browser can finish signing in.
 */
export async function resolveEmailForNickname(nickname) {
  const raw = String(nickname || '').trim();
  const key = raw.toLowerCase();
  if (!key || key.length > 64) return null;
  try {
    let uid = null;
    const reg = await db.doc(`nicknames/${key}`).get();
    if (reg.exists) {
      uid = reg.get('uid');
    } else {
      // Older accounts created before the registry existed: accept an unambiguous exact match.
      const q = await db.collection('profiles').where('nickname', '==', raw).limit(2).get();
      if (q.size === 1) uid = q.docs[0].id;
    }
    if (!uid) return null;
    const user = await adminAuth.getUser(uid);
    return user.email || null;
  } catch (e) {
    console.warn('[auth] resolveEmailForNickname failed:', e?.message);
    return null;
  }
}

export async function verifyPassword(email, password) {
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: false }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

// Small in-memory limiter: 10 tries per IP + nickname and 40 per IP in 10 minutes.
const attempts = new Map();
export function allowLoginAttempt(ip, nickname) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const hit = (k, max) => {
    const e = attempts.get(k);
    if (!e || e.reset < now) {
      attempts.set(k, { count: 1, reset: now + windowMs });
      return true;
    }
    e.count += 1;
    return e.count <= max;
  };
  if (attempts.size > 5000) attempts.clear();
  return hit(`ip|${ip}`, 40) && hit(`nick|${ip}|${String(nickname).toLowerCase()}`, 10);
}
