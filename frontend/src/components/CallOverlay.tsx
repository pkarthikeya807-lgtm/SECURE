import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldAlert,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';
import { formatCallDuration } from '../lib/messageHelpers';
import { Avatar } from './BrandMark';

export const CallOverlay: React.FC = () => {
  const { activeCall, partnerProfile, answerCall, hangupCall, toggleMicMute, toggleCameraMute } =
    useMatrix();
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (remoteVideoRef.current && activeCall?.remoteStream) {
      remoteVideoRef.current.srcObject = activeCall.remoteStream;
    }
  }, [activeCall?.remoteStream]);

  useEffect(() => {
    if (localVideoRef.current && activeCall?.localStream) {
      localVideoRef.current.srcObject = activeCall.localStream;
    }
  }, [activeCall?.localStream]);

  useEffect(() => {
    if (!activeCall?.connectedAt) {
      setElapsedSec(0);
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeCall.connectedAt!) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeCall?.connectedAt]);

  if (!activeCall) return null;

  const partnerName = partnerProfile?.displayName ?? 'Your Partner';

  // Self-hosted Element Call / MatrixRTC mode (true per-participant E2EE via LiveKit)
  if (activeCall.mode === 'element-call' && activeCall.embedUrl) {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-canvas safe-top safe-bottom"
        role="dialog"
        aria-modal="true"
        aria-label="Private MatrixRTC Call"
      >
        <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <Lock className="h-3.5 w-3.5 text-success" />
            <span className="font-medium text-ink">{activeCall.encryptionLabel}</span>
          </div>
          <button
            type="button"
            onClick={hangupCall}
            className="flex items-center gap-1.5 rounded-full bg-danger/15 px-3 py-1.5 text-xs font-medium text-danger transition hover:bg-danger/25"
          >
            <X className="h-3.5 w-3.5" />
            Close call
          </button>
        </div>
        <iframe
          src={activeCall.embedUrl}
          title="Element Call MatrixRTC"
          allow="camera; microphone; autoplay; display-capture"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
          className="h-full w-full flex-1 border-0 bg-canvas"
        />
      </div>
    );
  }

  // Direct 1:1 WebRTC call UI (honest encryption badge!)
  const isIncomingRinging = activeCall.direction === 'inbound' && activeCall.state === 'ringing';
  const isVideo = activeCall.type === 'video';

  return (
    <div
      className="ops-ambient-glow fixed inset-0 z-50 flex flex-col items-center justify-between bg-canvas/95 px-6 py-10 backdrop-blur-2xl safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label={isIncomingRinging ? 'Incoming call' : 'Active call'}
    >
      {/* Top security honesty pill */}
      <div className="flex max-w-md items-center gap-2 rounded-full border border-warning/35 bg-warning/10 px-4 py-1.5 text-center text-[11px] text-ink">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" />
        <span>{activeCall.encryptionLabel}</span>
      </div>

      {/* Main media / caller visual */}
      <div className="relative flex w-full max-w-2xl flex-1 flex-col items-center justify-center">
        {isVideo && activeCall.remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full max-h-[65vh] w-full rounded-3xl bg-black object-cover shadow-2xl"
          />
        ) : (
          <div className="flex flex-col items-center text-center">
            <div className="relative mb-6">
              {activeCall.state === 'ringing' && (
                <span className="animate-ops-ring absolute inset-0 rounded-full border-2 border-accent" />
              )}
              <div className="scale-150">
                <Avatar name={partnerName} src={partnerProfile?.avatarUrl} size="lg" />
              </div>
            </div>
            <h2 className="mt-4 text-2xl font-semibold text-ink">{partnerName}</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              {isIncomingRinging
                ? `Incoming ${isVideo ? 'video' : 'voice'} call…`
                : activeCall.state === 'ringing'
                  ? 'Ringing…'
                  : activeCall.state === 'connecting'
                    ? 'Connecting securely…'
                    : activeCall.state === 'failed'
                      ? activeCall.error ?? 'Call failed'
                      : formatCallDuration(elapsedSec)}
            </p>
          </div>
        )}

        {/* Hidden audio element when voice-only call has remote stream */}
        {!isVideo && activeCall.remoteStream && (
          <video ref={remoteVideoRef} autoPlay playsInline className="hidden" />
        )}

        {/* Local video preview PiP */}
        {isVideo && activeCall.localStream && (
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="absolute bottom-4 right-4 h-36 w-24 rounded-2xl border border-white/20 bg-black object-cover shadow-xl sm:h-44 sm:w-32"
          />
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4">
        {isIncomingRinging ? (
          <>
            <button
              type="button"
              onClick={hangupCall}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-danger text-white shadow-lg transition hover:brightness-110 active:scale-95"
              aria-label="Reject call"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => void answerCall()}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-success text-white shadow-lg transition hover:brightness-110 active:scale-95"
              aria-label="Accept call"
            >
              {isVideo ? <Video className="h-6 w-6" /> : <Phone className="h-6 w-6" />}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMicMute}
              className={`flex h-14 w-14 items-center justify-center rounded-full border transition ${
                activeCall.micMuted
                  ? 'border-warning/50 bg-warning/20 text-warning'
                  : 'border-border bg-surface-elevated text-ink hover:bg-surface'
              }`}
              aria-label={activeCall.micMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {activeCall.micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            {isVideo && (
              <button
                type="button"
                onClick={toggleCameraMute}
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition ${
                  activeCall.cameraMuted
                    ? 'border-warning/50 bg-warning/20 text-warning'
                    : 'border-border bg-surface-elevated text-ink hover:bg-surface'
                }`}
                aria-label={activeCall.cameraMuted ? 'Turn camera on' : 'Turn camera off'}
              >
                {activeCall.cameraMuted ? (
                  <VideoOff className="h-5 w-5" />
                ) : (
                  <Video className="h-5 w-5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={hangupCall}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-danger text-white shadow-lg transition hover:brightness-110 active:scale-95"
              aria-label="Hang up"
            >
              <PhoneOff className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
