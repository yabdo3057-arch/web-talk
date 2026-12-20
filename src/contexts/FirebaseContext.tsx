import {
  nicknameKey,
  validateNickname,
} from '../lib/nicknames';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  OWNER_NICKNAME,
  isReservedNickname,
  OperationType,
  auth,
  clampString,
  computeInitials,
  db,
  getMaskedStageHandle,
  googleProvider,
  handleFirestoreError,
  isExposedRealIdentity,
  sanitizePublicNickname,
} from '../lib/firebase';
import {
  BanType,
  CurrentUser,
  NickColorKey,
  NickGradientId,
  OnlineStatus,
  PlatformSettings,
  RoomThemeId,
  ServerBanRecord,
  UserProfile,
} from '../types/talkstage';
import { NICK_COLOR_OPTIONS } from '../data/mockData';

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  announcementText: '',
  announcementActive: false,
  announcementPinnedBy: '',
  allowRoomCreation: true,
  maxCamsPerRoom: 8,
  maintenanceNotice: '',
  updatedBy: '',
};

interface FirebaseContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  currentUser: CurrentUser | null;
  activeServerBan: ServerBanRecord | null;
  isAccountRestricted: boolean;
  isPlatformOwner: boolean;
  isAdmin: boolean;
  platformSettings: PlatformSettings;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  /** Paltalk-style: nickname + password (the server resolves the email after checking the password). */
  signInWithNickname: (nickname: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    nickname: string,
    realName?: string
  ) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  updatePresenceStatus: (status: OnlineStatus) => Promise<void>;
  updateCurrentRoomPresence: (
    roomId: string,
    roomTitle: string
  ) => Promise<void>;
  spendCredits: (amount: number) => Promise<boolean>;
  updateSelfProfile: (opts: {
    nickname: string;
    avatarUrl?: string;
  }) => Promise<{ ok: boolean; reason?: string }>;
  updateSelfNickColor: (
    nickColor: NickColorKey
  ) => Promise<{ ok: boolean; reason?: string }>;
  purchaseOrEquipNickGradient: (
    gradientId: NickGradientId,
    cost: number
  ) => Promise<{ ok: boolean; reason?: string }>;
  unlockRoomThemeForSelf: (
    themeId: RoomThemeId,
    cost: number
  ) => Promise<{ ok: boolean; reason?: string }>;
  savePlatformSettings: (next: Partial<PlatformSettings>) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function pickNickColor(uid: string): NickColorKey {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) % NICK_COLOR_OPTIONS.length;
  }
  return NICK_COLOR_OPTIONS[Math.abs(hash) % NICK_COLOR_OPTIONS.length];
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeServerBan, setActiveServerBan] =
    useState<ServerBanRecord | null>(null);
  const [isDbAdmin, setIsDbAdmin] = useState(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [nowTick, setNowTick] = useState(() => Date.now());

  // The platform owner is whoever carries the server-issued `owner` custom claim
  // (scripts/set-owner-claim.mjs). No email address is compared in the browser any more.
  const [ownerClaim, setOwnerClaim] = useState<{
    uid: string;
    isOwner: boolean;
  } | null>(null);

  const claimsReady = !firebaseUser || ownerClaim?.uid === firebaseUser.uid;

  const isPlatformOwner = useMemo(() => {
    if (!firebaseUser || !ownerClaim) return false;
    return (
      ownerClaim.uid === firebaseUser.uid &&
      ownerClaim.isOwner &&
      firebaseUser.emailVerified === true
    );
  }, [firebaseUser, ownerClaim]);

  // Force-refresh the ID token once per sign-in so a freshly granted claim is picked up immediately.
  useEffect(() => {
    if (!firebaseUser) {
      setOwnerClaim(null);
      return;
    }
    let cancelled = false;
    firebaseUser
      .getIdTokenResult(true)
      .then((result) => {
        if (!cancelled) {
          setOwnerClaim({
            uid: firebaseUser.uid,
            isOwner: result.claims.owner === true,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOwnerClaim({ uid: firebaseUser.uid, isOwner: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  const isAdmin = isPlatformOwner || isDbAdmin;

  // 1. Track Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setActiveServerBan(null);
        setIsDbAdmin(false);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // 2. Ensure Firestore profile + private PII doc exist and subscribe in real time
  useEffect(() => {
    if (!authReady || !firebaseUser || !claimsReady) {
      return;
    }

    const uid = firebaseUser.uid;
    const profileRef = doc(db, 'profiles', uid);
    const privateRef = doc(db, 'users_private', uid);
    const adminRef = doc(db, 'admins', uid);
    const serverBanRef = doc(db, 'server_bans', uid);

    let cancelled = false;

    const bootstrapUserDocs = async () => {
      // Paltalk-Style Nickname-First Privacy:
      // Never expose the user's Google real name or email handle in public /profiles.
      // Store realName + email strictly inside isolated /users_private/{uid} (Admins/Owner only).
      const maskedStageHandle = getMaskedStageHandle(uid, isPlatformOwner);
      const initials = computeInitials(maskedStageHandle);
      const avatarUrl = clampString(firebaseUser.photoURL || '', 500);
      const email = clampString((firebaseUser.email || '').toLowerCase(), 254);
      const privateRealName = clampString(
        (firebaseUser.displayName || '').trim(),
        80
      );

      if (isPlatformOwner) {
        // Reserve the owner's name in the unique-nickname registry (best effort).
        try {
          const regRef = doc(db, 'nicknames', nicknameKey(OWNER_NICKNAME));
          const regSnap = await getDoc(regRef);
          if (!regSnap.exists()) {
            await setDoc(regRef, {
              uid,
              nickname: OWNER_NICKNAME,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // non-fatal
        }
      }

      try {
        const snap = await getDoc(profileRef);
        if (!snap.exists() && !cancelled) {
          await setDoc(profileRef, {
            uid,
            nickname: maskedStageHandle,
            initials,
            avatarUrl,
            nickColor: isPlatformOwner ? 'gold' : pickNickColor(uid),
            nickGradient: isPlatformOwner ? 'royal-gold' : 'none',
            unlockedNickGradients: isPlatformOwner ? ['royal-gold'] : [],
            unlockedRoomThemes: isPlatformOwner ? ['obsidian', 'royal-amber'] : [],
            isVip: isPlatformOwner,
            credits: 2450,
            status: 'Online',
            platformRole: isPlatformOwner ? 'owner' : 'member',
            isBanned: false,
            isLocked: false,
            profileLocked: false,
            banType: 'none',
            banReason: '',
            banExpiresAt: 0,
            currentRoomId: '',
            currentRoomTitle: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (snap.exists() && !cancelled) {
          const existingData = snap.data();
          const isRestricted =
            Boolean(existingData.isBanned) || Boolean(existingData.isLocked);
          const isProfileLocked = Boolean(existingData.profileLocked);
          const existingNick =
            typeof existingData.nickname === 'string'
              ? existingData.nickname
              : '';
          const needsNicknameMask =
            (!isProfileLocked || isPlatformOwner) &&
            isExposedRealIdentity(existingNick, privateRealName, email);

          const updates: Record<string, unknown> = {};
          if (needsNicknameMask) {
            updates.nickname = maskedStageHandle;
            updates.initials = computeInitials(maskedStageHandle);
          }
          if (isPlatformOwner && existingData.platformRole !== 'owner') {
            updates.platformRole = 'owner';
            updates.isVip = true;
            updates.status = 'Online';
          } else if (!isRestricted && existingData.status === 'Invisible') {
            updates.status = 'Online';
          }

          if (isPlatformOwner && existingNick === 'StageOwner') {
            // Legacy default handle -> the owner's public name
            updates.nickname = OWNER_NICKNAME;
            updates.initials = computeInitials(OWNER_NICKNAME);
          }

          if (Object.keys(updates).length > 0) {
            updates.updatedAt = serverTimestamp();
            await updateDoc(profileRef, updates);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
      }

      if (email) {
        try {
          const privSnap = await getDoc(privateRef);
          if (!privSnap.exists() && !cancelled) {
            await setDoc(privateRef, {
              uid,
              email,
              realName: privateRealName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (privSnap.exists() && !cancelled) {
            const privData = privSnap.data();
            const needsEmailSync = privData.email !== email;
            const needsRealNameSync =
              privateRealName &&
              (!privData.realName || privData.realName !== privateRealName);
            if (needsEmailSync || needsRealNameSync) {
              await updateDoc(privateRef, {
                email,
                realName: privateRealName || privData.realName || '',
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users_private/${uid}`);
        }
      }
    };

    void bootstrapUserDocs();

    // Real-time listener on own profile
    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setProfile({
            uid: data.uid,
            nickname: data.nickname,
            initials: data.initials,
            avatarUrl: data.avatarUrl || '',
            nickColor: data.nickColor || 'sky',
            nickGradient: (data.nickGradient as NickGradientId) || 'none',
            unlockedNickGradients: Array.isArray(data.unlockedNickGradients)
              ? (data.unlockedNickGradients as NickGradientId[])
              : [],
            unlockedRoomThemes: Array.isArray(data.unlockedRoomThemes)
              ? (data.unlockedRoomThemes as RoomThemeId[])
              : [],
            isVip: Boolean(data.isVip),
            credits: typeof data.credits === 'number' ? data.credits : 2450,
            status: data.status || 'Online',
            platformRole: data.platformRole || 'member',
            isBanned: Boolean(data.isBanned),
            isLocked: Boolean(data.isLocked),
            profileLocked: Boolean(data.profileLocked),
            banType: (data.banType as BanType) || 'none',
            banReason: typeof data.banReason === 'string' ? data.banReason : '',
            banExpiresAt:
              typeof data.banExpiresAt === 'number' ? data.banExpiresAt : 0,
            currentRoomId: data.currentRoomId || '',
            currentRoomTitle: data.currentRoomTitle || '',
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `profiles/${uid}`);
      }
    );

    // Real-time listener on server-side ban record for instant enforcement
    const unsubServerBan = onSnapshot(
      serverBanRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const expiresAt =
            typeof data.expiresAt === 'number' ? data.expiresAt : 0;
          if (expiresAt === 0 || expiresAt > Date.now()) {
            setActiveServerBan({
              uid: data.uid || uid,
              nickname: data.nickname || '',
              banType: data.banType || 'server',
              reason: data.reason || 'Account suspended by server moderation',
              expiresAt,
              bannedBy: data.bannedBy || '',
              bannedByName: data.bannedByName || 'Administrator',
            });
          } else {
            setActiveServerBan(null);
          }
        } else {
          setActiveServerBan(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `server_bans/${uid}`);
      }
    );

    // Real-time listener on admin registry doc
    const unsubAdmin = onSnapshot(
      adminRef,
      (snap) => {
        setIsDbAdmin(snap.exists());
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `admins/${uid}`);
      }
    );

    // Real-time listener on global platform settings & pinned announcement
    const settingsRef = doc(db, 'platform_config', 'settings');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPlatformSettings({
            announcementText: d.announcementText || '',
            announcementActive: Boolean(d.announcementActive),
            announcementPinnedBy: d.announcementPinnedBy || '',
            allowRoomCreation:
              typeof d.allowRoomCreation === 'boolean'
                ? d.allowRoomCreation
                : true,
            maxCamsPerRoom:
              typeof d.maxCamsPerRoom === 'number' ? d.maxCamsPerRoom : 8,
            maintenanceNotice: d.maintenanceNotice || '',
            updatedBy: d.updatedBy || '',
          });
        } else {
          setPlatformSettings(DEFAULT_PLATFORM_SETTINGS);
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          'platform_config/settings'
        );
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubServerBan();
      unsubAdmin();
      unsubSettings();
    };
  }, [authReady, firebaseUser, isPlatformOwner, claimsReady]);

  // Automatically re-evaluate temporary ban expiration in real time without manual refresh
  useEffect(() => {
    const expiry = activeServerBan?.expiresAt || profile?.banExpiresAt || 0;
    if (!expiry || expiry <= Date.now()) return;
    const delayMs = Math.min(expiry - Date.now() + 250, 2147483647);
    const timer = window.setTimeout(() => setNowTick(Date.now()), delayMs);
    return () => window.clearTimeout(timer);
  }, [activeServerBan?.expiresAt, profile?.banExpiresAt]);

  const currentUser: CurrentUser | null = useMemo(() => {
    if (!firebaseUser) return null;
    // Strict Nickname-First Privacy: never fall back to Firebase Auth displayName or email.
    // Even if a legacy Firestore profile doc still holds the user's real name before migration completes,
    // mask it immediately so real names never leak into TopNavigation, StageCameras, RoomChat, or MembersList.
    const fallbackMaskedHandle = getMaskedStageHandle(
      firebaseUser.uid,
      isPlatformOwner
    );
    const rawProfileNick = profile?.nickname || '';
    const shouldMaskLegacy =
      !rawProfileNick ||
      ((!profile?.profileLocked || isPlatformOwner) &&
        isExposedRealIdentity(
          rawProfileNick,
          firebaseUser.displayName,
          firebaseUser.email
        ));
    const safeNick = shouldMaskLegacy
      ? fallbackMaskedHandle
      : sanitizePublicNickname(
          rawProfileNick,
          firebaseUser.uid,
          isPlatformOwner
        );
    const safeInitials = shouldMaskLegacy
      ? computeInitials(safeNick)
      : profile?.initials || computeInitials(safeNick);
    const serverBanStillActive = Boolean(
      activeServerBan &&
        (activeServerBan.expiresAt === 0 || activeServerBan.expiresAt > nowTick)
    );
    const profileBanStillActive = Boolean(
      profile?.isBanned &&
        (!profile.banExpiresAt || profile.banExpiresAt > nowTick)
    );
    const effectiveBanActive = serverBanStillActive || profileBanStillActive;
    return {
      id: firebaseUser.uid,
      nickname: safeNick,
      email: firebaseUser.email || '',
      realName: firebaseUser.displayName || '',
      emailVerified: firebaseUser.emailVerified,
      avatarUrl: profile?.avatarUrl || firebaseUser.photoURL || '',
      credits: profile?.credits ?? 2450,
      isVip: profile?.isVip ?? isPlatformOwner,
      status: profile?.status ?? 'Online',
      nickColor: profile?.nickColor ?? (isPlatformOwner ? 'gold' : 'sky'),
      nickGradient: profile?.nickGradient ?? 'none',
      unlockedNickGradients: profile?.unlockedNickGradients ?? [],
      unlockedRoomThemes: profile?.unlockedRoomThemes ?? [],
      initials: safeInitials,
      platformRole: isPlatformOwner
        ? 'owner'
        : isDbAdmin
          ? 'admin'
          : profile?.platformRole ?? 'member',
      isBanned: effectiveBanActive,
      isLocked: profile?.isLocked ?? false,
      profileLocked: profile?.profileLocked ?? false,
      banType:
        (serverBanStillActive ? activeServerBan?.banType : undefined) ??
        profile?.banType ??
        'none',
      banReason:
        (serverBanStillActive ? activeServerBan?.reason : '') ||
        profile?.banReason ||
        '',
      banExpiresAt:
        (serverBanStillActive ? activeServerBan?.expiresAt : undefined) ??
        profile?.banExpiresAt ??
        0,
    };
  }, [firebaseUser, profile, activeServerBan, isPlatformOwner, isDbAdmin, nowTick]);

  // Only the Platform Owner is exempt; any other user (including subordinate Admins)
  // immediately reflects Lock/Ban changes live without a manual refresh.
  const isAccountRestricted = useMemo(() => {
    if (!currentUser || isPlatformOwner) return false;
    return currentUser.isBanned || currentUser.isLocked;
  }, [currentUser, isPlatformOwner]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signInWithNickname = useCallback(
    async (nickname: string, password: string) => {
      const res = await fetch('/api/auth/resolve-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nickname.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.email) {
        throw new Error(data.error || 'Invalid nickname or password');
      }
      await signInWithEmailAndPassword(auth, data.email, password);
    },
    []
  );

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      nickname: string,
      realName?: string
    ) => {
      const normalizedEmail = email.trim().toLowerCase();
      const nickError = validateNickname(nickname, false);
      if (nickError) throw new Error(nickError);
      const cred = await createUserWithEmailAndPassword(
        auth,
        normalizedEmail,
        password
      );
      const uid = cred.user.uid;
      if (isReservedNickname(nickname)) {
        throw new Error('This nickname is reserved.');
      }
      const rawNick = nickname.trim() || `Stage_${uid.slice(0, 6)}`;
      const cleanNick = clampString(
        rawNick.length >= 2 ? rawNick : `${rawNick}_ts`,
        32
      );
      const cleanRealName = clampString((realName || '').trim(), 80);

      // Keep Auth displayName storing private real name if provided, or clean stage nickname
      await updateProfile(cred.user, {
        displayName: cleanRealName || cleanNick,
      });

      // Immediately write /profiles/{uid} (public nickname only, zero PII) &
      // /users_private/{uid} (private email + realName, Admins/Owner only).
      try {
        const profileRef = doc(db, 'profiles', uid);
        const existingSnap = await getDoc(profileRef);
        if (!existingSnap.exists()) {
          // Profile + unique nickname in ONE atomic batch: if the name is taken, nothing is written.
          const claimBatch = writeBatch(db);
          claimBatch.set(doc(db, 'nicknames', nicknameKey(cleanNick)), {
            uid,
            nickname: cleanNick,
            createdAt: serverTimestamp(),
          });
          claimBatch.set(profileRef, {
            uid,
            nickname: cleanNick,
            initials: computeInitials(cleanNick),
            avatarUrl: '',
            nickColor: pickNickColor(uid),
            nickGradient: 'none',
            unlockedNickGradients: [],
            unlockedRoomThemes: [],
            isVip: false,
            credits: 2450,
            status: 'Online',
            platformRole: 'member',
            isBanned: false,
            isLocked: false,
            profileLocked: true,
            banType: 'none',
            banReason: '',
            banExpiresAt: 0,
            currentRoomId: '',
            currentRoomTitle: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await claimBatch.commit();
        }
        const privRef = doc(db, 'users_private', uid);
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid,
            email: clampString(normalizedEmail, 254),
            realName: cleanRealName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        // Most likely the nickname was taken a moment ago: undo the account so the user can retry.
        try {
          await cred.user.delete();
        } catch {
          // ignore: the user can still sign in and pick a nickname later
        }
        throw new Error(
          'That nickname is already taken (or not allowed). Please choose another one.'
        );
      }

      try {
        await sendEmailVerification(cred.user);
      } catch (err) {
        console.warn('Could not send verification email automatically:', err);
      }
      setFirebaseUser({ ...cred.user } as User);
    },
    []
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed ? ({ ...refreshed } as User) : null);
    return Boolean(refreshed?.emailVerified);
  }, []);

  const signOutUser = useCallback(async () => {
    if (auth.currentUser) {
      try {
        await updateDoc(doc(db, 'profiles', auth.currentUser.uid), {
          status: 'Invisible',
          currentRoomId: '',
          currentRoomTitle: '',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore offline/restricted cleanup errors on sign out
      }
    }
    await signOut(auth);
  }, []);

  const updatePresenceStatus = useCallback(
    async (status: OnlineStatus) => {
      if (!firebaseUser || isAccountRestricted) {
        return;
      }
      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, isAccountRestricted]
  );

  const updateCurrentRoomPresence = useCallback(
    async (roomId: string, roomTitle: string) => {
      if (!firebaseUser || !firebaseUser.emailVerified || isAccountRestricted) {
        return;
      }
      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          currentRoomId: clampString(roomId, 128),
          currentRoomTitle: clampString(roomTitle, 80),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, isAccountRestricted]
  );

  const spendCredits = useCallback(
    async (amount: number): Promise<boolean> => {
      if (
        !firebaseUser ||
        !firebaseUser.emailVerified ||
        !currentUser ||
        isAccountRestricted
      ) {
        return false;
      }
      if (currentUser.credits < amount) return false;
      const nextCredits = Math.max(0, currentUser.credits - amount);
      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          credits: nextCredits,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, currentUser, isAccountRestricted]
  );

  const updateSelfProfile = useCallback(
    async (opts: {
      nickname: string;
      avatarUrl?: string;
    }): Promise<{ ok: boolean; reason?: string }> => {
      if (!firebaseUser || !currentUser || isAccountRestricted) {
        return { ok: false, reason: 'Account not eligible' };
      }
      const isNickLockedForUser = currentUser.profileLocked && !isAdmin;
      const cleanAvatar =
        opts.avatarUrl !== undefined
          ? clampString(opts.avatarUrl.trim(), 500)
          : currentUser.avatarUrl;
      const path = `profiles/${firebaseUser.uid}`;

      // When the user's Stage Nickname is already locked, forbid nickname edits;
      // allow optional avatarUrl update without touching nickname/initials/profileLocked.
      if (isNickLockedForUser) {
        const attemptedNick = opts.nickname.trim();
        if (attemptedNick && attemptedNick !== currentUser.nickname) {
          return {
            ok: false,
            reason:
              'Nickname is locked. Contact Administration to request changes.',
          };
        }
        try {
          await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
            avatarUrl: cleanAvatar,
            updatedAt: serverTimestamp(),
          });
          if (profile?.currentRoomId) {
            try {
              const memberRef = doc(
                db,
                'rooms',
                profile.currentRoomId,
                'members',
                firebaseUser.uid
              );
              const memberSnap = await getDoc(memberRef);
              if (memberSnap.exists()) {
                await updateDoc(memberRef, {
                  avatarUrl: cleanAvatar,
                  updatedAt: serverTimestamp(),
                });
              }
            } catch {
              // Room member doc sync best-effort
            }
          }
          return { ok: true };
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }

      const cleanNick = clampString(opts.nickname.trim(), 32);
      const nickError = validateNickname(cleanNick, isAdmin);
      if (nickError) {
        return { ok: false, reason: nickError };
      }
      if (cleanNick.includes('@')) {
        return {
          ok: false,
          reason: 'Stage Nickname cannot be an email address.',
        };
      }
      const nextInitials = computeInitials(cleanNick);
      const shouldLockAfterOneTimeSave = !isAdmin;
      try {
        const updatePayload: Record<string, unknown> = {
          nickname: cleanNick,
          initials: nextInitials,
          avatarUrl: cleanAvatar,
          updatedAt: serverTimestamp(),
        };
        if (shouldLockAfterOneTimeSave) {
          updatePayload.profileLocked = true;
        }
        const profileDocRef = doc(db, 'profiles', firebaseUser.uid);
        if (nicknameKey(cleanNick) !== nicknameKey(currentUser.nickname)) {
          const registryBatch = writeBatch(db);
          const oldKey = nicknameKey(currentUser.nickname);
          const oldSnap = oldKey
            ? await getDoc(doc(db, 'nicknames', oldKey))
            : null;
          if (oldSnap?.exists() && oldSnap.data().uid === firebaseUser.uid) {
            registryBatch.delete(doc(db, 'nicknames', oldKey));
          }
          registryBatch.set(doc(db, 'nicknames', nicknameKey(cleanNick)), {
            uid: firebaseUser.uid,
            nickname: cleanNick,
            createdAt: serverTimestamp(),
          });
          registryBatch.update(profileDocRef, updatePayload);
          try {
            await registryBatch.commit();
          } catch {
            return {
              ok: false,
              reason: 'That nickname is already taken. Please choose another one.',
            };
          }
        } else {
          await updateDoc(profileDocRef, updatePayload);
        }
        if (profile?.currentRoomId) {
          try {
            const memberRef = doc(
              db,
              'rooms',
              profile.currentRoomId,
              'members',
              firebaseUser.uid
            );
            const memberSnap = await getDoc(memberRef);
            if (memberSnap.exists()) {
              await updateDoc(memberRef, {
                nickname: cleanNick,
                initials: nextInitials,
                avatarUrl: cleanAvatar,
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Room member doc sync best-effort
          }
        }
        return { ok: true };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, currentUser, profile?.currentRoomId, isAccountRestricted, isAdmin]
  );

  const updateSelfNickColor = useCallback(
    async (nickColor: NickColorKey): Promise<{ ok: boolean; reason?: string }> => {
      if (
        !firebaseUser ||
        !firebaseUser.emailVerified ||
        !currentUser ||
        isAccountRestricted
      ) {
        return { ok: false, reason: 'Account not eligible' };
      }
      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          nickColor,
          nickGradient: 'none',
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, currentUser, isAccountRestricted]
  );

  const purchaseOrEquipNickGradient = useCallback(
    async (
      gradientId: NickGradientId,
      cost: number
    ): Promise<{ ok: boolean; reason?: string }> => {
      if (
        !firebaseUser ||
        !firebaseUser.emailVerified ||
        !currentUser ||
        isAccountRestricted
      ) {
        return { ok: false, reason: 'Account not eligible' };
      }

      const alreadyUnlocked =
        gradientId === 'none' ||
        cost <= 0 ||
        isAdmin ||
        currentUser.unlockedNickGradients.includes(gradientId);

      if (!alreadyUnlocked && currentUser.credits < cost) {
        return { ok: false, reason: 'Insufficient credits' };
      }

      const nextUnlocked = alreadyUnlocked
        ? currentUser.unlockedNickGradients
        : Array.from(
            new Set([...currentUser.unlockedNickGradients, gradientId])
          ).slice(0, 20);

      const nextCredits = alreadyUnlocked
        ? currentUser.credits
        : Math.max(0, currentUser.credits - cost);

      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          nickGradient: gradientId,
          unlockedNickGradients: nextUnlocked,
          credits: nextCredits,
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, currentUser, isAdmin, isAccountRestricted]
  );

  const unlockRoomThemeForSelf = useCallback(
    async (
      themeId: RoomThemeId,
      cost: number
    ): Promise<{ ok: boolean; reason?: string }> => {
      if (
        !firebaseUser ||
        !firebaseUser.emailVerified ||
        !currentUser ||
        isAccountRestricted
      ) {
        return { ok: false, reason: 'Account not eligible' };
      }

      const alreadyUnlocked =
        themeId === 'default' ||
        cost <= 0 ||
        isAdmin ||
        currentUser.unlockedRoomThemes.includes(themeId);

      if (alreadyUnlocked) return { ok: true };
      if (currentUser.credits < cost) {
        return { ok: false, reason: 'Insufficient credits' };
      }

      const nextUnlocked = Array.from(
        new Set([...currentUser.unlockedRoomThemes, themeId])
      ).slice(0, 20);
      const nextCredits = Math.max(0, currentUser.credits - cost);

      const path = `profiles/${firebaseUser.uid}`;
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          unlockedRoomThemes: nextUnlocked,
          credits: nextCredits,
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [firebaseUser, currentUser, isAdmin, isAccountRestricted]
  );

  const savePlatformSettings = useCallback(
    async (next: Partial<PlatformSettings>) => {
      if (!firebaseUser || !isAdmin) return;
      const merged = {
        announcementText: clampString(
          next.announcementText ?? platformSettings.announcementText,
          280
        ),
        announcementActive:
          next.announcementActive ?? platformSettings.announcementActive,
        announcementPinnedBy: clampString(
          next.announcementPinnedBy ??
            currentUser?.nickname ??
            platformSettings.announcementPinnedBy,
          32
        ),
        allowRoomCreation:
          next.allowRoomCreation ?? platformSettings.allowRoomCreation,
        maxCamsPerRoom: Math.min(
          8,
          Math.max(4, next.maxCamsPerRoom ?? platformSettings.maxCamsPerRoom)
        ),
        maintenanceNotice: clampString(
          next.maintenanceNotice ?? platformSettings.maintenanceNotice,
          200
        ),
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };

      const settingsRef = doc(db, 'platform_config', 'settings');
      try {
        const snap = await getDoc(settingsRef);
        if (snap.exists()) {
          await updateDoc(settingsRef, merged);
        } else {
          await setDoc(settingsRef, merged);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'platform_config/settings');
      }
    },
    [firebaseUser, isAdmin, platformSettings, currentUser]
  );

  const value = useMemo<FirebaseContextValue>(
    () => ({
      firebaseUser,
      // Not "ready" until the owner claim is known, so owner UI never flashes as member UI.
      authReady: authReady && claimsReady,
      currentUser,
      activeServerBan,
      isAccountRestricted,
      isPlatformOwner,
      isAdmin,
      platformSettings,
      signInWithGoogle,
      signInWithEmail,
      signInWithNickname,
      signUpWithEmail,
      resendVerificationEmail,
      refreshVerificationStatus,
      signOutUser,
      updatePresenceStatus,
      updateCurrentRoomPresence,
      spendCredits,
      updateSelfProfile,
      updateSelfNickColor,
      purchaseOrEquipNickGradient,
      unlockRoomThemeForSelf,
      savePlatformSettings,
    }),
    [
      firebaseUser,
      authReady,
      claimsReady,
      currentUser,
      activeServerBan,
      isAccountRestricted,
      isPlatformOwner,
      isAdmin,
      platformSettings,
      signInWithGoogle,
      signInWithEmail,
      signInWithNickname,
      signUpWithEmail,
      resendVerificationEmail,
      refreshVerificationStatus,
      signOutUser,
      updatePresenceStatus,
      updateCurrentRoomPresence,
      spendCredits,
      updateSelfProfile,
      updateSelfNickColor,
      purchaseOrEquipNickGradient,
      unlockRoomThemeForSelf,
      savePlatformSettings,
    ]
  );

  return (
    <FirebaseContext.Provider value={value}>
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within a FirebaseProvider');
  }
  return ctx;
}