import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Radio,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MemberRole,
  NickColorKey,
  NickGradientId,
  RoomMember,
} from '../../types/talkstage';
import { getNickStyleClass } from '../../data/customizations';
import { isOwnerNickname } from '../../lib/owner';
import { computeInitials, sanitizePublicNickname } from '../../lib/firebase';
import { AudioEqualizer } from '../AudioEqualizer';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

export interface StageCameraSlot {
  id: string;
  nickname: string;
  initials: string;
  role: MemberRole;
  nickColor: NickColorKey;
  nickGradient?: NickGradientId;
  isVip: boolean;
  image?: string;
  isSpeaking: boolean;
  isSelf?: boolean;
  isCameraOn: boolean;
  isAudioDeck?: boolean;
  isMutedByMod?: boolean;
  memberRef?: RoomMember;
}

interface StageCamerasProps {
  slots: StageCameraSlot[];
  liveNicknames?: Record<string, string>;
  camCountLimit: 4 | 8;
  pinnedCamId: string | null;
  mutedCamIds: Record<string, boolean>;
  stageBgClass?: string;
  onTogglePin: (id: string) => void;
  onToggleLocalMute: (id: string) => void;
  onToggleSelfCam: () => void;
  onContextMember?: (member: RoomMember, x: number, y: number) => void;
  onMediaProduceChange?: (kind: 'video' | 'audio', active: boolean) => void;
}

const OVERLAY_NICK_COLORS: Record<NickColorKey, string> = {
  gold: 'text-amber-300',
  sky: 'text-sky-300',
  rose: 'text-rose-300',
  emerald: 'text-emerald-300',
  violet: 'text-violet-300',
  amber: 'text-orange-300',
  teal: 'text-teal-300',
  coral: 'text-pink-300',
  slate: 'text-slate-100',
};

/**
 * 8-webcam live grid with optional real browser WebRTC local camera preview,
 * SFU signaling callbacks, audio equalizers, and right-click GodMode support.
 */
