/**
 * TalkStage Real-Time Socket Server (server/socketServer.js)
 * Handles live room presence, Push-to-Talk audio indicators, WebRTC signaling,
 * floating stage reactions, GodMode moderation broadcasts, and instant server-side
 * session revocation for banned/locked accounts.
 */

import { WebSocketServer } from 'ws';
import {
  audit,
  platformRoleOf,
  rankOf,
  resolveIdentity,
  verifyToken,
} from './auth.js';
import { mediaServer } from './mediaServer.js';

/**
 * Attach the TalkStage WebSocket server to an existing Node HTTP server.
 * @param {import('http').Server} httpServer
 */
export function attachSocketServer(httpServer) {
  const wss = new WebSocketServer({
    noServer: true,
  });

  /** @type {Map<string, Map<string, { ws: import('ws').WebSocket, uid: string, nickname: string, role: string, speaking: boolean }>>} */
  const rooms = new Map();

  /** @type {Map<string, Set<import('ws').WebSocket>>} */
  const socketsByUid = new Map();

  /** @type {Map<string, { banType: string, reason: string, expiresAt: number }>} */
  const revokedUsers = new Map();

  httpServer.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (url.startsWith('/ws/talkstage')) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  function sendJson(ws, payload) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  function isUidRevoked(uid) {
    const record = revokedUsers.get(uid);
    if (!record) return null;
    if (record.expiresAt > 0 && Date.now() >= record.expiresAt) {
      revokedUsers.delete(uid);
      return null;
    }
    return record;
  }

  function registerSocketForUid(uid, ws) {
    if (!uid) return;
    if (!socketsByUid.has(uid)) {
      socketsByUid.set(uid, new Set());
    }
    socketsByUid.get(uid).add(ws);
  }

  function unregisterSocketForUid(uid, ws) {
    if (!uid) return;
    const set = socketsByUid.get(uid);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) {
      socketsByUid.delete(uid);
    }
  }

  function broadcastToRoom(roomId, payload, excludeUid = null) {
    const peers = rooms.get(roomId);
    if (!peers) return;
    const raw = JSON.stringify(payload);
    for (const [peerUid, peer] of peers.entries()) {
      if (excludeUid && peerUid === excludeUid) continue;
      if (peer.ws && peer.ws.readyState === 1) {
        peer.ws.send(raw);
      }
    }
  }

  function getRoomPeerSummary(roomId) {
    const peers = rooms.get(roomId);
    if (!peers) return [];
    return Array.from(peers.values()).map((p) => ({
      uid: p.uid,
      nickname: p.nickname,
      role: p.role,
      speaking: p.speaking,
      isBot: Boolean(p.isBot),
      hasCamera: Boolean(p.hasCamera),
    }));
  }

  function leaveCurrentRoom(clientMeta) {
    const { roomId, uid } = clientMeta;
    if (!roomId || !uid) return;
    const peers = rooms.get(roomId);
    if (peers) {
      peers.delete(uid);
      if (peers.size === 0) {
        rooms.delete(roomId);
      }
    }
    mediaServer.removeProducer(roomId, uid);
    broadcastToRoom(roomId, {
      type: 'room:peer_left',
      roomId,
      uid,
      mediaState: mediaServer.getRoomMediaState(roomId),
    });
    clientMeta.roomId = null;
  }

  /**
   * Synchronize simulated bot peers (bot_sim_*) into a live room session & SFU media state,
   * broadcasting peer joins and updated producer counts over WebSocket immediately.
   */
  function syncRoomBots(roomId, bots = []) {
    const cleanRoomId = String(roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanRoomId || !Array.isArray(bots)) {
      return { synced: 0, mediaState: mediaServer.getRoomMediaState(cleanRoomId) };
    }

    if (!rooms.has(cleanRoomId)) {
      rooms.set(cleanRoomId, new Map());
    }
    const peers = rooms.get(cleanRoomId);
    const syncedBots = [];

    for (const rawBot of bots) {
      const botUid = String(rawBot?.uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!botUid || !botUid.startsWith('bot_sim_')) continue;
      const nickname = String(rawBot?.nickname || 'SimUser').slice(0, 32);
      const hasCamera = Boolean(rawBot?.hasCamera);
      const role = rawBot?.role === 'admin' ? 'admin' : 'member';

      peers.set(botUid, {
        ws: null,
        uid: botUid,
        nickname,
        role,
        speaking: false,
        isBot: true,
        hasCamera,
      });

      if (hasCamera) {
        mediaServer.upsertProducer(cleanRoomId, {
          uid: botUid,
          nickname,
          kind: 'video',
          paused: false,
        });
      }

      const peerSummary = {
        uid: botUid,
        nickname,
        role,
        speaking: false,
        isBot: true,
        hasCamera,
      };
      syncedBots.push(peerSummary);

      broadcastToRoom(cleanRoomId, {
        type: 'room:peer_joined',
        roomId: cleanRoomId,
        peer: peerSummary,
        mediaState: mediaServer.getRoomMediaState(cleanRoomId),
      });
    }

    const mediaState = mediaServer.getRoomMediaState(cleanRoomId);
    if (syncedBots.length > 0) {
      broadcastToRoom(cleanRoomId, {
        type: 'bots:synced',
        roomId: cleanRoomId,
        bots: syncedBots,
        mediaState,
      });
      broadcastToRoom(cleanRoomId, {
        type: 'media:updated',
        roomId: cleanRoomId,
        mediaState,
      });
    }

    return { synced: syncedBots.length, mediaState };
  }

  /**
   * Remove simulated bot peers from a live room session & SFU media state and notify sockets.
   */
  function clearRoomBots(roomId, targetUids = []) {
    const cleanRoomId = String(roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanRoomId) {
      return { removed: 0, mediaState: mediaServer.getRoomMediaState('') };
    }

    const peers = rooms.get(cleanRoomId);
    const removedUids = [];
    const targetSet =
      Array.isArray(targetUids) && targetUids.length > 0
        ? new Set(
            targetUids
              .map((u) => String(u || '').replace(/[^a-zA-Z0-9_-]/g, ''))
              .filter((u) => u.startsWith('bot_sim_'))
          )
        : null;

    if (peers) {
      for (const [peerUid, peer] of Array.from(peers.entries())) {
        const isBotPeer = Boolean(peer.isBot) || peerUid.startsWith('bot_sim_');
        if (!isBotPeer) continue;
        if (targetSet && !targetSet.has(peerUid)) continue;
        peers.delete(peerUid);
        mediaServer.removeProducer(cleanRoomId, peerUid);
        removedUids.push(peerUid);
      }
      if (peers.size === 0) {
        rooms.delete(cleanRoomId);
      }
    } else if (targetSet) {
      for (const uid of targetSet) {
        mediaServer.removeProducer(cleanRoomId, uid);
        removedUids.push(uid);
      }
    }

    const mediaState = mediaServer.getRoomMediaState(cleanRoomId);
    for (const removedUid of removedUids) {
      broadcastToRoom(cleanRoomId, {
        type: 'room:peer_left',
        roomId: cleanRoomId,
        uid: removedUid,
        mediaState,
      });
    }

    if (removedUids.length > 0) {
      broadcastToRoom(cleanRoomId, {
        type: 'bots:cleared',
        roomId: cleanRoomId,
        uids: removedUids,
        mediaState,
      });
      broadcastToRoom(cleanRoomId, {
        type: 'media:updated',
        roomId: cleanRoomId,
        mediaState,
      });
    }

    return { removed: removedUids.length, mediaState };
  }

  /**
   * Broadcast a live Push-to-Talk speaking pulse for a simulated bot peer.
   */
  function broadcastBotSpeaking(roomId, botUid, speaking) {
    const cleanRoomId = String(roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanBotUid = String(botUid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanRoomId || !cleanBotUid.startsWith('bot_sim_')) return false;

    const peers = rooms.get(cleanRoomId);
    const botPeer = peers?.get(cleanBotUid);
    if (botPeer) {
      botPeer.speaking = Boolean(speaking);
    }

    broadcastToRoom(cleanRoomId, {
      type: 'stage:speaking',
      roomId: cleanRoomId,
      uid: cleanBotUid,
      speaking: Boolean(speaking),
    });
    return true;
  }

  function getActiveRoomCount() {
    return rooms.size;
  }

  /**
   * Immediately revoke all live socket sessions for a banned/locked user or simulated bot.
   */
  function revokeUserSession(uid, { banType = 'server', reason = 'Account suspended', expiresAt = 0 } = {}) {
    const cleanUid = String(uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanUid) return { disconnected: 0 };

    revokedUsers.set(cleanUid, {
      banType: String(banType || 'server').slice(0, 32),
      reason: String(reason || 'Account suspended').slice(0, 200),
      expiresAt: typeof expiresAt === 'number' && expiresAt >= 0 ? expiresAt : 0,
    });

    // Eject from any room maps (works for both live WebSocket peers and simulated bots)
    for (const [roomId, peers] of rooms.entries()) {
      if (peers.has(cleanUid)) {
        peers.delete(cleanUid);
        mediaServer.removeProducer(roomId, cleanUid);
        broadcastToRoom(roomId, {
          type: 'room:peer_left',
          roomId,
          uid: cleanUid,
          mediaState: mediaServer.getRoomMediaState(roomId),
        });
        if (peers.size === 0) {
          rooms.delete(roomId);
        }
      }
    }

    let disconnected = 0;
    const userSockets = socketsByUid.get(cleanUid);
    if (userSockets) {
      for (const sock of userSockets) {
        sendJson(sock, {
          type: 'session:revoked',
          uid: cleanUid,
          banType,
          reason,
          expiresAt,
        });
        try {
          sock.close(4003, 'Session revoked by server moderation');
        } catch {
          // Socket already closing
        }
        disconnected += 1;
      }
      socketsByUid.delete(cleanUid);
    }

    return { disconnected };
  }

  /**
   * Restore a user's ability to connect after an unban or unlock.
   */
  function restoreUserSession(uid) {
    const cleanUid = String(uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanUid) return;
    revokedUsers.delete(cleanUid);
  }

  wss.on('connection', (ws) => {
    const clientMeta = {
      uid: null,
      nickname: 'Guest',
      role: 'member',
      roomId: null,
    };

    // Messages are handled strictly in order so a verified join always completes first.
    let messageQueue = Promise.resolve();
    ws.on('message', (buffer) => {
      messageQueue = messageQueue
        .then(() => handleMessage(buffer))
        .catch((e) => console.warn('[ws] handler error:', e?.message));
    });

    const handleMessage = async (buffer) => {
      let msg;
      try {
        msg = JSON.parse(buffer.toString());
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'room:join': {
          const { roomId, hasCamera } = msg;
          if (!roomId || typeof roomId !== 'string') return;

          // Identity comes from the verified Firebase ID token, never from the client payload.
          const decoded = await verifyToken(msg.idToken);
          if (!decoded) {
            sendJson(ws, { type: 'auth:error', reason: 'invalid_token' });
            try {
              ws.close(4001, 'Authentication required');
            } catch {
              // ignore
            }
            return;
          }
          const identity = await resolveIdentity(decoded, roomId);
          const cleanUid = identity.uid;
          const nickname = identity.nickname;
          const role = identity.role;
          clientMeta.platformRole = identity.platformRole;
          clientMeta.isPlatformOwner = identity.isPlatformOwner;

          const banRecord = isUidRevoked(cleanUid);
          if (
            (banRecord || identity.isBanned) &&
            !identity.isPlatformOwner &&
            identity.platformRole !== 'admin'
          ) {
            sendJson(ws, {
              type: 'session:revoked',
              uid: cleanUid,
              banType: banRecord?.banType || 'server',
              reason: banRecord?.reason || 'Account restricted',
              expiresAt: banRecord?.expiresAt || 0,
            });
            try {
              ws.close(4003, 'Account restricted');
            } catch {
              // ignore
            }
            return;
          }

          if (clientMeta.roomId && clientMeta.roomId !== roomId) {
            leaveCurrentRoom(clientMeta);
          }

          if (clientMeta.uid && clientMeta.uid !== cleanUid) {
            unregisterSocketForUid(clientMeta.uid, ws);
          }

          clientMeta.uid = cleanUid;
          clientMeta.nickname = String(nickname || 'Member').slice(0, 32);
          clientMeta.role = String(role || 'member');
          clientMeta.roomId = String(roomId);
          registerSocketForUid(cleanUid, ws);

          if (!rooms.has(roomId)) {
            rooms.set(roomId, new Map());
          }
          const peers = rooms.get(roomId);
          peers.set(clientMeta.uid, {
            ws,
            uid: clientMeta.uid,
            nickname: clientMeta.nickname,
            role: clientMeta.role,
            speaking: false,
            isBot: false,
            hasCamera: Boolean(hasCamera),
          });

          if (hasCamera) {
            mediaServer.upsertProducer(roomId, {
              uid: clientMeta.uid,
              nickname: clientMeta.nickname,
              kind: 'video',
              paused: false,
            });
          }

          const mediaState = mediaServer.getRoomMediaState(roomId);
          sendJson(ws, {
            type: 'room:init',
            roomId,
            peers: getRoomPeerSummary(roomId),
            mediaState,
          });

          broadcastToRoom(
            roomId,
            {
              type: 'room:peer_joined',
              roomId,
              peer: {
                uid: clientMeta.uid,
                nickname: clientMeta.nickname,
                role: clientMeta.role,
                speaking: false,
                isBot: false,
                hasCamera: Boolean(hasCamera),
              },
              mediaState,
            },
            clientMeta.uid
          );
          break;
        }

        case 'room:leave': {
          leaveCurrentRoom(clientMeta);
          break;
        }

        case 'stage:speaking': {
          if (!clientMeta.roomId || !clientMeta.uid) return;
          const speaking = Boolean(msg.speaking ?? msg.isSpeaking);
          const peers = rooms.get(clientMeta.roomId);
          const selfPeer = peers?.get(clientMeta.uid);
          if (selfPeer) {
            selfPeer.speaking = speaking;
          }
          broadcastToRoom(clientMeta.roomId, {
            type: 'stage:speaking',
            roomId: clientMeta.roomId,
            uid: clientMeta.uid,
            speaking,
          });
          break;
        }

        case 'media:produce': {
          if (!clientMeta.roomId || !clientMeta.uid) return;
          const kind = msg.kind === 'audio' ? 'audio' : 'video';
          const paused =
            typeof msg.paused === 'boolean'
              ? msg.paused
              : typeof msg.active === 'boolean'
                ? !msg.active
                : false;
          const result = mediaServer.upsertProducer(clientMeta.roomId, {
            uid: clientMeta.uid,
            nickname: clientMeta.nickname,
            kind,
            paused,
          });
          if (!result.ok) {
            sendJson(ws, { type: 'media:error', reason: result.reason });
            return;
          }
          broadcastToRoom(clientMeta.roomId, {
            type: 'media:updated',
            roomId: clientMeta.roomId,
            mediaState: mediaServer.getRoomMediaState(clientMeta.roomId),
          });
          break;
        }

        case 'rtc:offer':
        case 'rtc:answer':
        case 'rtc:ice-candidate': {
          if (!clientMeta.roomId || !clientMeta.uid || !msg.targetUid) return;
          const peers = rooms.get(clientMeta.roomId);
          const targetPeer = peers?.get(String(msg.targetUid));
          if (targetPeer && targetPeer.ws) {
            sendJson(targetPeer.ws, {
              type: msg.type,
              roomId: clientMeta.roomId,
              fromUid: clientMeta.uid,
              payload: msg.payload,
            });
          }
          break;
        }

        case 'chat:float': {
          if (!clientMeta.roomId || !clientMeta.uid) return;
          broadcastToRoom(clientMeta.roomId, {
            type: 'chat:float',
            roomId: clientMeta.roomId,
            id: `float-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            senderName: clientMeta.nickname,
            icon: String(msg.icon || '✨').slice(0, 8),
            accent: String(msg.accent || 'sky').slice(0, 16),
            text: String(msg.text || '').slice(0, 120),
          });
          break;
        }

        case 'mod:action': {
          if (!clientMeta.roomId || !clientMeta.uid) return;
          const actorRank = rankOf(clientMeta.role);
          if (actorRank < 2) return;

          const targetUid = String(msg.targetUid || '');
          const action = String(msg.action || '');
          const reason = String(msg.reason || '').slice(0, 200);
          const ALLOWED = ['mute', 'unmute', 'kick', 'ban', 'server_ban'];
          if (!targetUid || !ALLOWED.includes(action)) return;

          const isBotTarget = targetUid.startsWith('bot_sim_');
          if (!isBotTarget) {
            // Nobody can act on themselves, on the platform owner, or on an equal/higher rank.
            const peers = rooms.get(clientMeta.roomId);
            const peerRole = peers?.get(targetUid)?.role;
            const targetPlatformRole = await platformRoleOf(targetUid);
            const targetRank = Math.max(
              rankOf(peerRole),
              rankOf(targetPlatformRole)
            );
            const denied =
              targetUid === clientMeta.uid ||
              targetPlatformRole === 'owner' ||
              (!clientMeta.isPlatformOwner && targetRank >= actorRank);
            if (denied) {
              void audit({
                action: `denied_${action}`,
                roomId: clientMeta.roomId,
                actorUid: clientMeta.uid,
                actorNickname: clientMeta.nickname,
                targetUid,
              });
              sendJson(ws, { type: 'mod:denied', action, targetUid });
              return;
            }
          }

          if (action === 'server_ban' && clientMeta.platformRole === 'member') {
            // Room-level admins cannot ban people from the whole platform.
            return;
          }

          if (action === 'mute' || action === 'unmute') {
            mediaServer.setModerationMute(
              clientMeta.roomId,
              targetUid,
              action === 'mute'
            );
          } else if (action === 'server_ban') {
            revokeUserSession(targetUid, {
              banType: 'server',
              reason: reason || 'Server-banned by administrator',
            });
          } else if ((action === 'kick' || action === 'ban') && isBotTarget) {
            clearRoomBots(clientMeta.roomId, [targetUid]);
          }

          void audit({
            action,
            roomId: clientMeta.roomId,
            actorUid: clientMeta.uid,
            actorNickname: clientMeta.nickname,
            actorRole: clientMeta.role,
            targetUid,
            reason,
          });

          broadcastToRoom(clientMeta.roomId, {
            type: 'mod:action',
            roomId: clientMeta.roomId,
            action,
            targetUid,
            actorName: clientMeta.nickname,
            byNickname: clientMeta.nickname,
            reason,
          });
          break;
        }

        default:
          break;
      }
    };

    ws.on('close', () => {
      leaveCurrentRoom(clientMeta);
      unregisterSocketForUid(clientMeta.uid, ws);
    });
  });

  return {
    wss,
    revokeUserSession,
    restoreUserSession,
    syncRoomBots,
    clearRoomBots,
    broadcastBotSpeaking,
    getActiveRoomCount,
  };
}
