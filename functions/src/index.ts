import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { AccessToken } from "livekit-server-sdk";

initializeApp();
const db = getFirestore("ai-studio-talkstage-71dc8842-3481-45af-99aa-b7defafca04c");

const LIVEKIT_URL = defineSecret("LIVEKIT_URL"); // e.g. wss://your-project.livekit.cloud
const LIVEKIT_API_KEY = defineSecret("LIVEKIT_API_KEY");
const LIVEKIT_API_SECRET = defineSecret("LIVEKIT_API_SECRET");

/**
 * getLiveKitToken({ roomId }) -> { token, url, canPublish }
 * Only members of the room who are not banned get a token. Moderator-muted members
 * join as listeners (subscribe only). The token is valid for 2 hours.
 */
export const getLiveKitToken = onCall(
  { secrets: [LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET] },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
    if (request.auth?.token.email_verified !== true) {
      throw new HttpsError("permission-denied", "Verify your email first.");
    }

    const roomId = request.data?.roomId;
    if (typeof roomId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(roomId)) {
      throw new HttpsError("invalid-argument", "Invalid roomId.");
    }

    const [room, member, roomBan, serverBan, profile] = await Promise.all([
      db.doc(`rooms/${roomId}`).get(),
      db.doc(`rooms/${roomId}/members/${uid}`).get(),
      db.doc(`rooms/${roomId}/bans/${uid}`).get(),
      db.doc(`server_bans/${uid}`).get(),
      db.doc(`profiles/${uid}`).get(),
    ]);

    if (!room.exists) throw new HttpsError("not-found", "Room not found.");
    if (!member.exists) throw new HttpsError("permission-denied", "Join the room first.");
    if (roomBan.exists || serverBan.exists || profile.get("isBanned") === true) {
      throw new HttpsError("permission-denied", "You are banned.");
    }

    const canPublish = member.get("isMuted") !== true && member.get("restrictVoice") !== true;
    const name = String(profile.get("nickname") ?? member.get("nickname") ?? uid).slice(0, 40);

    const at = new AccessToken(LIVEKIT_API_KEY.value(), LIVEKIT_API_SECRET.value(), {
      identity: uid,
      name,
      ttl: "2h",
    });
    at.addGrant({
      room: roomId,
      roomJoin: true,
      canSubscribe: true,
      canPublish,
      canPublishData: false,
    });

    return { token: await at.toJwt(), url: LIVEKIT_URL.value(), canPublish };
  }
);
