import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ImagePlus,
  Loader2,
  Lock,
  Phone,
  SendHorizontal,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Video,
  X,
} from 'lucide-react';
import { useMatrix } from '../context/MatrixContext';
import { formatDaySeparator, isSameCalendarDay, truncatePreview } from '../lib/messageHelpers';
import type { ChatMessage } from '../types/chat';
import { Avatar } from './BrandMark';
import { MessageBubble } from './MessageBubble';
import { PrivacyDashboard } from './PrivacyDashboard';
import { CallOverlay } from './CallOverlay';
import { VerificationModal } from './VerificationModal';

const COMPOSER_EMOJIS = [
  '❤️', '🥰', '😘', '😊', '😂', '🥺', '✨', '🌸', '🌙', '🤍',
  '💕', '😍', '🤗', '🎉', '🔥', '☕', '🌹', '💫', '😴', '🫶',
  '👍', '🙏', '😭', '😅',
];

export const ChatWorkspace: React.FC = () => {
  const {
    config,
    partnerProfile,
    partnerPresence,
    partnerTyping,
    messages,
    pendingUploads,
    security,
    sendMessage,
    sendMediaFile,
    toggleReaction,
    deleteMessage,
    sendTypingIndicator,
    markRoomRead,
    startCall,
  } = useMatrix();

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const partnerName = partnerProfile?.displayName ?? 'Your Partner';

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  // Auto-scroll when new messages arrive if near bottom
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distance < 180) {
      scrollToBottom(messages.length <= 2 ? 'auto' : 'smooth');
      markRoomRead();
    }
  }, [messages.length, pendingUploads.length, markRoomRead]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 220);
    if (distance < 80) markRoomRead();
  };

  const showError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Action failed.';
    setActionError(msg);
    setTimeout(() => setActionError(null), 5000);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setShowEmojiPicker(false);
    const currentReply = replyTo;
    setReplyTo(null);
    if (composerRef.current) composerRef.current.style.height = 'auto';
    try {
      await sendMessage(text, currentReply);
      scrollToBottom('smooth');
    } catch (err) {
      setDraft(text);
      showError(err);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleDraftChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
    sendTypingIndicator(Boolean(e.target.value.trim()));
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => sendTypingIndicator(false), 3000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    for (const file of files) {
      try {
        await sendMediaFile(file);
        scrollToBottom('smooth');
      } catch (err) {
        showError(err);
      }
    }
  };

  const handleJumpToReply = (eventId: string) => {
    const node = document.getElementById(`msg-${eventId}`);
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('ring-2', 'ring-accent/50', 'rounded-2xl');
    setTimeout(() => node.classList.remove('ring-2', 'ring-accent/50', 'rounded-2xl'), 1400);
  };

  const handleStartCall = async (type: 'voice' | 'video') => {
    try {
      await startCall(type, Boolean(config.elementCallUrl));
    } catch (err) {
      showError(err);
    }
  };

  const presenceLabel = partnerTyping
    ? 'typing…'
    : partnerPresence === 'online'
      ? 'Online'
      : partnerPresence === 'unavailable'
        ? 'Away'
        : 'Encrypted private chat';

  return (
    <div className="ops-ambient-glow relative flex h-full w-full flex-col safe-top safe-bottom">
      {/* Top Header */}
      <header className="z-20 flex shrink-0 items-center justify-between border-b border-border bg-surface-glass px-4 py-3 backdrop-blur-xl sm:px-6">
        <button
          type="button"
          onClick={() => setDashboardOpen(true)}
          className="flex min-w-0 items-center gap-3 text-left transition hover:opacity-90"
        >
          <Avatar
            name={partnerName}
            src={partnerProfile?.avatarUrl}
            size="md"
            presence={partnerPresence}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-[15px] font-semibold text-ink">{partnerName}</h1>
              {security.partnerVerified ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" />
              ) : (
                <Lock className="h-3.5 w-3.5 shrink-0 text-accent/80" />
              )}
            </div>
            <p className={`truncate text-xs ${partnerTyping ? 'text-accent' : 'text-ink-muted'}`}>
              {presenceLabel}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleStartCall('voice')}
            className="rounded-full p-2.5 text-ink-muted transition hover:bg-surface-elevated hover:text-ink"
            aria-label="Start voice call"
            title={config.elementCallUrl ? 'Voice call (MatrixRTC E2EE)' : 'Voice call (DTLS-SRTP WebRTC)'}
          >
            <Phone className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => void handleStartCall('video')}
            className="rounded-full p-2.5 text-ink-muted transition hover:bg-surface-elevated hover:text-ink"
            aria-label="Start video call"
            title={config.elementCallUrl ? 'Video call (MatrixRTC E2EE)' : 'Video call (DTLS-SRTP WebRTC)'}
          >
            <Video className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => setDashboardOpen(true)}
            className="rounded-full p-2.5 text-ink-muted transition hover:bg-surface-elevated hover:text-accent"
            aria-label="Open Privacy & Security dashboard"
            title="Privacy & Security"
          >
            <ShieldCheck className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Critical warning if unexpected user ever joined */}
      {security.unexpectedMembers.length > 0 && (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-danger/40 bg-danger/15 px-4 py-2.5 text-xs text-danger"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            Security alert: unexpected member(s) detected ({security.unexpectedMembers.join(', ')}).
            Sending is locked until resolved.
          </span>
        </div>
      )}

      {/* Action Error Banner */}
      {actionError && (
        <div
          role="alert"
          className="mx-auto mt-2 max-w-md rounded-full border border-danger/35 bg-danger/15 px-4 py-1.5 text-center text-xs text-danger backdrop-blur-md"
        >
          {actionError}
        </div>
      )}

      {/* Message Stream */}
      <main
        ref={listRef}
        onScroll={handleScroll}
        className="ops-scroll relative flex-1 overflow-y-auto px-3 py-5 sm:px-6"
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
          {/* Permanent encryption notice pill */}
          <div className="mb-4 flex justify-center">
            <button
              type="button"
              onClick={() => setDashboardOpen(true)}
              className="flex items-center gap-2 rounded-full border border-border bg-surface-glass px-4 py-1.5 text-[11px] text-ink-muted backdrop-blur-md transition hover:text-ink"
            >
              <Lock className="h-3 w-3 text-accent" />
              <span>
                End-to-end encrypted with Matrix Rust Crypto. Only you and {partnerName} can read
                this room.
              </span>
            </button>
          </div>

          {messages.length === 0 && pendingUploads.length === 0 && (
            <div className="my-12 flex flex-col items-center text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-3xl bg-accent-soft text-accent">
                <Lock className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-ink">Your private space is ready</p>
              <p className="mt-1 max-w-xs text-xs text-ink-muted">
                Send your first encrypted message, photo, or video. Nothing leaves your device in
                plaintext.
              </p>
            </div>
          )}

          {messages.map((msg, idx) => {
            const prev = messages[idx - 1];
            const showDay = !prev || !isSameCalendarDay(prev.timestamp, msg.timestamp);
            return (
              <React.Fragment key={msg.id}>
                {showDay && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full border border-border bg-surface/80 px-3 py-0.5 text-[10px] font-medium text-ink-subtle backdrop-blur-sm">
                      {formatDaySeparator(msg.timestamp)}
                    </span>
                  </div>
                )}
                <MessageBubble
                  message={msg}
                  partnerName={partnerName}
                  onReply={(m) => {
                    setReplyTo(m);
                    composerRef.current?.focus();
                  }}
                  onReact={(eventId, emoji) => void toggleReaction(eventId, emoji)}
                  onDelete={(eventId) => void deleteMessage(eventId)}
                  onJumpToReply={handleJumpToReply}
                />
              </React.Fragment>
            );
          })}

          {/* Pending Encrypted Uploads */}
          {pendingUploads.map((u) => (
            <div key={u.localId} className="flex justify-end">
              <div className="w-60 rounded-2xl border border-border bg-surface-elevated p-3 text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate text-ink">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                    <span className="truncate">
                      {u.error ? 'Upload failed' : `Encrypting & uploading ${u.kind}…`}
                    </span>
                  </span>
                  {!u.error && <span className="text-[10px] text-ink-subtle">{u.percent}%</span>}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      u.error ? 'bg-danger' : 'bg-gradient-to-r from-accent to-violet'
                    }`}
                    style={{ width: `${u.error ? 100 : Math.max(u.percent, 8)}%` }}
                  />
                </div>
                {u.error && <p className="mt-1.5 text-[10px] text-danger">{u.error}</p>}
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Scroll to bottom FAB */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          className="absolute bottom-24 right-5 z-10 rounded-full border border-border bg-surface-elevated p-2.5 text-ink shadow-xl transition hover:text-accent"
          aria-label="Scroll to latest message"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Composer */}
      <footer className="relative z-20 shrink-0 border-t border-border bg-surface-glass px-3 py-3 backdrop-blur-xl sm:px-6">
        <div className="mx-auto max-w-3xl">
          {replyTo && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border-l-2 border-accent bg-surface-elevated px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-accent">
                  Replying to {replyTo.isMine ? 'yourself' : partnerName}
                </p>
                <p className="truncate text-ink-muted">
                  {replyTo.kind === 'image'
                    ? 'Photo'
                    : replyTo.kind === 'video'
                      ? 'Video'
                      : truncatePreview(replyTo.body)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="rounded-full p-1 text-ink-subtle hover:bg-surface hover:text-ink"
                aria-label="Cancel reply"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {showEmojiPicker && (
            <div className="mb-2 grid grid-cols-8 gap-1 rounded-2xl border border-border bg-surface-elevated p-2.5 shadow-xl sm:grid-cols-12">
              {COMPOSER_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setDraft((prev) => prev + emoji);
                    composerRef.current?.focus();
                  }}
                  className="rounded-lg py-1 text-xl transition hover:scale-110 hover:bg-surface"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSend} className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 rounded-full p-2.5 text-ink-muted transition hover:bg-surface-elevated hover:text-accent"
              aria-label="Attach encrypted photo or video"
              title="Send encrypted photo or video"
            >
              <ImagePlus className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="shrink-0 rounded-full p-2.5 text-ink-muted transition hover:bg-surface-elevated hover:text-accent"
              aria-label="Toggle emoji picker"
            >
              <Smile className="h-5 w-5" />
            </button>

            <textarea
              ref={composerRef}
              rows={1}
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleKeyDown}
              placeholder="Write an encrypted message…"
              className="max-h-32 flex-1 resize-none rounded-2xl border border-border bg-surface-elevated/90 px-4 py-2.5 text-[14.5px] text-ink placeholder:text-ink-subtle outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
            />

            <button
              type="submit"
              disabled={!draft.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-violet text-white shadow-md shadow-accent/20 transition hover:brightness-110 active:scale-95 disabled:opacity-35"
              aria-label="Send encrypted message"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </form>
        </div>
      </footer>

      {/* Overlays & Modals */}
      <PrivacyDashboard open={dashboardOpen} onClose={() => setDashboardOpen(false)} />
      <VerificationModal />
      <CallOverlay />
    </div>
  );
};
