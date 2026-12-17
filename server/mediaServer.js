/**
 * TalkStage SFU Media Server Coordinator (server/mediaServer.js)
 * Manages room-scoped media routers, WebRTC RTP codec capabilities,
 * and up to 8 simultaneous webcam/audio producers per room.
 * Designed as a clean drop-in bridge for mediasoup / LiveKit SFU workers.
 */

const MAX_VIDEO_PRODUCERS_PER_ROOM = 8;

export const DEFAULT_RTP_CAPABILITIES = {
  codecs: [
    {
      kind: 'audio',
      mimeType: 'audio/opus',
      clockRate: 48000,
      channels: 2,
    },
    {
      kind: 'video',
      mimeType: 'video/VP8',
      clockRate: 90000,
    },
    {
      kind: 'video',
      mimeType: 'video/H264',
      clockRate: 90000,
    },
  ],
};

class TalkStageMediaServer {
  constructor() {
    /** @type {Map<string, { roomId: string, createdAt: number, producers: Map<string, object> }>} */
    this.routers = new Map();
  }

  getOrCreateRouter(roomId) {
    if (!this.routers.has(roomId)) {
      this.routers.set(roomId, {
        roomId,
        createdAt: Date.now(),
        producers: new Map(),
      });
    }
    return this.routers.get(roomId);
  }

  /**
   * Register or update a participant's camera/audio producer on the room router.
   */
  upsertProducer(roomId, producer) {
    const router = this.getOrCreateRouter(roomId);
    const key = `${producer.uid}:${producer.kind}`;

    if (
      producer.kind === 'video' &&
      !router.producers.has(key) &&
      this.getVideoProducerCount(roomId) >= MAX_VIDEO_PRODUCERS_PER_ROOM
    ) {
      return {
        ok: false,
        reason: `Stage camera limit reached (${MAX_VIDEO_PRODUCERS_PER_ROOM} active video streams).`,
      };
    }

    const record = {
      producerId: key,
      uid: producer.uid,
      nickname: producer.nickname || 'Member',
      kind: producer.kind, // 'video' | 'audio'
      paused: Boolean(producer.paused),
      mutedByMod: Boolean(producer.mutedByMod),
      updatedAt: Date.now(),
    };

    router.producers.set(key, record);
    return { ok: true, producer: record };
  }

  removeProducer(roomId, uid, kind) {
    const router = this.routers.get(roomId);
    if (!router) return;
    if (kind) {
      router.producers.delete(`${uid}:${kind}`);
    } else {
      router.producers.delete(`${uid}:video`);
      router.producers.delete(`${uid}:audio`);
    }
    if (router.producers.size === 0) {
      this.routers.delete(roomId);
    }
  }

  setModerationMute(roomId, uid, muted) {
    const router = this.routers.get(roomId);
    if (!router) return null;
    const audioKey = `${uid}:audio`;
    const existing = router.producers.get(audioKey);
    if (existing) {
      existing.mutedByMod = Boolean(muted);
      existing.paused = Boolean(muted);
      existing.updatedAt = Date.now();
      return existing;
    }
    return null;
  }

  getVideoProducerCount(roomId) {
    const router = this.routers.get(roomId);
    if (!router) return 0;
    let count = 0;
    for (const p of router.producers.values()) {
      if (p.kind === 'video' && !p.paused) count += 1;
    }
    return count;
  }

  getRoomMediaState(roomId) {
    const router = this.routers.get(roomId);
    return {
      roomId,
      maxVideoProducers: MAX_VIDEO_PRODUCERS_PER_ROOM,
      rtpCapabilities: DEFAULT_RTP_CAPABILITIES,
      producers: router ? Array.from(router.producers.values()) : [],
      activeVideoCount: this.getVideoProducerCount(roomId),
    };
  }
}

export const mediaServer = new TalkStageMediaServer();
export default mediaServer;
