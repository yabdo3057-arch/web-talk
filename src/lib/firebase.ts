import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFunctions } from 'firebase/functions';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const OWNER_NICKNAME = 'Geo';

/** Names only the platform owner may use. The Firestore rules enforce the same list. */
const RESERVED_NICKNAMES = ['geo', 'g e o', 'g_e_o', 'geo.', 'g-e-o'];
export function isReservedNickname(value: string | undefined | null): boolean {
  return RESERVED_NICKNAMES.includes((value || '').trim().toLowerCase());
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const functions = getFunctions(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

// Blueprint-synchronized payload guards
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function computeInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'TS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function buildDmThreadId(uidA: string, uidB: string): string {
  const sorted = [sanitizeId(uidA), sanitizeId(uidB)].sort();
  return `${sorted[0]}_${sorted[1]}`.slice(0, 128);
}

export function getMaskedStageHandle(uid: string, isOwner = false): string {
  return clampString(
    isOwner ? OWNER_NICKNAME : `Stage_${sanitizeId(uid, 'u').slice(0, 6)}`,
    32
  );
}

/**
 * Returns true if a candidate nickname leaks a real account name, full email, or email handle.
 * Used to enforce Paltalk-style Nickname-First privacy across public UI and legacy profile migrations.
 */
export function isExposedRealIdentity(
  candidate: string | undefined | null,
  realName?: string | null,
  email?: string | null
): boolean {
  const clean = (candidate || '').trim();
  if (clean.length < 2) return true;
  if (clean.includes('@')) return true;

  const lower = clean.toLowerCase();
  const cleanReal = (realName || '').trim().toLowerCase();
  if (cleanReal && lower === cleanReal) return true;

  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail) {
    if (lower === cleanEmail) return true;
    const prefix = cleanEmail.split('@')[0]?.trim();
    if (prefix && lower === prefix) return true;
  }

  return false;
}

/**
 * Guarantees any public-facing nickname is non-empty and never exposes an email address.
 */
export function sanitizePublicNickname(
  candidate: string | undefined | null,
  uid = '',
  isOwner = false
): string {
  const clean = (candidate || '').trim();
  if (!isOwner && isReservedNickname(clean)) {
    return getMaskedStageHandle(uid || 'member', false);
  }
  if (clean.length >= 2 && !clean.includes('@')) {
    return clampString(clean, 32);
  }
  return getMaskedStageHandle(uid || 'member', isOwner);
}