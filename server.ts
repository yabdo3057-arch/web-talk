import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { attachSocketServer } from './server/socketServer.js';
import { mediaServer } from './server/mediaServer.js';
import {
  allowLoginAttempt,
  audit,
  platformRoleOf,
  requirePlatformStaff,
  resolveEmailForNickname,
  verifyPassword,
} from './server/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StaffRequest = express.Request & {
  actor: { uid: string; nickname: string };
};

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;

  app.use(express.json());

  // Attach real-time TalkStage WebSocket server (/ws/talkstage)
  const socketController = attachSocketServer(httpServer);

  // Health & SFU Media Inspection API
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'talkstage-web',
      wsPath: '/ws/talkstage',
      activeRooms: socketController.getActiveRoomCount(),
    });
  });

  app.get('/api/media/rooms/:roomId', (req, res) => {
    const roomId = String(req.params.roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    res.json(mediaServer.getRoomMediaState(roomId));
  });

  // Real-Time Simulated Bot Broadcast & SFU Sync Endpoints
  app.post('/api/rooms/:roomId/bots/sync', requirePlatformStaff('admin'), (req, res) => {
    const roomId = String(req.params.roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!roomId) {
      res.status(400).json({ ok: false, error: 'Invalid room ID' });
      return;
    }
    const bots = Array.isArray(req.body?.bots) ? req.body.bots : [];
    const result = socketController.syncRoomBots(roomId, bots);
    res.json({ ok: true, roomId, ...result });
  });

  app.post('/api/rooms/:roomId/bots/clear', requirePlatformStaff('admin'), (req, res) => {
    const roomId = String(req.params.roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!roomId) {
      res.status(400).json({ ok: false, error: 'Invalid room ID' });
      return;
    }
    const uids = Array.isArray(req.body?.uids) ? req.body.uids : [];
    const result = socketController.clearRoomBots(roomId, uids);
    res.json({ ok: true, roomId, ...result });
  });

  app.post('/api/rooms/:roomId/bots/speaking', requirePlatformStaff('admin'), (req, res) => {
    const roomId = String(req.params.roomId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const botUid = String(req.body?.uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const speaking = Boolean(req.body?.speaking);
    if (!roomId || !botUid.startsWith('bot_sim_')) {
      res.status(400).json({ ok: false, error: 'Invalid room or bot ID' });
      return;
    }
    socketController.broadcastBotSpeaking(roomId, botUid, speaking);
    res.json({ ok: true, roomId, uid: botUid, speaking });
  });

  // Server-Side Session Revocation for Banned / Locked Accounts
  // Sign in with nickname + password: the password is verified here before the email is revealed.
  app.post('/api/auth/resolve-login', async (req, res) => {
    const nickname = String(req.body?.nickname || '').trim().slice(0, 64);
    const password = String(req.body?.password || '').slice(0, 200);
    if (!nickname || !password) {
      res.status(400).json({ ok: false, error: 'Nickname and password are required' });
      return;
    }
    if (!allowLoginAttempt(req.ip || 'unknown', nickname)) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Try again in a few minutes.' });
      return;
    }
    const email = await resolveEmailForNickname(nickname);
    if (!email || !(await verifyPassword(email, password))) {
      res.status(401).json({ ok: false, error: 'Invalid nickname or password' });
      return;
    }
    res.json({ ok: true, email });
  });

  app.post('/api/moderation/revoke-session', requirePlatformStaff('admin'), async (req, res) => {
    const uid = String(req.body?.uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!uid) {
      res.status(400).json({ ok: false, error: 'Invalid user ID' });
      return;
    }
    if (uid === (req as StaffRequest).actor.uid || (await platformRoleOf(uid)) === 'owner') {
      res.status(403).json({ ok: false, error: 'The platform owner cannot be restricted' });
      return;
    }
    const banType = String(req.body?.banType || 'server').slice(0, 32);
    const reason = String(req.body?.reason || 'Account suspended by administrator').slice(0, 200);
    const expiresAt = typeof req.body?.expiresAt === 'number' && req.body.expiresAt >= 0 ? req.body.expiresAt : 0;

    const result = socketController.revokeUserSession(uid, {
      banType,
      reason,
      expiresAt,
    });
    void audit({
      action: 'revoke_session',
      actorUid: (req as StaffRequest).actor.uid,
      actorNickname: (req as StaffRequest).actor.nickname,
      targetUid: uid,
      banType,
      reason,
    });
    res.json({ ok: true, uid, ...result });
  });

  app.post('/api/moderation/restore-session', requirePlatformStaff('admin'), (req, res) => {
    const uid = String(req.body?.uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!uid) {
      res.status(400).json({ ok: false, error: 'Invalid user ID' });
      return;
    }
    socketController.restoreUserSession(uid);
    void audit({
      action: 'restore_session',
      actorUid: (req as StaffRequest).actor.uid,
      actorNickname: (req as StaffRequest).actor.nickname,
      targetUid: uid,
    });
    res.json({ ok: true, uid });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TalkStage server listening on http://localhost:${PORT}`);
  });
}

void startServer();
