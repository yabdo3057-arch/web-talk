import { auth } from '../lib/firebase';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FloatingStageMessage } from '../types/talkstage';

interface UseRoomSocketParams {
  roomId: string;
  uid: string;
  nickname: string;
  role: string;
  enabled: boolean;
  onRemoteModAction?: (payload: {
    action: string;
    targetUid: string;
    actorName?: string;
    reason?: string;
  }) => void;
  onSessionRevoked?: (payload: {
    banType: string;
    reason: string;
    expiresAt: number;
  }) => void;
}

export function useRoomSocket({
  roomId,
  uid,
  nickname,
  role,
  enabled,
  onRemoteModAction,
  onSessionRevoked,
}: UseRoomSocketParams) {
  const [connected, setConnected] = useState(false);
  const [remoteSpeakingMap, setRemoteSpeakingMap] = useState<
    Record<string, boolean>
  >({});
  const [floatingMessages, setFloatingMessages] = useState<
    FloatingStageMessage[]
  >([]);
  const [sfuProducersCount, setSfuProducersCount] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const modActionRef = useRef(onRemoteModAction);
  const sessionRevokedRef = useRef(onSessionRevoked);

  useEffect(() => {
    modActionRef.current = onRemoteModAction;
  }, [onRemoteModAction]);

  useEffect(() => {
    sessionRevokedRef.current = onSessionRevoked;
  }, [onSessionRevoked]);

  const pushLocalFloat = useCallback(
    (msg: Omit<FloatingStageMessage, 'id' | 'createdAt'>) => {
      const id = `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: FloatingStageMessage = {
        ...msg,
        id,
        createdAt: Date.now(),
      };
      setFloatingMessages((prev) => [...prev.slice(-7), entry]);
      window.setTimeout(() => {
        setFloatingMessages((prev) => prev.filter((item) => item.id !== id));
      }, 4600);
    },
    []
  );

  useEffect(() => {
    if (!enabled || !roomId || !uid) return;

    let closed = false;
    let revoked = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed || revoked) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/talkstage`;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (closed || revoked) {
            ws.close();
            return;
          }
          setConnected(true);
          // The server derives uid / nickname / role from this verified token.
          void auth.currentUser
            ?.getIdToken()
            .then((idToken) => {
              if (closed || revoked || ws.readyState !== WebSocket.OPEN) return;
              ws.send(JSON.stringify({ type: 'room:join', roomId, idToken }));
            })
            .catch(() => ws.close());
        };

        ws.onmessage = (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data));
          } catch {
            return;
          }

          switch (msg.type) {
            case 'room:init':
            case 'room:joined':
            case 'media:updated':
            case 'media:state':
            case 'bots:synced': {
              const media = (msg.mediaState || msg.media) as
                | { producers?: unknown[] }
                | undefined;
              if (media?.producers) {
                setSfuProducersCount(media.producers.length);
              }
              break;
            }
            case 'room:peer_left': {
              const departedUid = String(msg.uid || '');
              if (departedUid) {
                setRemoteSpeakingMap((prev) => {
                  if (!(departedUid in prev)) return prev;
                  const next = { ...prev };
                  delete next[departedUid];
                  return next;
                });
              }
              const media = (msg.mediaState || msg.media) as
                | { producers?: unknown[] }
                | undefined;
              if (media?.producers) {
                setSfuProducersCount(media.producers.length);
              }
              break;
            }
            case 'bots:cleared': {
              const clearedUids = Array.isArray(msg.uids)
                ? (msg.uids as string[])
                : [];
              if (clearedUids.length > 0) {
                setRemoteSpeakingMap((prev) => {
                  const next = { ...prev };
                  clearedUids.forEach((u) => {
                    delete next[String(u)];
                  });
                  return next;
                });
              }
              const media = (msg.mediaState || msg.media) as
                | { producers?: unknown[] }
                | undefined;
              if (media?.producers) {
                setSfuProducersCount(media.producers.length);
              }
              break;
            }
            case 'stage:speaking': {
              const speakerUid = String(msg.uid || '');
              if (speakerUid) {
                setRemoteSpeakingMap((prev) => ({
                  ...prev,
                  [speakerUid]: Boolean(msg.speaking ?? msg.isSpeaking),
                }));
              }
              break;
            }
            case 'chat:float': {
              const text = String(msg.text || '').trim();
              if (text) {
                pushLocalFloat({
                  senderName: String(msg.senderName || 'Stage'),
                  text,
                  icon: msg.icon ? String(msg.icon) : undefined,
                  accent:
                    (msg.accent as FloatingStageMessage['accent']) || 'sky',
                });
              }
              break;
            }
            case 'mod:action': {
              const actor = msg.actorName || msg.byNickname;
              modActionRef.current?.({
                action: String(msg.action || ''),
                targetUid: String(msg.targetUid || ''),
                actorName: actor ? String(actor) : undefined,
                reason: msg.reason ? String(msg.reason) : undefined,
              });
              break;
            }
            case 'session:revoked': {
              revoked = true;
              sessionRevokedRef.current?.({
                banType: String(msg.banType || 'server'),
                reason: String(
                  msg.reason || 'Your session was revoked by server moderation.'
                ),
                expiresAt: Number(msg.expiresAt || 0),
              });
              ws.close(4003, 'Session revoked');
              break;
            }
            default:
              break;
          }
        };

        ws.onclose = (closeEvent) => {
          setConnected(false);
          wsRef.current = null;
          if (closeEvent.code === 4003) {
            revoked = true;
            return;
          }
          if (!closed && !revoked) {
            reconnectTimer = window.setTimeout(connect, 3500);
          }
        };

        ws.onerror = () => {
          setConnected(false);
        };
      } catch {
        setConnected(false);
      }
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'room:leave', roomId }));
        }
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [enabled, roomId, uid, nickname, role, pushLocalFloat]);

  const sendPayload = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const emitSpeaking = useCallback(
    (isSpeaking: boolean) => {
      sendPayload({
        type: 'stage:speaking',
        roomId,
        speaking: isSpeaking,
        isSpeaking,
      });
    },
    [roomId, sendPayload]
  );

  const emitMediaProduce = useCallback(
    (kind: 'video' | 'audio', active: boolean) => {
      sendPayload({
        type: 'media:produce',
        roomId,
        kind,
        active,
        paused: !active,
      });
    },
    [roomId, sendPayload]
  );

  const emitFloat = useCallback(
    (
      text: string,
      opts?: { icon?: string; accent?: FloatingStageMessage['accent'] }
    ) => {
      const sent = sendPayload({
        type: 'chat:float',
        roomId,
        senderName: nickname,
        text,
        icon: opts?.icon || '',
        accent: opts?.accent || 'sky',
      });
      if (!sent) {
        pushLocalFloat({
          senderName: nickname,
          text,
          icon: opts?.icon,
          accent: opts?.accent || 'sky',
        });
      }
    },
    [roomId, nickname, sendPayload, pushLocalFloat]
  );

  const emitModAction = useCallback(
    (action: string, targetUid: string, reason = '') => {
      sendPayload({
        type: 'mod:action',
        roomId,
        action,
        targetUid,
        actorName: nickname,
        reason,
      });
    },
    [roomId, nickname, sendPayload]
  );

  return {
    connected,
    remoteSpeakingMap,
    floatingMessages,
    sfuProducersCount,
    emitSpeaking,
    emitMediaProduce,
    emitFloat,
    emitModAction,
    pushLocalFloat,
  };
}