export const StageCameras: React.FC<StageCamerasProps> = ({
  slots,
  liveNicknames = {},
  camCountLimit,
  pinnedCamId,
  mutedCamIds,
  stageBgClass = 'bg-slate-100/80 dark:bg-[#0D111A]',
  onTogglePin,
  onToggleLocalMute,
  onToggleSelfCam,
  onContextMember,
  onMediaProduceChange,
}) => {
  const [liveWebRtcActive, setLiveWebRtcActive] = useState(false);
  const [webrtcError, setWebrtcError] = useState<string | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  const selfSlot = slots.find((s) => s.isSelf);
  const selfCameraEnabled = Boolean(selfSlot?.isCameraOn);

  const stopWebRtcStream = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setLiveWebRtcActive(false);
    onMediaProduceChange?.('video', false);
  };

  // Stop WebRTC hardware stream cleanly when self cam toggles off or unmounts
  useEffect(() => {
    if (!selfCameraEnabled && liveWebRtcActive) {
      stopWebRtcStream();
    }
  }, [selfCameraEnabled, liveWebRtcActive]);

  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
  }, []);

  const handleToggleRealWebRtcCam = async () => {
    if (liveWebRtcActive) {
      stopWebRtcStream();
      return;
    }

    setWebrtcError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setWebrtcError('Browser webcam API unavailable — using studio frame.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 } },
        audio: false,
      });
      localStreamRef.current = stream;
      setLiveWebRtcActive(true);
      if (!selfCameraEnabled) {
        onToggleSelfCam();
      }
      onMediaProduceChange?.('video', true);
      window.requestAnimationFrame(() => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          void localVideoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setWebrtcError('Camera permission denied — staying on avatar cam frame.');
    }
  };

  return (
    <div
      className={`shrink-0 lg:h-[46%] lg:min-h-[240px] p-3 border-b border-slate-200 dark:border-slate-800/90 overflow-y-auto transition-colors ${stageBgClass}`}
    >
      {webrtcError && (
        <div className="mb-2 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
          <span>{webrtcError}</span>
          <button
            type="button"
            onClick={() => setWebrtcError(null)}
            className="text-[10px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        className={`grid gap-2.5 ${
          slots.length <= 2
            ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl'
            : camCountLimit === 4
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4'
        }`}
      >
        {slots.map((slot) => {
          const isPinned = pinnedCamId === slot.id;
          const isLocalMuted = Boolean(mutedCamIds[slot.id]);
          const showLiveWebRtc = Boolean(slot.isSelf && liveWebRtcActive && slot.isCameraOn);
          const displayNickname = slot.isAudioDeck
            ? slot.nickname
            : sanitizePublicNickname(
                liveNicknames[slot.id] || slot.nickname,
                slot.id,
                slot.role === 'owner'
              );
          const displayInitials = slot.isAudioDeck
            ? slot.initials
            : computeInitials(displayNickname);

          return (
            <div
              key={slot.id}
              onContextMenu={(e) => {
                if (slot.memberRef && onContextMember) {
                  e.preventDefault();
                  onContextMember(slot.memberRef, e.clientX, e.clientY);
                }
              }}
              className={`group relative aspect-video rounded-lg overflow-hidden bg-[#121722] border transition-all duration-150 ${
                slot.isMutedByMod
                  ? 'border-rose-500/80 ring-1 ring-rose-500/40'
                  : slot.isSpeaking && !isLocalMuted
                    ? 'border-emerald-400 ring-1 ring-emerald-400/50 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
                    : isPinned
                      ? 'border-blue-400 ring-1 ring-blue-400/40'
                      : 'border-slate-300/80 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700'
              } ${isPinned ? 'sm:col-span-2 sm:row-span-2' : ''}`}
            >
              {/* Video / Studio Frame / Audio Deck */}
              {slot.isAudioDeck ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#141C2B] to-[#0E131D] px-3 text-center">
                  <div className="w-10 h-10 rounded-full bg-blue-500/15 border border-blue-400/30 flex items-center justify-center mb-2">
                    <Radio className="w-5 h-5 text-blue-400" />
                  </div>
                  <span className="text-xs font-semibold text-slate-200 truncate max-w-full">
                    {displayNickname}
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">
                    SFU Stereo Stage Feed
                  </span>
                </div>
              ) : showLiveWebRtc ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              ) : slot.isCameraOn && slot.image ? (
                <img
                  src={slot.image}
                  alt={`${displayNickname} live stage webcam`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center select-none"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#141924] text-slate-400">
                  <div className="w-11 h-11 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-sm font-display font-bold text-slate-200 mb-1.5">
                    {displayInitials}
                  </div>
                  <span className="text-[11px] flex items-center gap-1 text-slate-400">
                    <VideoOff className="w-3 h-3" />
                    Camera Off
                  </span>
                </div>
              )}

              {/* Subtle bottom gradient scrim */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

              {/* Top-left Status Indicator */}
              <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                {slot.isMutedByMod ? (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600/90 text-white text-[10px] font-semibold flex items-center gap-1 shadow-xs">
                    <MicOff className="w-2.5 h-2.5" />
                    RED DOT
                  </span>
                ) : slot.isSpeaking && !isLocalMuted ? (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/90 text-slate-950 text-[10px] font-semibold flex items-center gap-1 shadow-xs">
                    <Mic className="w-2.5 h-2.5" />
                    ON MIC
                  </span>
                ) : null}

                {showLiveWebRtc && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/90 text-slate-950 text-[10px] font-semibold">
                    WEBRTC
                  </span>
                )}
              </div>

              {/* Top-right Hover Controls */}
              <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                {slot.isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleToggleRealWebRtcCam()}
                      title={
                        liveWebRtcActive
                          ? 'Stop hardware WebRTC camera'
                          : 'Start real browser WebRTC camera'
                      }
                      aria-label="Toggle hardware WebRTC camera"
                      className={`p-1 rounded backdrop-blur-xs transition-colors ${
                        liveWebRtcActive
                          ? 'bg-sky-500/90 text-slate-950'
                          : 'bg-black/65 hover:bg-black/85 text-slate-200'
                      }`}
                    >
                      <Camera className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSelfCam}
                      title={slot.isCameraOn ? 'Turn off your camera' : 'Turn on your camera'}
                      aria-label={slot.isCameraOn ? 'Turn off your camera' : 'Turn on your camera'}
                      className="p-1 rounded bg-black/65 hover:bg-black/85 text-slate-200 backdrop-blur-xs transition-colors"
                    >
                      {slot.isCameraOn ? (
                        <Video className="w-3 h-3" />
                      ) : (
                        <VideoOff className="w-3 h-3 text-rose-400" />
                      )}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onToggleLocalMute(slot.id)}
                  title={isLocalMuted ? 'Unmute local audio' : 'Mute local audio'}
                  aria-label={
                    isLocalMuted
                      ? `Unmute ${displayNickname}`
                      : `Mute ${displayNickname}`
                  }
                  className="p-1 rounded bg-black/65 hover:bg-black/85 text-slate-200 backdrop-blur-xs transition-colors"
                >
                  {isLocalMuted ? (
                    <VolumeX className="w-3 h-3 text-rose-400" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onTogglePin(slot.id)}
                  title={isPinned ? 'Exit spotlight' : 'Spotlight camera'}
                  aria-label={
                    isPinned
                      ? `Unpin ${displayNickname}`
                      : `Spotlight ${displayNickname}`
                  }
                  className="p-1 rounded bg-black/65 hover:bg-black/85 text-slate-200 backdrop-blur-xs transition-colors"
                >
                  {isPinned ? (
                    <Minimize2 className="w-3 h-3 text-blue-400" />
                  ) : (
                    <Maximize2 className="w-3 h-3" />
                  )}
                </button>
              </div>

              {/* Bottom Overlay Bar: Role Badge + Nickname + Cam Icon + Audio Equalizer */}
              <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 min-w-0">
                  {slot.role === 'owner' ? (
                    <RoyalCrownBadge size="xs" />
                  ) : slot.role === 'admin' ? (
                    <AdminRedBadge size="xs" />
                  ) : slot.isVip ? (
                    <RoyalCrownBadge size="xs" className="opacity-75" />
                  ) : null}

                  <span
                    className={`text-[11px] font-semibold truncate drop-shadow-xs ${
                      isOwnerNickname(displayNickname)
                        ? 'owner-name'
                        : slot.nickGradient && slot.nickGradient !== 'none'
                          ? getNickStyleClass(slot.nickColor, slot.nickGradient)
                          : OVERLAY_NICK_COLORS[slot.nickColor]
                    }`}
                  >
                    {displayNickname}
                    {slot.isSelf ? ' (You)' : ''}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {slot.isCameraOn && !slot.isAudioDeck && (
                    <Video className="w-3 h-3 text-sky-400/90" aria-hidden="true" />
                  )}
                  <AudioEqualizer
                    active={slot.isSpeaking && !isLocalMuted && !slot.isMutedByMod}
                    size="sm"
                    tone={slot.isSpeaking ? 'emerald' : 'blue'}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
