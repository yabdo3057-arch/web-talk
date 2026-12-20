import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nicknameKey } from '../lib/nicknames';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  OperationType,
  buildDmThreadId,
  clampString,
  computeInitials,
  db,
  getMaskedStageHandle,
  handleFirestoreError,
  isExposedRealIdentity,
  sanitizeId,
  sanitizePublicNickname,
} from '../lib/firebase';
import {
  AgeRating,
  BanType,
  ChatMessage,
  ChatRoom,
  CurrentUser,
  DirectMessage,
  MemberRole,
  NickColorKey,
  NickGradientId,
  Pal,
  RoomBan,
  RoomCategoryValue,
  RoomCountryValue,
  RoomMember,
  RoomThemeId,
  RoomTitleGradientId,
  SystemBroadcast,
  SystemTagColor,
  UserProfile,
} from '../types/talkstage';
import { STARTER_ROOM_TEMPLATES, STAGE_CAM_BY_CATEGORY } from '../data/mockData';

function formatTimestamp(ts: unknown): string {
  let date = new Date();
  if (ts instanceof Timestamp) {
    date = ts.toDate();
  } else if (
    ts &&
    typeof ts === 'object' &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    date = new Date((ts as { seconds: number }).seconds * 1000);
  }
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}

function getTimestampMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (
    ts &&
    typeof ts === 'object' &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

/**
 * Subscribe to live public rooms in Firestore and seed starter rooms if directory is empty.
 */
export function useLiveRooms(
  enabled: boolean,
  currentUser: CurrentUser | null,
  isAdmin: boolean
) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const seededOnceRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setRooms([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const roomsQuery = query(
      collection(db, 'rooms'),
      where('isPublic', '==', true)
    );

    const unsubscribe = onSnapshot(
      roomsQuery,
      (snapshot) => {
        const list: ChatRoom[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            title: data.title || 'Untitled Stage',
            topic: data.topic || '',
            category: data.category || 'General Chat',
            country: (data.country as RoomCountryValue) || 'Global',
            rating: data.rating || 'G',
            titleGradient:
              (data.titleGradient as RoomTitleGradientId) || 'none',
            roomTheme: (data.roomTheme as RoomThemeId) || 'default',
            ownerId: data.ownerId || '',
            ownerName: data.ownerName || 'Host',
            isFeatured: Boolean(data.isFeatured),
            isPublic: Boolean(data.isPublic),
            activeUsersCount:
              typeof data.activeUsersCount === 'number'
                ? data.activeUsersCount
                : 0,
            activeCamerasCount:
              typeof data.activeCamerasCount === 'number'
                ? data.activeCamerasCount
                : 0,
            currentSpeakerId: data.currentSpeakerId || '',
            currentSpeakerName: data.currentSpeakerName || 'Open Mic',
            currentSpeakerColor: data.currentSpeakerColor || 'gold',
            speakerStartedAt:
              typeof data.speakerStartedAt === 'number'
                ? data.speakerStartedAt
                : Date.now(),
          };
        });

        setRooms(list);
        setLoading(false);

        if (
          list.length === 0 &&
          !seededOnceRef.current &&
          currentUser &&
          currentUser.emailVerified &&
          !currentUser.isBanned &&
          !currentUser.isLocked
        ) {
          seededOnceRef.current = true;
          void seedStarterRooms(currentUser, isAdmin);
        }
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'rooms');
      }
    );

    return () => unsubscribe();
  }, [enabled, currentUser, isAdmin]);

  const createRoom = useCallback(
    async (payload: {
      title: string;
      topic: string;
      category: RoomCategoryValue;
      country: RoomCountryValue;
      rating: AgeRating;
    }): Promise<string | null> => {
      if (!currentUser || !currentUser.emailVerified) return null;
      const roomId = sanitizeId(
        `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      );
      const roomPath = `rooms/${roomId}`;

      try {
        await setDoc(doc(db, 'rooms', roomId), {
          id: roomId,
          title: clampString(payload.title, 64),
          topic: clampString(
            payload.topic ||
              'Open voice & cam stage · Be respectful on the mic',
            140
          ),
          category: payload.category,
          country: clampString(payload.country || 'Global', 40),
          rating: payload.rating,
          titleGradient: 'none',
          roomTheme: 'default',
          ownerId: currentUser.id,
          ownerName: clampString(currentUser.nickname, 32),
          isFeatured: false,
          isPublic: true,
          activeUsersCount: 1,
          activeCamerasCount: 1,
          currentSpeakerId: currentUser.id,
          currentSpeakerName: clampString(currentUser.nickname, 32),
          currentSpeakerColor: currentUser.nickColor,
          speakerStartedAt: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const welcomeId = sanitizeId(`sys-welcome-${Date.now()}`);
        await setDoc(doc(db, 'rooms', roomId, 'messages', welcomeId), {
          id: welcomeId,
          roomId,
          type: 'system',
          senderId: currentUser.id,
          senderName: clampString(currentUser.nickname, 32),
          senderRole: 'owner',
          senderColor: currentUser.nickColor,
          senderGradient: currentUser.nickGradient || 'none',
          isVip: currentUser.isVip,
          text: clampString(
            `Welcome to TalkStage — "${payload.title}" is now live. Click Raise Hand to join the mic queue or hold Spacebar to speak.`,
            500
          ),
          textColor: '',
          isBold: false,
          isItalic: false,
          giftName: '',
          giftRecipientName: '',
          giftCredits: 0,
          giftIcon: '',
          createdAt: serverTimestamp(),
        });

        return roomId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, roomPath);
      }
    },
    [currentUser]
  );

  const deleteRoomPermanently = useCallback(
    async (roomId: string) => {
      if (!isAdmin) return;
      const roomPath = `rooms/${roomId}`;
      try {
        await deleteDoc(doc(db, 'rooms', roomId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, roomPath);
      }
    },
    [isAdmin]
  );

  return { rooms, loading, createRoom, deleteRoomPermanently };
}

async function seedStarterRooms(user: CurrentUser, isAdmin: boolean) {
  for (const tpl of STARTER_ROOM_TEMPLATES) {
    const roomId = sanitizeId(tpl.id);
    const roomRef = doc(db, 'rooms', roomId);
    try {
      const existing = await getDoc(roomRef);
      if (existing.exists()) continue;

      await setDoc(roomRef, {
        id: roomId,
        title: clampString(tpl.title, 64),
        topic: clampString(tpl.topic, 140),
        category: tpl.category,
        country: tpl.country,
        rating: tpl.rating,
        titleGradient: tpl.isFeatured ? 'gold-stage' : 'none',
        roomTheme: 'default',
        ownerId: user.id,
        ownerName: clampString(user.nickname, 32),
        isFeatured: isAdmin ? tpl.isFeatured : false,
        isPublic: true,
        activeUsersCount: 1,
        activeCamerasCount: 1,
        currentSpeakerId: user.id,
        currentSpeakerName: clampString(user.nickname, 32),
        currentSpeakerColor: user.nickColor,
        speakerStartedAt: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const welcomeId = sanitizeId(`sys-init-${roomId}`);
      await setDoc(doc(db, 'rooms', roomId, 'messages', welcomeId), {
        id: welcomeId,
        roomId,
        type: 'system',
        senderId: user.id,
        senderName: clampString(user.nickname, 32),
        senderRole: 'owner',
        senderColor: user.nickColor,
        senderGradient: user.nickGradient || 'none',
        isVip: user.isVip,
        text: clampString(tpl.welcomeMessage, 500),
        textColor: '',
        isBold: false,
        isItalic: false,
        giftName: '',
        giftRecipientName: '',
        giftCredits: 0,
        giftIcon: '',
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn(`Skipped seeding starter room ${roomId}:`, err);
    }
  }
}

/**
 * Subscribe to real-time TalkStage users/pals from /profiles.
 * When signed in as Platform Owner or Admin (isAdmin), also subscribes to /users_private
 * and /server_bans to hydrate private realName & email ONLY inside the Admin Dashboard
 * (PII remains strictly isolated in Firestore and is NEVER exposed on public Pal objects).
 */
export function useLivePals(
  enabled: boolean,
  currentUid: string | null,
  isAdmin: boolean
) {
  const [rawProfiles, setRawProfiles] = useState<UserProfile[]>([]);
  const [privateInfoMap, setPrivateInfoMap] = useState<
    Record<string, { email: string; realName: string }>
  >({});
  const [serverBanMap, setServerBanMap] = useState<
    Record<
      string,
      { banType: BanType; reason: string; expiresAt: number }
    >
  >({});

  useEffect(() => {
    if (!enabled) {
      setRawProfiles([]);
      return;
    }

    const profilesQuery = isAdmin
      ? collection(db, 'profiles')
      : query(collection(db, 'profiles'), where('isBanned', '==', false));

    const unsubscribe = onSnapshot(
      profilesQuery,
      (snapshot) => {
        const list: UserProfile[] = snapshot.docs.map((d) => {
          const data = d.data();
          const uid = data.uid || d.id;
          const isOwnerRole = data.platformRole === 'owner';
          const safeNick = sanitizePublicNickname(
            data.nickname,
            uid,
            isOwnerRole
          );
          return {
            uid,
            nickname: safeNick,
            initials: data.initials || computeInitials(safeNick),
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
            credits: typeof data.credits === 'number' ? data.credits : 0,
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
          };
        });
        setRawProfiles(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'profiles');
      }
    );

    return () => unsubscribe();
  }, [enabled, isAdmin]);

  // Owner & Admin-only live listeners on /users_private & /server_bans
  // so every new registration, realName, email, or server ban syncs in real time
  useEffect(() => {
    if (!enabled || !isAdmin) {
      setPrivateInfoMap({});
      setServerBanMap({});
      return;
    }

    const unsubPrivate = onSnapshot(
      collection(db, 'users_private'),
      (snapshot) => {
        const nextMap: Record<string, { email: string; realName: string }> = {};
        snapshot.docs.forEach((d) => {
          const data = d.data();
          const uid = data.uid || d.id;
          nextMap[uid] = {
            email: typeof data.email === 'string' ? data.email : '',
            realName: typeof data.realName === 'string' ? data.realName : '',
          };
        });
        setPrivateInfoMap(nextMap);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'users_private');
      }
    );

    const unsubServerBans = onSnapshot(
      collection(db, 'server_bans'),
      (snapshot) => {
        const nextBans: Record<
          string,
          { banType: BanType; reason: string; expiresAt: number }
        > = {};
        snapshot.docs.forEach((d) => {
          const data = d.data();
          const uid = data.uid || d.id;
          const expiresAt =
            typeof data.expiresAt === 'number' ? data.expiresAt : 0;
          if (expiresAt === 0 || expiresAt > Date.now()) {
            nextBans[uid] = {
              banType: (data.banType as BanType) || 'server',
              reason: typeof data.reason === 'string' ? data.reason : '',
              expiresAt,
            };
          }
        });
        setServerBanMap(nextBans);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'server_bans');
      }
    );

    return () => {
      unsubPrivate();
      unsubServerBans();
    };
  }, [enabled, isAdmin]);

  const profiles: UserProfile[] = useMemo(() => {
    if (!isAdmin) return rawProfiles;
    return rawProfiles.map((p) => {
      const activeBan = serverBanMap[p.uid];
      const priv = privateInfoMap[p.uid];
      const shouldMask =
        !p.profileLocked &&
        isExposedRealIdentity(p.nickname, priv?.realName, priv?.email);
      const safeNick = shouldMask
        ? getMaskedStageHandle(p.uid, p.platformRole === 'owner')
        : p.nickname;
      return {
        ...p,
        nickname: safeNick,
        initials: shouldMask ? computeInitials(safeNick) : p.initials,
        email: priv?.email || '',
        realName: priv?.realName || '',
        isBanned: p.isBanned || Boolean(activeBan),
        banType: activeBan?.banType || p.banType,
        banReason: activeBan?.reason || p.banReason,
        banExpiresAt: activeBan?.expiresAt ?? p.banExpiresAt,
      };
    });
  }, [rawProfiles, privateInfoMap, serverBanMap, isAdmin]);

  // Public Pals list strictly masks PII — ONLY nickname, color/gradient, and badges
  const pals: Pal[] = useMemo(() => {
    return profiles
      .filter((p) => p.uid !== currentUid && !p.isBanned && !p.isLocked)
      .map((p) => {
        const isOnline = p.status !== 'Invisible';
        const safeNick = sanitizePublicNickname(
          p.nickname,
          p.uid,
          p.platformRole === 'owner'
        );
        return {
          id: p.uid,
          nickname: safeNick,
          initials: computeInitials(safeNick),
          avatarUrl: p.avatarUrl,
          nickColor: p.nickColor,
          nickGradient: p.nickGradient,
          isVip: p.isVip || p.platformRole === 'owner',
          isOnline,
          platformRole: p.platformRole,
          statusText:
            p.status === 'Away'
              ? 'Away from mic'
              : p.currentRoomTitle
                ? `In ${p.currentRoomTitle}`
                : 'Browsing directory',
          currentRoomId: p.currentRoomId || undefined,
          currentRoomTitle: p.currentRoomTitle || undefined,
          lastSeen: isOnline ? undefined : 'Offline',
        };
      });
  }, [profiles, currentUid]);

  return { pals, allProfiles: profiles };
}

/**
 * Full real-time Chatroom session connected to Firestore rooms/{roomId}, members, messages, and bans
 */
export function useLiveRoomSession(
  room: ChatRoom,
  currentUser: CurrentUser,
  isPlatformOwner: boolean,
  isAdmin: boolean,
  onKickedOrDeleted: (reason: string) => void
) {
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bans, setBans] = useState<RoomBan[]>([]);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [isSelfMutedByMod, setIsSelfMutedByMod] = useState(false);

  const isRoomOwner = room.ownerId === currentUser.id;
  // Room Admins / Super Admins moderate ordinary members, like Paltalk admins do.
  const isRoomStaff = members.some(
    (m) =>
      m.uid === currentUser.id && (m.role === 'admin' || m.role === 'superAdmin')
  );
  const canModerate = isPlatformOwner || isAdmin || isRoomOwner || isRoomStaff;

  // 1. Watch own ban status in real time — immediately eject if banned!
  useEffect(() => {
    const banRef = doc(db, 'rooms', room.id, 'bans', currentUser.id);
    const unsub = onSnapshot(
      banRef,
      (snap) => {
        if (snap.exists() && !isAdmin) {
          const data = snap.data();
          onKickedOrDeleted(
            `You were removed from "${room.title}" by ${data.bannedByName || 'a moderator'}: ${data.reason || 'Stage moderation'}`
          );
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.GET,
          `rooms/${room.id}/bans/${currentUser.id}`
        );
      }
    );
    return () => unsub();
  }, [room.id, room.title, currentUser.id, isAdmin, onKickedOrDeleted]);

  // 2. Join room presence on mount, clean up on leave
  useEffect(() => {
    if (!currentUser.emailVerified || currentUser.isBanned || currentUser.isLocked) {
      return;
    }

    const memberRef = doc(db, 'rooms', room.id, 'members', currentUser.id);
    const roomRef = doc(db, 'rooms', room.id);
    const camPool = STAGE_CAM_BY_CATEGORY[room.category];
    const assignedCam = camPool[0] || '';

    let joined = false;

    const joinStage = async () => {
      try {
        const banSnap = await getDoc(
          doc(db, 'rooms', room.id, 'bans', currentUser.id)
        );
        if (banSnap.exists() && !isAdmin) {
          const data = banSnap.data();
          onKickedOrDeleted(
            `You are banned from "${room.title}" (${data.reason || 'Stage moderation'}).`
          );
          return;
        }

        const roleForRoom: MemberRole =
          isPlatformOwner || isRoomOwner
            ? 'owner'
            : isAdmin
              ? 'admin'
              : 'member';

        const existingMemberSnap = await getDoc(memberRef);
        if (existingMemberSnap.exists()) {
          await updateDoc(memberRef, {
            hasCamera: true,
            nickname: clampString(currentUser.nickname, 32),
            initials: clampString(currentUser.initials, 4),
            avatarUrl: clampString(currentUser.avatarUrl || '', 500),
            nickColor: currentUser.nickColor,
            nickGradient: currentUser.nickGradient || 'none',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid: currentUser.id,
            roomId: room.id,
            nickname: clampString(currentUser.nickname, 32),
            initials: clampString(currentUser.initials, 4),
            avatarUrl: clampString(currentUser.avatarUrl || '', 500),
            role: roleForRoom,
            nickColor: currentUser.nickColor,
            nickGradient: currentUser.nickGradient || 'none',
            isVip: currentUser.isVip,
            hasCamera: true,
            isHandRaised: false,
            handRaisedAt: 0,
            isMuted: false,
            camImage: assignedCam,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        joined = true;

        const membersSnap = await getDocs(
          query(
            collection(db, 'rooms', room.id, 'members'),
            where('roomId', '==', room.id)
          )
        );
        const totalUsers = membersSnap.size;
        const totalCams = membersSnap.docs.filter((d) => d.data().hasCamera).length;

        await updateDoc(roomRef, {
          activeUsersCount: Math.max(1, totalUsers),
          activeCamerasCount: totalCams,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `rooms/${room.id}/members/${currentUser.id}`
        );
      }
    };

    void joinStage();

    return () => {
      if (!joined) return;
      void (async () => {
        try {
          await deleteDoc(memberRef);
          const remainingSnap = await getDocs(
            query(
              collection(db, 'rooms', room.id, 'members'),
              where('roomId', '==', room.id)
            )
          );
          await updateDoc(roomRef, {
            activeUsersCount: remainingSnap.size,
            activeCamerasCount: remainingSnap.docs.filter((d) => d.data().hasCamera).length,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Room might have been deleted or user banned while leaving
        }
      })();
    };
  }, [
    room.id,
    room.category,
    room.title,
    currentUser.id,
    currentUser.emailVerified,
    currentUser.isBanned,
    currentUser.isLocked,
    isPlatformOwner,
    isAdmin,
    isRoomOwner,
    onKickedOrDeleted,
  ]);

  // 2b. Live-sync own nickname / avatar / colors into active room member & speaker doc without rejoining
  useEffect(() => {
    if (!currentUser.emailVerified || currentUser.isBanned || currentUser.isLocked) {
      return;
    }
    const syncLiveIdentity = async () => {
      try {
        const memberRef = doc(db, 'rooms', room.id, 'members', currentUser.id);
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          const d = memberSnap.data();
          const nextNick = clampString(currentUser.nickname, 32);
          const nextInitials = clampString(currentUser.initials, 4);
          const nextAvatar = clampString(currentUser.avatarUrl || '', 500);
          const nextGradient = currentUser.nickGradient || 'none';
          if (
            d.nickname !== nextNick ||
            d.initials !== nextInitials ||
            d.avatarUrl !== nextAvatar ||
            d.nickColor !== currentUser.nickColor ||
            (d.nickGradient || 'none') !== nextGradient
          ) {
            await updateDoc(memberRef, {
              nickname: nextNick,
              initials: nextInitials,
              avatarUrl: nextAvatar,
              nickColor: currentUser.nickColor,
              nickGradient: nextGradient,
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (
          room.currentSpeakerId === currentUser.id &&
          room.currentSpeakerName !== currentUser.nickname
        ) {
          await updateDoc(doc(db, 'rooms', room.id), {
            currentSpeakerName: clampString(currentUser.nickname, 32),
            currentSpeakerColor: currentUser.nickColor,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Transient mismatch during profile bootstrap migration is safely retried on next snapshot
      }
    };
    void syncLiveIdentity();
  }, [
    room.id,
    room.currentSpeakerId,
    room.currentSpeakerName,
    currentUser.id,
    currentUser.emailVerified,
    currentUser.isBanned,
    currentUser.isLocked,
    currentUser.nickname,
    currentUser.initials,
    currentUser.avatarUrl,
    currentUser.nickColor,
    currentUser.nickGradient,
  ]);

  // 3. Subscribe to live members subcollection
  useEffect(() => {
    const membersQuery = query(
      collection(db, 'rooms', room.id, 'members'),
      where('roomId', '==', room.id)
    );
    const unsub = onSnapshot(
      membersQuery,
      (snapshot) => {
        const list: RoomMember[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: data.uid || d.id,
            uid: data.uid || d.id,
            roomId: data.roomId || room.id,
            nickname: data.nickname || 'Member',
            initials: data.initials || 'MB',
            avatarUrl: data.avatarUrl || '',
            role: data.role || 'member',
            nickColor: data.nickColor || 'sky',
            nickGradient: (data.nickGradient as NickGradientId) || 'none',
            isVip: Boolean(data.isVip),
            hasCamera: Boolean(data.hasCamera),
            isHandRaised: Boolean(data.isHandRaised),
            handRaisedAt:
              typeof data.handRaisedAt === 'number' ? data.handRaisedAt : 0,
            isMuted: Boolean(data.isMuted),
            camImage: data.camImage || '',
          };
        });
        setMembers(list);

        const me = list.find((m) => m.uid === currentUser.id);
        if (me) {
          setIsCameraOn(me.hasCamera);
          setIsHandRaised(me.isHandRaised);
          setIsSelfMutedByMod(Boolean(me.isMuted));
        }
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `rooms/${room.id}/members`
        );
      }
    );
    return () => unsub();
  }, [room.id, currentUser.id]);

  // 4. Subscribe to live messages subcollection
  useEffect(() => {
    const messagesQuery = query(
      collection(db, 'rooms', room.id, 'messages'),
      where('roomId', '==', room.id)
    );
    const unsub = onSnapshot(
      messagesQuery,
      (snapshot) => {
        const parsed = snapshot.docs
          .map((d) => {
            const data = d.data();
            const sortMs = getTimestampMillis(data.createdAt);
            const msg: ChatMessage = {
              id: data.id || d.id,
              type: data.type || 'message',
              senderId: data.senderId,
              senderName: data.senderName,
              senderRole: data.senderRole,
              senderColor: data.senderColor,
              senderGradient: (data.senderGradient as NickGradientId) || 'none',
              isVip: Boolean(data.isVip),
              text: data.text || '',
              textColor: data.textColor || '',
              isBold: Boolean(data.isBold),
              isItalic: Boolean(data.isItalic),
              whisperToUid: data.whisperToUid || undefined,
              whisperToName: data.whisperToName || undefined,
              timestamp: formatTimestamp(data.createdAt),
              createdAtMs: sortMs,
              giftMeta:
                data.type === 'gift'
                  ? {
                      giftName: data.giftName || 'Gift',
                      recipientName: data.giftRecipientName || 'Stage',
                      credits: data.giftCredits || 0,
                      icon: data.giftIcon || '🎁',
                    }
                  : undefined,
            };
            return { msg, sortMs };
          })
          .sort((a, b) => a.sortMs - b.sortMs)
          .map((item) => item.msg);

        setMessages(parsed);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `rooms/${room.id}/messages`
        );
      }
    );
    return () => unsub();
  }, [room.id]);

  // 5. Subscribe to room bans list (Owner / Room Owner only)
  useEffect(() => {
    if (!canModerate) {
      setBans([]);
      return;
    }

    const bansQuery = isAdmin
      ? query(
          collection(db, 'rooms', room.id, 'bans'),
          where('roomId', '==', room.id)
        )
      : query(
          collection(db, 'rooms', room.id, 'bans'),
          where('roomId', '==', room.id),
          where('roomOwnerId', '==', currentUser.id)
        );

    const unsub = onSnapshot(
      bansQuery,
      (snapshot) => {
        const list: RoomBan[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            uid: data.uid || d.id,
            roomId: data.roomId || room.id,
            roomOwnerId: data.roomOwnerId || room.ownerId,
            nickname: data.nickname || 'User',
            reason: data.reason || 'Stage moderation',
            bannedBy: data.bannedBy || '',
            bannedByName: data.bannedByName || 'Moderator',
            timestamp: formatTimestamp(data.createdAt),
          };
        });
        setBans(list);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `rooms/${room.id}/bans`
        );
      }
    );
    return () => unsub();
  }, [room.id, room.ownerId, currentUser.id, canModerate, isAdmin]);

  // Live actions
  const sendMessage = useCallback(
    async (opts: {
      text: string;
      textColor?: string;
      isBold?: boolean;
      isItalic?: boolean;
      type?: 'message' | 'system' | 'gift' | 'whisper';
      whisperToUid?: string;
      whisperToName?: string;
      giftMeta?: {
        giftName: string;
        recipientName: string;
        credits: number;
        icon: string;
      };
    }) => {
      if (!currentUser.emailVerified) return;
      const msgId = sanitizeId(
        `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      );
      const path = `rooms/${room.id}/messages/${msgId}`;
      const myMember = members.find((m) => m.uid === currentUser.id);
      // Red dot (text): the member may not post chat or whispers (system lines still pass).
      if (myMember?.restrictText && (opts.type ?? 'message') !== 'system') return;
      const senderRole: MemberRole =
        isPlatformOwner || isRoomOwner
          ? 'owner'
          : myMember?.role === 'superAdmin'
            ? 'superAdmin'
            : isAdmin || myMember?.role === 'admin'
              ? 'admin'
              : 'member';

      try {
        await setDoc(doc(db, 'rooms', room.id, 'messages', msgId), {
          id: msgId,
          roomId: room.id,
          type: opts.type || 'message',
          senderId: currentUser.id,
          senderName: clampString(currentUser.nickname, 32),
          senderRole,
          senderColor: currentUser.nickColor,
          senderGradient: currentUser.nickGradient || 'none',
          isVip: currentUser.isVip,
          text: clampString(opts.text, 500),
          textColor: clampString(opts.textColor || '', 64),
          isBold: Boolean(opts.isBold),
          isItalic: Boolean(opts.isItalic),
          giftName: clampString(opts.giftMeta?.giftName || '', 48),
          giftRecipientName: clampString(
            opts.giftMeta?.recipientName || '',
            32
          ),
          giftCredits: opts.giftMeta?.credits || 0,
          giftIcon: clampString(opts.giftMeta?.icon || '', 16),
          whisperToUid: clampString(opts.whisperToUid || '', 128),
          whisperToName: clampString(opts.whisperToName || '', 32),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [room.id, currentUser, isPlatformOwner, isAdmin, isRoomOwner, members]
  );

  const toggleCamera = useCallback(async () => {
    if (!currentUser.emailVerified) return;
    const nextCam = !isCameraOn;
    setIsCameraOn(nextCam);
    const memberPath = `rooms/${room.id}/members/${currentUser.id}`;
    try {
      await updateDoc(doc(db, 'rooms', room.id, 'members', currentUser.id), {
        hasCamera: nextCam,
        updatedAt: serverTimestamp(),
      });
      const activeCamCount = members.filter((m) =>
        m.uid === currentUser.id ? nextCam : m.hasCamera
      ).length;
      await updateDoc(doc(db, 'rooms', room.id), {
        activeCamerasCount: activeCamCount,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, memberPath);
    }
  }, [room.id, currentUser, isCameraOn, members]);

  const toggleRaiseHand = useCallback(async () => {
    if (!currentUser.emailVerified) return;
    const nextRaised = !isHandRaised;
    setIsHandRaised(nextRaised);
    const memberPath = `rooms/${room.id}/members/${currentUser.id}`;
    try {
      await updateDoc(doc(db, 'rooms', room.id, 'members', currentUser.id), {
        isHandRaised: nextRaised,
        handRaisedAt: nextRaised ? Date.now() : 0,
        updatedAt: serverTimestamp(),
      });
      if (nextRaised) {
        await sendMessage({
          type: 'system',
          text: `${currentUser.nickname} raised a hand to join the stage mic queue.`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, memberPath);
    }
  }, [room.id, currentUser, isHandRaised, sendMessage]);

  const setSpeaker = useCallback(
    async (speaker: {
      uid: string;
      nickname: string;
      nickColor: NickColorKey;
    }) => {
      if (!currentUser.emailVerified) return;
      const roomPath = `rooms/${room.id}`;
      try {
        await updateDoc(doc(db, 'rooms', room.id), {
          currentSpeakerId: speaker.uid,
          currentSpeakerName: clampString(speaker.nickname, 32),
          currentSpeakerColor: speaker.nickColor,
          speakerStartedAt: Date.now(),
          updatedAt: serverTimestamp(),
        });

        const memberDoc = members.find((m) => m.uid === speaker.uid);
        if (
          memberDoc &&
          memberDoc.isHandRaised &&
          (canModerate || speaker.uid === currentUser.id)
        ) {
          await updateDoc(doc(db, 'rooms', room.id, 'members', speaker.uid), {
            isHandRaised: false,
            handRaisedAt: 0,
            updatedAt: serverTimestamp(),
          });
        }

        await sendMessage({
          type: 'system',
          text: `${speaker.nickname} has taken the stage microphone.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, roomPath);
      }
    },
    [room.id, currentUser, members, canModerate, sendMessage]
  );

  const revokeSpeaker = useCallback(
    async (targetName?: string) => {
      if (!canModerate && room.currentSpeakerId !== currentUser.id) return;
      const roomPath = `rooms/${room.id}`;
      try {
        await updateDoc(doc(db, 'rooms', room.id), {
          currentSpeakerId: '',
          currentSpeakerName: 'Open Mic',
          currentSpeakerColor: 'slate',
          speakerStartedAt: Date.now(),
          updatedAt: serverTimestamp(),
        });
        await sendMessage({
          type: 'system',
          text: targetName
            ? `Stage microphone access was revoked from ${targetName} by ${currentUser.nickname}.`
            : `Stage microphone is now open.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, roomPath);
      }
    },
    [canModerate, room.id, room.currentSpeakerId, currentUser, sendMessage]
  );

  const kickAndBanUser = useCallback(
    async (target: RoomMember, reason = 'Removed from stage by moderator') => {
      if (!canModerate || target.uid === currentUser.id) return;
      const banPath = `rooms/${room.id}/bans/${target.uid}`;
      try {
        await setDoc(doc(db, 'rooms', room.id, 'bans', target.uid), {
          uid: target.uid,
          roomId: room.id,
          roomOwnerId: room.ownerId,
          nickname: clampString(target.nickname, 32),
          reason: clampString(reason, 200),
          bannedBy: currentUser.id,
          bannedByName: clampString(currentUser.nickname, 32),
          createdAt: serverTimestamp(),
        });

        await deleteDoc(doc(db, 'rooms', room.id, 'members', target.uid));
        try {
          await syncRoomCounts(room.id);
        } catch {
          // Non-fatal counter refresh
        }
        if (isAdmin) {
          try {
            await updateDoc(doc(db, 'profiles', target.uid), {
              currentRoomId: '',
              currentRoomTitle: '',
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-fatal if profile doc is missing or non-admin room owner
          }
        }
        if (isSimulatedBotUid(target.uid)) {
          await notifyServerClearBots(room.id, [target.uid]);
        }

        await sendMessage({
          type: 'system',
          text: `${target.nickname} was kicked and banned from the stage by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, banPath);
      }
    },
    [canModerate, isAdmin, room.id, room.ownerId, currentUser, sendMessage]
  );

  const unbanUser = useCallback(
    async (targetUid: string) => {
      if (!canModerate) return;
      const banPath = `rooms/${room.id}/bans/${targetUid}`;
      try {
        await deleteDoc(doc(db, 'rooms', room.id, 'bans', targetUid));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, banPath);
      }
    },
    [canModerate, room.id]
  );

  const toggleMuteMember = useCallback(
    async (target: RoomMember) => {
      if (!canModerate || target.uid === currentUser.id) return;
      const memberPath = `rooms/${room.id}/members/${target.uid}`;
      const nextMuted = !Boolean(target.isMuted);
      try {
        await updateDoc(doc(db, 'rooms', room.id, 'members', target.uid), {
          isMuted: nextMuted,
          updatedAt: serverTimestamp(),
        });
        await sendMessage({
          type: 'system',
          text: nextMuted
            ? `${target.nickname} was muted (Red Dot) by ${currentUser.nickname}.`
            : `${target.nickname} was unmuted by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, memberPath);
      }
    },
    [canModerate, room.id, currentUser, sendMessage]
  );

  const setMemberRoomRole = useCallback(
    async (target: RoomMember, nextRole: 'superAdmin' | 'admin' | 'member') => {
      if (
        !canModerate ||
        target.uid === currentUser.id ||
        target.role === 'owner'
      ) {
        return;
      }
      const memberPath = `rooms/${room.id}/members/${target.uid}`;
      try {
        await updateDoc(doc(db, 'rooms', room.id, 'members', target.uid), {
          role: nextRole,
          updatedAt: serverTimestamp(),
        });
        await sendMessage({
          type: 'system',
          text:
            nextRole === 'admin'
              ? `${target.nickname} was promoted to Room Admin by ${currentUser.nickname}.`
              : `${target.nickname} was demoted to Member by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, memberPath);
      }
    },
    [canModerate, room.id, currentUser, sendMessage]
  );

  const kickUserFromStage = useCallback(
    async (target: RoomMember) => {
      if (!canModerate || target.uid === currentUser.id) return;
      const memberPath = `rooms/${room.id}/members/${target.uid}`;
      try {
        await deleteDoc(doc(db, 'rooms', room.id, 'members', target.uid));
        try {
          await syncRoomCounts(room.id);
        } catch {
          // Non-fatal counter refresh
        }
        if (isAdmin) {
          try {
            await updateDoc(doc(db, 'profiles', target.uid), {
              currentRoomId: '',
              currentRoomTitle: '',
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-fatal
          }
        }
        if (isSimulatedBotUid(target.uid)) {
          await notifyServerClearBots(room.id, [target.uid]);
        }
        await sendMessage({
          type: 'system',
          text: `${target.nickname} was kicked from the stage by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, memberPath);
      }
    },
    [canModerate, isAdmin, room.id, currentUser, sendMessage]
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      const path = `rooms/${room.id}/messages/${messageId}`;
      try {
        await deleteDoc(doc(db, 'rooms', room.id, 'messages', messageId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [room.id]
  );

  /** Red dot: restrict (or restore) voice / video / text for one member. */
  const setMemberRestriction = useCallback(
    async (
      target: RoomMember,
      patch: {
        restrictVoice?: boolean;
        restrictVideo?: boolean;
        restrictText?: boolean;
      }
    ) => {
      if (!canModerate || target.uid === currentUser.id) return;
      const memberPath = `rooms/${room.id}/members/${target.uid}`;
      try {
        await updateDoc(doc(db, 'rooms', room.id, 'members', target.uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        const parts = Object.entries(patch)
          .map(
            ([key, on]) =>
              `${key.replace('restrict', '').toLowerCase()} ${on ? 'restricted' : 'allowed'}`
          )
          .join(', ');
        await sendMessage({
          type: 'system',
          text: `${target.nickname} (Red Dot): ${parts} by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, memberPath);
      }
    },
    [canModerate, room.id, currentUser, sendMessage]
  );

  /** Bounce: kick for 24 hours (the member cannot rejoin until it expires). */
  const bounceMember = useCallback(
    async (target: RoomMember) => {
      if (!canModerate || target.uid === currentUser.id) return;
      const path = `rooms/${room.id}/bounces/${target.uid}`;
      try {
        await setDoc(doc(db, 'rooms', room.id, 'bounces', target.uid), {
          uid: target.uid,
          roomId: room.id,
          byUid: currentUser.id,
          // Kept under 24h so the rules' server-time limit holds even with clock skew.
          expiresAt: Timestamp.fromMillis(Date.now() + 23 * 60 * 60 * 1000),
          createdAt: serverTimestamp(),
        });
        await kickUserFromStage(target);
        await sendMessage({
          type: 'system',
          text: `${target.nickname} was bounced for 24 hours by ${currentUser.nickname}.`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [canModerate, room.id, currentUser, sendMessage, kickUserFromStage]
  );

  /** Lower every raised hand in the room (Paltalk: "remove all hands"). */
  const removeAllHands = useCallback(async () => {
    if (!canModerate) return;
    const raised = members.filter((m) => m.isHandRaised);
    if (raised.length === 0) return;
    try {
      const batch = writeBatch(db);
      raised.forEach((m) =>
        batch.update(doc(db, 'rooms', room.id, 'members', m.uid), {
          isHandRaised: false,
          handRaisedAt: 0,
          updatedAt: serverTimestamp(),
        })
      );
      await batch.commit();
      await sendMessage({
        type: 'system',
        text: `All hands were lowered by ${currentUser.nickname}.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/members`);
    }
  }, [canModerate, members, room.id, currentUser, sendMessage]);

  return {
    members,
    isRoomStaff,
    setMemberRestriction,
    bounceMember,
    removeAllHands,
    messages,
    bans,
    isCameraOn,
    isHandRaised,
    isSelfMutedByMod,
    isRoomOwner,
    canModerate,
    sendMessage,
    toggleCamera,
    toggleRaiseHand,
    setSpeaker,
    revokeSpeaker,
    toggleMuteMember,
    setMemberRoomRole,
    kickUserFromStage,
    kickAndBanUser,
    unbanUser,
    deleteMessage,
  };
}

/**
 * Real-time private direct messages between two TalkStage users
 */
export function useDirectMessages(
  currentUser: CurrentUser | null,
  targetUid: string | null
) {
  const [messages, setMessages] = useState<DirectMessage[]>([]);

  const threadId = useMemo(() => {
    if (!currentUser || !targetUid) return null;
    return buildDmThreadId(currentUser.id, targetUid);
  }, [currentUser, targetUid]);

  useEffect(() => {
    if (!currentUser || !targetUid || !threadId) {
      setMessages([]);
      return;
    }

    const dmQuery = query(
      collection(db, 'direct_messages', threadId, 'messages'),
      where('threadId', '==', threadId),
      where('participants', 'array-contains', currentUser.id)
    );

    const unsub = onSnapshot(
      dmQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              sortMs: getTimestampMillis(data.createdAt),
              msg: {
                id: data.id || d.id,
                senderId: data.senderId,
                senderName: data.senderName || 'User',
                text: data.text || '',
                timestamp: formatTimestamp(data.createdAt),
              } as DirectMessage,
            };
          })
          .sort((a, b) => a.sortMs - b.sortMs)
          .map((item) => item.msg);
        setMessages(list);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `direct_messages/${threadId}/messages`
        );
      }
    );

    return () => unsub();
  }, [currentUser, targetUid, threadId]);

  const sendDirectMessage = useCallback(
    async (text: string) => {
      if (
        !currentUser ||
        !currentUser.emailVerified ||
        !targetUid ||
        !threadId
      ) {
        return;
      }
      const cleanText = clampString(text, 500);
      if (!cleanText) return;

      const participants = [currentUser.id, targetUid].sort();
      const threadRef = doc(db, 'direct_messages', threadId);
      const msgId = sanitizeId(
        `dm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      );

      try {
        const threadSnap = await getDoc(threadRef);
        if (!threadSnap.exists()) {
          await setDoc(threadRef, {
            threadId,
            participants,
            lastMessage: cleanText,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(threadRef, {
            lastMessage: cleanText,
            updatedAt: serverTimestamp(),
          });
        }

        await setDoc(doc(db, 'direct_messages', threadId, 'messages', msgId), {
          id: msgId,
          threadId,
          participants,
          senderId: currentUser.id,
          senderName: clampString(currentUser.nickname, 32),
          text: cleanText,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `direct_messages/${threadId}/messages/${msgId}`
        );
      }
    },
    [currentUser, targetUid, threadId]
  );

  return { messages, sendDirectMessage };
}

/**
 * Notify Node/WebSocket server to instantly revoke or restore live sessions for a UID.
 */
async function authHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function notifyServerSessionRevocation(
  uid: string,
  banType: string,
  reason: string,
  expiresAt: number
) {
  try {
    await fetch('/api/moderation/revoke-session', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ uid, banType, reason, expiresAt }),
    });
  } catch {
    // Non-fatal if preview proxy drops socket call; Firestore rules remain authoritative
  }
}

async function notifyServerSessionRestore(uid: string) {
  try {
    await fetch('/api/moderation/restore-session', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ uid }),
    });
  } catch {
    // Non-fatal
  }
}

async function notifyServerSyncBots(roomId: string, bots: RoomMember[]) {
  try {
    await fetch(`/api/rooms/${encodeURIComponent(roomId)}/bots/sync`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({
        bots: bots.map((b) => ({
          uid: b.uid,
          nickname: b.nickname,
          role: b.role,
          hasCamera: b.hasCamera,
        })),
      }),
    });
  } catch {
    // Non-fatal if preview proxy drops request; Firestore remains source of truth
  }
}

async function notifyServerClearBots(roomId: string, uids: string[] = []) {
  try {
    await fetch(`/api/rooms/${encodeURIComponent(roomId)}/bots/clear`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ uids }),
    });
  } catch {
    // Non-fatal
  }
}

async function notifyServerBotSpeaking(
  roomId: string,
  botUid: string,
  speaking: boolean
) {
  try {
    await fetch(`/api/rooms/${encodeURIComponent(roomId)}/bots/speaking`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ uid: botUid, speaking }),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Eject a banned or locked user/bot from their active room member list immediately
 * and refresh room counters so live cameras & rosters reflect moderation in real time.
 */
async function ejectUserFromCurrentRoom(targetUid: string) {
  try {
    const profSnap = await getDoc(doc(db, 'profiles', targetUid));
    const activeRoomId = profSnap.exists()
      ? String(profSnap.data().currentRoomId || '')
      : '';
    if (!activeRoomId) return;
    try {
      await deleteDoc(doc(db, 'rooms', activeRoomId, 'members', targetUid));
    } catch {
      // Member doc may already be removed
    }
    try {
      await syncRoomCounts(activeRoomId);
    } catch {
      // Non-fatal
    }
    if (isSimulatedBotUid(targetUid)) {
      await notifyServerClearBots(activeRoomId, [targetUid]);
    }
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Owner / Super Admin user management helpers
 */
export async function setPlatformUserAdmin(
  targetUid: string,
  makeAdmin: boolean,
  ownerUid: string
) {
  const adminRef = doc(db, 'admins', targetUid);
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    if (makeAdmin) {
      await setDoc(adminRef, {
        uid: targetUid,
        grantedBy: ownerUid,
        createdAt: serverTimestamp(),
      });
      await updateDoc(profileRef, {
        platformRole: 'admin',
        isVip: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(adminRef);
      await updateDoc(profileRef, {
        platformRole: 'member',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function setPlatformUserBanned(
  targetUid: string,
  banned: boolean
) {
  if (!banned) {
    await liftServerBan(targetUid);
    return;
  }
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    await ejectUserFromCurrentRoom(targetUid);
    await updateDoc(profileRef, {
      isBanned: true,
      banType: 'permanent',
      banReason: 'Banned by platform administrator',
      banExpiresAt: 0,
      currentRoomId: '',
      currentRoomTitle: '',
      updatedAt: serverTimestamp(),
    });
    await notifyServerSessionRevocation(
      targetUid,
      'permanent',
      'Banned by platform administrator',
      0
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Instant Account Lock / Freeze (قفل الحساب / فتح الحساب)
 */
export async function setPlatformUserLocked(
  targetUid: string,
  locked: boolean
) {
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    if (locked) {
      await ejectUserFromCurrentRoom(targetUid);
    }
    await updateDoc(profileRef, {
      isLocked: locked,
      ...(locked ? { currentRoomId: '', currentRoomTitle: '' } : {}),
      updatedAt: serverTimestamp(),
    });
    if (locked) {
      await notifyServerSessionRevocation(
        targetUid,
        'locked',
        'Account locked/frozen by platform administrator',
        0
      );
    } else {
      await notifyServerSessionRestore(targetUid);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Server-Side Ban & Moderation Enforcement (Temporary / Permanent / Server Ban)
 * Writes /server_bans/{uid}, updates /profiles/{uid}, and immediately revokes live WebSocket sessions.
 */
export async function enforceServerBan(params: {
  targetUid: string;
  targetNickname: string;
  banType: Exclude<BanType, 'none'>;
  reason: string;
  durationHours?: number;
  bannedByUid: string;
  bannedByName: string;
}) {
  const {
    targetUid,
    targetNickname,
    banType,
    reason,
    durationHours = 24,
    bannedByUid,
    bannedByName,
  } = params;

  const cleanReason = clampString(
    reason.trim() || 'Violation of TalkStage community guidelines',
    200
  );
  const expiresAt =
    banType === 'temporary'
      ? Date.now() + Math.max(1, durationHours) * 60 * 60 * 1000
      : 0;

  const serverBanRef = doc(db, 'server_bans', targetUid);
  const profileRef = doc(db, 'profiles', targetUid);

  try {
    const existingSnap = await getDoc(serverBanRef);
    if (existingSnap.exists()) {
      await updateDoc(serverBanRef, {
        banType,
        reason: cleanReason,
        expiresAt,
        bannedBy: bannedByUid,
        bannedByName: clampString(bannedByName, 32),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(serverBanRef, {
        uid: targetUid,
        nickname: clampString(targetNickname, 32),
        banType,
        reason: cleanReason,
        expiresAt,
        bannedBy: bannedByUid,
        bannedByName: clampString(bannedByName, 32),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await ejectUserFromCurrentRoom(targetUid);

    await updateDoc(profileRef, {
      isBanned: true,
      banType,
      banReason: cleanReason,
      banExpiresAt: expiresAt,
      currentRoomId: '',
      currentRoomTitle: '',
      updatedAt: serverTimestamp(),
    });

    await notifyServerSessionRevocation(targetUid, banType, cleanReason, expiresAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `server_bans/${targetUid}`);
  }
}

/**
 * Lift Server Ban / Suspension and restore access in Firestore & Socket Server
 */
export async function liftServerBan(targetUid: string) {
  const serverBanRef = doc(db, 'server_bans', targetUid);
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    try {
      await deleteDoc(serverBanRef);
    } catch {
      // May not have an active server_bans record
    }
    await updateDoc(profileRef, {
      isBanned: false,
      banType: 'none',
      banReason: '',
      banExpiresAt: 0,
      updatedAt: serverTimestamp(),
    });
    await notifyServerSessionRestore(targetUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

export async function setPlatformUserVip(targetUid: string, isVip: boolean) {
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    await updateDoc(profileRef, {
      isVip,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Admin-Enforced Profile & Nickname Lock Control (تثبيت النيك نيم والبيانات).
 * When locked, Firestore security rules & client UI strictly prevent the user
 * from changing their nickname, avatar, or nickname colors until unlocked by administration.
 */
export async function setPlatformUserProfileLocked(
  targetUid: string,
  profileLocked: boolean
) {
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    await updateDoc(profileRef, {
      profileLocked,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Admin Direct Nickname Override & Permanent Lock.
 * Overrides the user's Stage Nickname in Firestore, locks profile edits permanently
 * until unlocked by administration, and propagates immediately to their active live room if inside one.
 */
export async function adminOverrideUserProfile(
  targetUid: string,
  opts: {
    nickname: string;
    lockProfile?: boolean;
    currentRoomId?: string;
  }
) {
  const cleanNick = clampString(opts.nickname.trim(), 32);
  // Staff may assign 1-3 character names (members need 4+); every name stays unique.
  if (cleanNick.length < 1 || /[\s@]/.test(cleanNick)) {
    throw new Error('Nickname cannot be empty or contain spaces or "@".');
  }
  const nextInitials = computeInitials(cleanNick);
  const lockProfile = opts.lockProfile ?? true;
  const profileRef = doc(db, 'profiles', targetUid);

  try {
    const batch = writeBatch(db);
    const targetSnap = await getDoc(profileRef);
    const oldNick = targetSnap.exists()
      ? String(targetSnap.data().nickname || '')
      : '';
    const newKey = nicknameKey(cleanNick);
    const oldKey = nicknameKey(oldNick);
    if (newKey !== oldKey) {
      const takenSnap = await getDoc(doc(db, 'nicknames', newKey));
      if (takenSnap.exists() && takenSnap.data().uid !== targetUid) {
        throw new Error('That nickname is already taken.');
      }
      if (oldKey) {
        const oldSnap = await getDoc(doc(db, 'nicknames', oldKey));
        if (oldSnap.exists() && oldSnap.data().uid === targetUid) {
          batch.delete(doc(db, 'nicknames', oldKey));
        }
      }
      if (!takenSnap.exists()) {
        batch.set(doc(db, 'nicknames', newKey), {
          uid: targetUid,
          nickname: cleanNick,
          createdAt: serverTimestamp(),
        });
      }
    }
    batch.update(profileRef, {
      nickname: cleanNick,
      initials: nextInitials,
      profileLocked: lockProfile,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (opts.currentRoomId) {
      try {
        const memberRef = doc(
          db,
          'rooms',
          opts.currentRoomId,
          'members',
          targetUid
        );
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          await updateDoc(memberRef, {
            nickname: cleanNick,
            initials: nextInitials,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // User may have already left the room
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('That nickname')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

export async function adjustUserCredits(
  targetUid: string,
  currentCredits: number,
  delta: number
): Promise<number> {
  const nextCredits = Math.min(
    1000000,
    Math.max(0, Math.round(currentCredits + delta))
  );
  const profileRef = doc(db, 'profiles', targetUid);
  try {
    await updateDoc(profileRef, {
      credits: nextCredits,
      updatedAt: serverTimestamp(),
    });
    return nextCredits;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Decoupled Colorization Helper: Admin assignment of solid color & nickname gradient
 */
export async function assignUserNickCustomization(
  targetUid: string,
  opts: {
    nickColor?: NickColorKey;
    nickGradient?: NickGradientId;
    existingUnlocked?: NickGradientId[];
  }
) {
  const profileRef = doc(db, 'profiles', targetUid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (opts.nickColor) payload.nickColor = opts.nickColor;
  if (opts.nickGradient) {
    payload.nickGradient = opts.nickGradient;
    if (opts.nickGradient !== 'none') {
      payload.unlockedNickGradients = Array.from(
        new Set([...(opts.existingUnlocked || []), opts.nickGradient])
      ).slice(0, 20);
    }
  }
  try {
    await updateDoc(profileRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${targetUid}`);
  }
}

/**
 * Decoupled Room Colorization Helper: Apply Room Name Gradient & Stage Background Theme
 */
export async function updateRoomCustomization(
  roomId: string,
  opts: {
    titleGradient?: RoomTitleGradientId;
    roomTheme?: RoomThemeId;
  }
) {
  const roomRef = doc(db, 'rooms', roomId);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (opts.titleGradient) payload.titleGradient = opts.titleGradient;
  if (opts.roomTheme) payload.roomTheme = opts.roomTheme;

  try {
    await updateDoc(roomRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export async function setRoomFeatured(roomId: string, isFeatured: boolean) {
  const roomRef = doc(db, 'rooms', roomId);
  try {
    await updateDoc(roomRef, {
      isFeatured,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export const QA_TEST_ACCOUNT_UIDS = {
  headAdmin: 'qa-head-admin',
  vipMember: 'qa-vip-member',
  bannedUser: 'qa-banned-user',
} as const;

interface QASeedSpec {
  uid: string;
  nickname: string;
  realName: string;
  initials: string;
  email: string;
  platformRole: 'admin' | 'member';
  nickColor: NickColorKey;
  nickGradient: NickGradientId;
  unlockedNickGradients: NickGradientId[];
  isVip: boolean;
  credits: number;
  status: 'Online' | 'Away' | 'Invisible';
  isBanned: boolean;
  isLocked: boolean;
  profileLocked: boolean;
  banType: BanType;
  banReason: string;
  banExpiresAt: number;
}

const QA_SEED_SPECS: QASeedSpec[] = [
  {
    uid: QA_TEST_ACCOUNT_UIDS.headAdmin,
    nickname: 'Mahmoud Admin',
    realName: 'Mahmoud El-Sayed',
    initials: 'MA',
    email: 'mahmoud.admin@talkstage.qa',
    platformRole: 'admin',
    nickColor: 'rose',
    nickGradient: 'crimson-ember',
    unlockedNickGradients: ['crimson-ember'],
    isVip: true,
    credits: 15000,
    status: 'Online',
    isBanned: false,
    isLocked: false,
    profileLocked: false,
    banType: 'none',
    banReason: '',
    banExpiresAt: 0,
  },
  {
    uid: QA_TEST_ACCOUNT_UIDS.vipMember,
    nickname: 'Geo',
    realName: 'Karim Hassan',
    initials: 'GE',
    email: 'karim.vip@talkstage.qa',
    platformRole: 'member',
    nickColor: 'sky',
    nickGradient: 'ocean-aurora',
    unlockedNickGradients: ['ocean-aurora'],
    isVip: true,
    credits: 8500,
    status: 'Online',
    isBanned: false,
    isLocked: false,
    profileLocked: false,
    banType: 'none',
    banReason: '',
    banExpiresAt: 0,
  },
  {
    uid: QA_TEST_ACCOUNT_UIDS.bannedUser,
    nickname: 'Test Banned User',
    realName: 'Tarek Mansour',
    initials: 'TB',
    email: 'banned.test@talkstage.qa',
    platformRole: 'member',
    nickColor: 'slate',
    nickGradient: 'none',
    unlockedNickGradients: [],
    isVip: false,
    credits: 500,
    status: 'Invisible',
    isBanned: true,
    isLocked: true,
    profileLocked: true,
    banType: 'server',
    banReason: 'QA Server Ban verification — active session revoked',
    banExpiresAt: 0,
  },
];

/**
 * Automatically seeds (or resets) all 4 pre-registered QA accounts in Firestore when signed in
 * as the Platform Owner (Owner + Head Admin + VIP Member + Banned/Locked Test) so Global Lookup,
 * Nickname-First privacy masking, Profile Lock, Server Ban, Balance Updates, and Unban are 100% live.
 */
export async function seedQATestAccounts(
  ownerUid: string,
  ownerNickname: string,
  options: { forceReset?: boolean; ownerEmail?: string; ownerRealName?: string } = {}
): Promise<number> {
  const { forceReset = false, ownerEmail, ownerRealName } = options;
  let seededCount = 0;

  // Ensure Platform Owner's own profile & private PII doc are 100% synced in Firestore
  if (ownerUid) {
    try {
      const ownerProfileRef = doc(db, 'profiles', ownerUid);
      const ownerSnap = await getDoc(ownerProfileRef);
      if (ownerSnap.exists()) {
        const d = ownerSnap.data();
        if (d.platformRole !== 'owner' || !d.isVip) {
          await updateDoc(ownerProfileRef, {
            platformRole: 'owner',
            isVip: true,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (ownerEmail) {
        const ownerPrivRef = doc(db, 'users_private', ownerUid);
        const ownerPrivSnap = await getDoc(ownerPrivRef);
        const cleanOwnerEmail = clampString(ownerEmail.toLowerCase(), 254);
        const cleanOwnerRealName = clampString(
          (ownerRealName || 'Yousef Abdo').trim(),
          80
        );
        if (!ownerPrivSnap.exists()) {
          await setDoc(ownerPrivRef, {
            uid: ownerUid,
            email: cleanOwnerEmail,
            realName: cleanOwnerRealName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (
          ownerPrivSnap.data().email !== cleanOwnerEmail ||
          !ownerPrivSnap.data().realName
        ) {
          await updateDoc(ownerPrivRef, {
            email: cleanOwnerEmail,
            realName: ownerPrivSnap.data().realName || cleanOwnerRealName,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${ownerUid}`);
    }
  }

  for (const spec of QA_SEED_SPECS) {
    const profileRef = doc(db, 'profiles', spec.uid);
    const privateRef = doc(db, 'users_private', spec.uid);
    const adminRef = doc(db, 'admins', spec.uid);
    const banRef = doc(db, 'server_bans', spec.uid);

    try {
      const profileSnap = await getDoc(profileRef);
      if (!profileSnap.exists()) {
        await setDoc(profileRef, {
          uid: spec.uid,
          nickname: spec.nickname,
          initials: spec.initials,
          avatarUrl: '',
          nickColor: spec.nickColor,
          nickGradient: spec.nickGradient,
          unlockedNickGradients: spec.unlockedNickGradients,
          unlockedRoomThemes: [],
          isVip: spec.isVip,
          credits: spec.credits,
          status: spec.status,
          platformRole: spec.platformRole,
          isBanned: spec.isBanned,
          isLocked: spec.isLocked,
          profileLocked: spec.profileLocked,
          banType: spec.banType,
          banReason: spec.banReason,
          banExpiresAt: spec.banExpiresAt,
          currentRoomId: '',
          currentRoomTitle: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        seededCount += 1;
      } else if (forceReset) {
        await updateDoc(profileRef, {
          nickname: spec.nickname,
          initials: spec.initials,
          status: spec.status,
          platformRole: spec.platformRole,
          nickColor: spec.nickColor,
          nickGradient: spec.nickGradient,
          unlockedNickGradients: spec.unlockedNickGradients,
          isVip: spec.isVip,
          credits: spec.credits,
          isBanned: spec.isBanned,
          isLocked: spec.isLocked,
          profileLocked: spec.profileLocked,
          banType: spec.banType,
          banReason: spec.banReason,
          banExpiresAt: spec.banExpiresAt,
          updatedAt: serverTimestamp(),
        });
        seededCount += 1;
      }

      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: spec.uid,
          email: spec.email,
          realName: spec.realName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (forceReset || !privateSnap.data().realName) {
        await updateDoc(privateRef, {
          email: spec.email,
          realName: spec.realName,
          updatedAt: serverTimestamp(),
        });
      }

      if (spec.platformRole === 'admin') {
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: spec.uid,
            grantedBy: ownerUid,
            createdAt: serverTimestamp(),
          });
        }
      } else if (forceReset) {
        try {
          await deleteDoc(adminRef);
        } catch {
          // Not an admin
        }
      }

      if (spec.isBanned) {
        const banSnap = await getDoc(banRef);
        if (!banSnap.exists()) {
          await setDoc(banRef, {
            uid: spec.uid,
            nickname: spec.nickname,
            banType: spec.banType,
            reason: spec.banReason,
            expiresAt: spec.banExpiresAt,
            bannedBy: ownerUid,
            bannedByName: clampString(ownerNickname, 32),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (forceReset) {
          await updateDoc(banRef, {
            banType: spec.banType,
            reason: spec.banReason,
            expiresAt: spec.banExpiresAt,
            bannedBy: ownerUid,
            bannedByName: clampString(ownerNickname, 32),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (forceReset) {
        try {
          await deleteDoc(banRef);
        } catch {
          // Not banned
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${spec.uid}`);
    }
  }

  return seededCount;
}

/**
 * Scalable direct Firestore lookup by exact UID or exact email for millions-of-users Admin Search.
 * Uses direct document get() for UID or indexed equality query on /users_private for email.
 */
export async function lookupUserByUidOrEmail(
  rawQuery: string
): Promise<UserProfile | null> {
  const q = rawQuery.trim();
  if (!q) return null;

  const mapProfileDoc = (
    uid: string,
    data: Record<string, unknown>,
    email = '',
    realName = ''
  ): UserProfile => ({
    uid: (typeof data.uid === 'string' && data.uid) || uid,
    nickname: (typeof data.nickname === 'string' && data.nickname) || 'Member',
    initials: (typeof data.initials === 'string' && data.initials) || 'MB',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
    nickColor: (data.nickColor as NickColorKey) || 'sky',
    nickGradient: (data.nickGradient as NickGradientId) || 'none',
    unlockedNickGradients: Array.isArray(data.unlockedNickGradients)
      ? (data.unlockedNickGradients as NickGradientId[])
      : [],
    unlockedRoomThemes: Array.isArray(data.unlockedRoomThemes)
      ? (data.unlockedRoomThemes as RoomThemeId[])
      : [],
    isVip: Boolean(data.isVip),
    credits: typeof data.credits === 'number' ? data.credits : 0,
    status:
      data.status === 'Away' || data.status === 'Invisible'
        ? data.status
        : 'Online',
    platformRole:
      data.platformRole === 'owner' || data.platformRole === 'admin'
        ? data.platformRole
        : 'member',
    isBanned: Boolean(data.isBanned),
    isLocked: Boolean(data.isLocked),
    profileLocked: Boolean(data.profileLocked),
    banType: (data.banType as BanType) || 'none',
    banReason: typeof data.banReason === 'string' ? data.banReason : '',
    banExpiresAt: typeof data.banExpiresAt === 'number' ? data.banExpiresAt : 0,
    currentRoomId:
      typeof data.currentRoomId === 'string' ? data.currentRoomId : '',
    currentRoomTitle:
      typeof data.currentRoomTitle === 'string' ? data.currentRoomTitle : '',
    email,
    realName,
  });

  try {
    // 1. Exact Email lookup via /users_private
    if (q.includes('@')) {
      const normalizedEmail = q.toLowerCase();
      const privSnap = await getDocs(
        query(
          collection(db, 'users_private'),
          where('email', '==', normalizedEmail),
          limit(1)
        )
      );
      if (!privSnap.empty) {
        const privDoc = privSnap.docs[0];
        const privData = privDoc.data();
        const uid = (privData.uid as string) || privDoc.id;
        const realName =
          typeof privData.realName === 'string' ? privData.realName : '';
        const profSnap = await getDoc(doc(db, 'profiles', uid));
        if (profSnap.exists()) {
          return mapProfileDoc(
            uid,
            profSnap.data() as Record<string, unknown>,
            normalizedEmail,
            realName
          );
        }
      }
      return null;
    }

    // 2. Direct UID lookup via /profiles/{uid} (only valid Firestore ID pattern)
    if (/^[a-zA-Z0-9_-]{3,128}$/.test(q)) {
      const profSnap = await getDoc(doc(db, 'profiles', q));
      if (profSnap.exists()) {
        let email = '';
        let realName = '';
        try {
          const privSnap = await getDoc(doc(db, 'users_private', q));
          if (privSnap.exists()) {
            const pData = privSnap.data();
            if (typeof pData.email === 'string') email = pData.email;
            if (typeof pData.realName === 'string') realName = pData.realName;
          }
        } catch {
          // Private info optional if missing
        }
        return mapProfileDoc(
          q,
          profSnap.data() as Record<string, unknown>,
          email,
          realName
        );
      }
    }

    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${q}`);
  }
}

// =============================================================================
// Room Bot Simulator (Admin QA & Stress-Testing Tool)
// =============================================================================

export function isSimulatedBotUid(uid: string): boolean {
  return typeof uid === 'string' && uid.startsWith('bot_sim_');
}

const BOT_NICKNAME_POOL = [
  'Noor_Live',
  'Tariq_Beats',
  'Layla_Sky',
  'Omar_Stage',
  'Mona_Vibes',
  'Karim_Voice',
  'Huda_Cairo',
  'Ziad_Pulse',
  'Rami_Mic',
  'Yara_Star',
  'Sami_Echo',
  'Lina_Night',
  'Fares_VIP',
  'Dina_Wave',
  'Rayan_DJ',
  'Salma_Tone',
  'Tamer_Club',
  'Nadia_Gold',
  'Hadi_Lounge',
  'Maya_Beats',
];

const BOT_COLOR_POOL: NickColorKey[] = [
  'sky',
  'emerald',
  'amber',
  'rose',
  'violet',
  'teal',
  'coral',
  'gold',
];

const BOT_GRADIENT_POOL: NickGradientId[] = [
  'none',
  'none',
  'ocean-aurora',
  'royal-gold',
  'emerald-jade',
  'amethyst-pulse',
  'sunset-copper',
  'rose-velvet',
];

const BOT_CHAT_LINES = [
  'Great energy on the stage right now! 🎙️',
  'مساء النور يا جماعة، صوت المايك واضح وممتاز 🔥',
  'Who is up next on the mic queue?',
  'أحلى غرفة على TalkStage اليوم ✨👏',
  'Crystal clear audio and video stream!',
  'تحياتي للجميع في الغرفة، مستمتعين بالجو 🎵',
  'Just joined the room, awesome topic!',
  'ما شاء الله تفاعل رائع، بالتوفيق للمتحدث 🙌',
  'Drop a raised hand if you want to hop on the mic next!',
  'أهلاً بالجميع — الكاميرات شغالة بسلاسة عالية 🌟',
  'Loving the stage vibes tonight 🎸',
  'تسلم الأيادي يا إدارة الغرفة 👏',
];

async function syncRoomCounts(roomId: string) {
  const membersSnap = await getDocs(
    query(
      collection(db, 'rooms', roomId, 'members'),
      where('roomId', '==', roomId)
    )
  );
  const totalUsers = membersSnap.size;
  const totalCams = membersSnap.docs.filter((d) => d.data().hasCamera).length;
  await updateDoc(doc(db, 'rooms', roomId), {
    activeUsersCount: totalUsers,
    activeCamerasCount: totalCams,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Spawn N simulated active users (bot_sim_*) persisted across Firestore
 * (/profiles, /users_private, /rooms/{roomId}/members) AND broadcasted via the
 * real-time Node/WebSocket server so they immediately appear in the live room
 * member list, stage cameras, chat stream, AND Admin Dashboard.
 */
export async function spawnRoomBots(
  roomId: string,
  roomTitle: string,
  category: RoomCategoryValue,
  count: number,
  includeCameras: boolean
): Promise<RoomMember[]> {
  const clampedCount = Math.min(Math.max(1, Math.floor(count)), 12);
  const camPool = STAGE_CAM_BY_CATEGORY[category] || [];
  const shuffledNicks = [...BOT_NICKNAME_POOL].sort(() => Math.random() - 0.5);
  const spawned: RoomMember[] = [];
  const batchSeed = Date.now();
  const cleanRoomTitle = clampString(roomTitle || 'Live Stage', 80);

  for (let i = 0; i < clampedCount; i++) {
    const botUid = sanitizeId(
      `bot_sim_${batchSeed}_${i}_${Math.random().toString(36).slice(2, 5)}`
    );
    const baseNick = shuffledNicks[i % shuffledNicks.length];
    const nickname = clampString(
      `${baseNick}${Math.floor(10 + Math.random() * 89)}`,
      32
    );
    const initials = computeInitials(nickname);
    const nickColor =
      BOT_COLOR_POOL[Math.floor(Math.random() * BOT_COLOR_POOL.length)];
    const nickGradient =
      BOT_GRADIENT_POOL[Math.floor(Math.random() * BOT_GRADIENT_POOL.length)];
    const hasCamera = includeCameras && i < 6;
    const isHandRaised = i % 3 === 0;
    const handRaisedAt = isHandRaised ? Date.now() + i * 250 : 0;
    const isVip = i % 4 === 0;
    const camImage =
      hasCamera && camPool.length > 0 ? camPool[i % camPool.length] : '';
    const botCredits = isVip ? 5200 : 2450;

    try {
      // 1. Public masked profile (/profiles/{botUid}) — appears in Admin Dashboard & Pals
      await setDoc(doc(db, 'profiles', botUid), {
        uid: botUid,
        nickname,
        initials,
        avatarUrl: '',
        nickColor,
        nickGradient,
        unlockedNickGradients: nickGradient !== 'none' ? [nickGradient] : [],
        unlockedRoomThemes: [],
        isVip,
        credits: botCredits,
        status: 'Online',
        platformRole: 'member',
        isBanned: false,
        isLocked: false,
        profileLocked: true,
        banType: 'none',
        banReason: '',
        banExpiresAt: 0,
        currentRoomId: roomId,
        currentRoomTitle: cleanRoomTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 2. Private Admin-only identity record (/users_private/{botUid}) — strictly hidden from public UI
      await setDoc(doc(db, 'users_private', botUid), {
        uid: botUid,
        email: clampString(`${botUid}@sim.talkstage.local`, 254),
        realName: clampString(`Simulated Bot (${nickname})`, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 3. Live room member presence (/rooms/{roomId}/members/{botUid})
      await setDoc(doc(db, 'rooms', roomId, 'members', botUid), {
        uid: botUid,
        roomId,
        nickname,
        initials,
        avatarUrl: '',
        role: 'member',
        nickColor,
        nickGradient,
        isVip,
        hasCamera,
        isHandRaised,
        handRaisedAt,
        isMuted: false,
        camImage,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      spawned.push({
        id: botUid,
        uid: botUid,
        roomId,
        nickname,
        initials,
        avatarUrl: '',
        role: 'member',
        nickColor,
        nickGradient,
        isVip,
        hasCamera,
        isHandRaised,
        handRaisedAt,
        isMuted: false,
        camImage,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `rooms/${roomId}/members/${botUid}`
      );
    }
  }

  try {
    await syncRoomCounts(roomId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }

  if (spawned.length > 0) {
    await notifyServerSyncBots(roomId, spawned);
  }

  return spawned;
}

/**
 * Send 1 or more simulated chat messages from active bot_sim_* members in the room
 * and pulse live speaking indicators over the real-time WebSocket server.
 */
export async function sendBotChatWave(
  roomId: string,
  bots: RoomMember[],
  messageCount = 2
): Promise<number> {
  const activeBots = bots.filter((b) => isSimulatedBotUid(b.uid) && !b.isMuted);
  if (activeBots.length === 0) return 0;

  const total = Math.min(Math.max(1, messageCount), activeBots.length, 5);
  const pickedBots = [...activeBots]
    .sort(() => Math.random() - 0.5)
    .slice(0, total);
  let sent = 0;

  for (const bot of pickedBots) {
    const msgId = sanitizeId(
      `botmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    );
    const text =
      BOT_CHAT_LINES[Math.floor(Math.random() * BOT_CHAT_LINES.length)];
    try {
      await setDoc(doc(db, 'rooms', roomId, 'messages', msgId), {
        id: msgId,
        roomId,
        type: 'message',
        senderId: bot.uid,
        senderName: clampString(bot.nickname, 32),
        senderRole: bot.role,
        senderColor: bot.nickColor,
        senderGradient: bot.nickGradient || 'none',
        isVip: Boolean(bot.isVip),
        text: clampString(text, 500),
        textColor: '',
        isBold: false,
        isItalic: false,
        giftName: '',
        giftRecipientName: '',
        giftCredits: 0,
        giftIcon: '',
        whisperToUid: '',
        whisperToName: '',
        createdAt: serverTimestamp(),
      });
      sent += 1;

      // Trigger a brief live speaking equalizer pulse over WebSocket
      void notifyServerBotSpeaking(roomId, bot.uid, true);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          void notifyServerBotSpeaking(roomId, bot.uid, false);
        }, 2600);
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `rooms/${roomId}/messages/${msgId}`
      );
    }
  }

  return sent;
}

/**
 * Remove all simulated bots (bot_sim_*) from a room, clean up their persisted
 * Firestore profile/private records, refresh room counts, and notify WebSockets.
 */
export async function clearRoomBots(roomId: string): Promise<number> {
  const membersSnap = await getDocs(
    query(
      collection(db, 'rooms', roomId, 'members'),
      where('roomId', '==', roomId)
    )
  );
  const botDocs = membersSnap.docs.filter((d) => isSimulatedBotUid(d.id));
  const removedUids: string[] = [];

  for (const botDoc of botDocs) {
    const botUid = botDoc.id;
    removedUids.push(botUid);
    try {
      await deleteDoc(doc(db, 'rooms', roomId, 'members', botUid));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `rooms/${roomId}/members/${botUid}`
      );
    }
    try {
      await deleteDoc(doc(db, 'profiles', botUid));
    } catch {
      // Profile may already be cleaned up
    }
    try {
      await deleteDoc(doc(db, 'users_private', botUid));
    } catch {
      // Private doc may already be cleaned up
    }
    try {
      await deleteDoc(doc(db, 'server_bans', botUid));
    } catch {
      // Optional ban record
    }
  }

  try {
    await syncRoomCounts(roomId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }

  await notifyServerClearBots(roomId, removedUids);

  return botDocs.length;
}

// =============================================================================
// System Tag Broadcasting (/system_broadcasts/{broadcastId})
// =============================================================================

/**
 * Real-time subscription to Platform Owner System Tags, Global Alerts, and Room Notices.
 */
export function useLiveSystemBroadcasts(
  enabled: boolean,
  isPlatformOwner: boolean
): SystemBroadcast[] {
  const [broadcasts, setBroadcasts] = useState<SystemBroadcast[]>([]);

  useEffect(() => {
    if (!enabled) {
      setBroadcasts([]);
      return;
    }

    const q = isPlatformOwner
      ? collection(db, 'system_broadcasts')
      : query(
          collection(db, 'system_broadcasts'),
          where('isActive', '==', true)
        );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: SystemBroadcast[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            const createdAtMs = getTimestampMillis(data.createdAt);
            return {
              id: data.id || d.id,
              scope: (data.scope === 'room' ? 'room' : 'global') as
                | 'global'
                | 'room',
              targetRoomId:
                typeof data.targetRoomId === 'string' ? data.targetRoomId : '',
              tagLabel:
                typeof data.tagLabel === 'string' && data.tagLabel
                  ? data.tagLabel
                  : 'SYSTEM',
              tagColor: (data.tagColor as SystemTagColor) || 'gold',
              message: typeof data.message === 'string' ? data.message : '',
              isActive: Boolean(data.isActive),
              sentBy: typeof data.sentBy === 'string' ? data.sentBy : '',
              sentByName:
                typeof data.sentByName === 'string'
                  ? data.sentByName
                  : 'Platform Owner',
              createdAtMs,
              timestamp: formatTimestamp(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setBroadcasts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'system_broadcasts');
      }
    );

    return () => unsub();
  }, [enabled, isPlatformOwner]);

  return broadcasts;
}

/**
 * Broadcast a new custom colored System Tag globally or to a specific room (Platform Owner only).
 */
export async function sendSystemBroadcast(payload: {
  scope: 'global' | 'room';
  targetRoomId?: string;
  tagLabel: string;
  tagColor: SystemTagColor;
  message: string;
  sentByUid: string;
  sentByName: string;
}): Promise<string> {
  const broadcastId = sanitizeId(
    `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `system_broadcasts/${broadcastId}`;
  const cleanTag = clampString(payload.tagLabel.trim() || 'SYSTEM TAG', 32);
  const cleanMsg = clampString(payload.message.trim(), 300);
  const scope = payload.scope === 'room' && payload.targetRoomId ? 'room' : 'global';
  const targetRoomId =
    scope === 'room' ? sanitizeId(payload.targetRoomId || '') : '';

  try {
    await setDoc(doc(db, 'system_broadcasts', broadcastId), {
      id: broadcastId,
      scope,
      targetRoomId,
      tagLabel: cleanTag,
      tagColor: payload.tagColor,
      message: cleanMsg,
      isActive: true,
      sentBy: payload.sentByUid,
      sentByName: clampString(payload.sentByName, 32),
      createdAt: serverTimestamp(),
    });
    return broadcastId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleSystemBroadcastActive(
  broadcastId: string,
  isActive: boolean
): Promise<void> {
  const path = `system_broadcasts/${broadcastId}`;
  try {
    await updateDoc(doc(db, 'system_broadcasts', broadcastId), {
      isActive,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSystemBroadcast(
  broadcastId: string
): Promise<void> {
  const path = `system_broadcasts/${broadcastId}`;
  try {
    await deleteDoc(doc(db, 'system_broadcasts', broadcastId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
