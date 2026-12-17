import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  ConnectionState,
  Room,
  RoomEvent,
  RemoteTrack,
  Track,
} from 'livekit-client';
import { functions } from '../lib/firebase';

interface TokenResponse {
  token: string;
  url: string;
  canPublish: boolean;
}

interface UseLiveKitRoomOptions {
  roomId: string;
  /** Publish microphone while true (push-to-talk / locked mic). */
  micActive: boolean;
  /** Publish camera while true. */
  camActive: boolean;
  /** Set false to stay disconnected (e.g. signed out). */
  enabled?: boolean;
}

/**
 * Real WebRTC voice/video for a TalkStage room through LiveKit (SFU).
 * Remote audio is attached to hidden <audio> elements; the server-issued token decides
 * whether this user may publish at all.
 */
export function useLiveKitRoom({
  roomId,
  micActive,
  camActive,
  enabled = true,
}: UseLiveKitRoomOptions) {
  const roomRef = useRef<Room | null>(null);
  const audioElsRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const [state, setState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [canPublish, setCanPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Connect / disconnect with the room
  useEffect(() => {
    if (!enabled || !roomId) return;
    let cancelled = false;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    const audioEls = audioElsRef.current;

    room.on(RoomEvent.ConnectionStateChanged, setState);
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.style.display = 'none';
      document.body.appendChild(el);
      audioEls.set(track.sid ?? String(audioEls.size), el);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((el) => el.remove());
      if (track.sid) audioEls.delete(track.sid);
    });

    (async () => {
      try {
        const getToken = httpsCallable<{ roomId: string }, TokenResponse>(
          functions,
          'getLiveKitToken'
        );
        const { data } = await getToken({ roomId });
        if (cancelled) return;
        setCanPublish(data.canPublish);
        await room.connect(data.url, data.token);
        setError(null);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Voice connection failed');
        }
      }
    })();

    return () => {
      cancelled = true;
      audioEls.forEach((el) => el.remove());
      audioEls.clear();
      void room.disconnect();
      roomRef.current = null;
      setState(ConnectionState.Disconnected);
      setCanPublish(false);
    };
  }, [roomId, enabled]);

  // Publish / unpublish mic
  useEffect(() => {
    const room = roomRef.current;
    if (!room || state !== ConnectionState.Connected || !canPublish) return;
    room.localParticipant.setMicrophoneEnabled(micActive).catch((e) => {
      setError(e instanceof Error ? e.message : 'Microphone unavailable');
    });
  }, [micActive, state, canPublish]);

  // Publish / unpublish camera
  useEffect(() => {
    const room = roomRef.current;
    if (!room || state !== ConnectionState.Connected || !canPublish) return;
    room.localParticipant.setCameraEnabled(camActive).catch((e) => {
      setError(e instanceof Error ? e.message : 'Camera unavailable');
    });
  }, [camActive, state, canPublish]);

  return { connectionState: state, canPublish, error, room: roomRef };
}
