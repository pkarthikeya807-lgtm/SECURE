import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Clock,
  Lock,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { ChatMessage } from '../types/chat';
import { formatMessageTime } from '../lib/messageHelpers';
import { EncryptedMediaItem } from './EncryptedMediaItem';

const QUICK_REACTIONS = ['❤️', '🥰', '😂', '👍', '✨', '🥺'];

interface MessageBubbleProps {
  message: ChatMessage;
  partnerName: string;
  onReply: (message: ChatMessage) => void;
  onReact: (eventId: string, emoji: string) => void;
  onDelete: (eventId: string) => void;
  onJumpToReply: (eventId: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  partnerName,
  onReply,
  onReact,
  onDelete,
  onJumpToReply,
}) => {
  const [showPicker, setShowPicker] = useState(false);

  const isMine = message.isMine;

  const statusIcon = () => {
    if (!isMine) return null;
    if (message.status === 'sending') return <Clock className="h-3 w-3 opacity-70" />;
    if (message.status === 'failed') return <AlertTriangle className="h-3 w-3 text-warning" />;
    if (message.status === 'read') return <CheckCheck className="h-3.5 w-3.5 text-white" />;
    return <Check className="h-3.5 w-3.5 opacity-80" />;
  };

  if (message.redacted) {
    return (
      <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
        <div className="rounded-2xl border border-border/70 bg-surface/50 px-3.5 py-2 text-xs italic text-ink-subtle">
          Message deleted
        </div>
      </div>
    );
  }

  return (
    <div
      id={`msg-${message.id}`}
      className={`animate-ops-fade-up group relative flex flex-col ${
        isMine ? 'items-end' : 'items-start'
      }`}
      onMouseLeave={() => setShowPicker(false)}
    >
      <div
        className={`flex max-w-[85%] items-end gap-1.5 sm:max-w-[70%] ${
          isMine ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div
          className={`relative rounded-2xl px-3.5 py-2.5 shadow-sm transition ${
            message.kind === 'image' || message.kind === 'video' ? 'p-1.5' : ''
          } ${
            message.kind === 'undecryptable'
              ? 'border border-warning/35 bg-warning/10 text-ink'
              : isMine
                ? 'ops-bubble-outgoing rounded-br-md'
                : 'rounded-bl-md border border-border/60 bg-bubble-in text-ink'
          }`}
        >
          {message.replyTo && (
            <button
              type="button"
              onClick={() => onJumpToReply(message.replyTo!.eventId)}
              className={`mb-2 block w-full rounded-xl border-l-2 px-2.5 py-1.5 text-left text-[11px] transition ${
                isMine
                  ? 'border-white/70 bg-black/15 text-white/90 hover:bg-black/25'
                  : 'border-accent bg-surface/60 text-ink-muted hover:bg-surface'
              }`}
            >
              <span className="block font-medium">
                {message.replyTo.senderId === message.senderId && isMine
                  ? 'You'
                  : message.replyTo.senderId === message.senderId
                    ? partnerName
                    : isMine
                      ? partnerName
                      : 'You'}
              </span>
              <span className="line-clamp-1 opacity-85">{message.replyTo.preview}</span>
            </button>
          )}

          {message.kind === 'image' || message.kind === 'video' ? (
            <EncryptedMediaItem message={message} />
          ) : message.kind === 'undecryptable' ? (
            <div className="flex items-start gap-2 text-xs">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
              <span>{message.body}</span>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed">
              {message.body}
            </p>
          )}

          <div
            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
              isMine ? 'text-white/75' : 'text-ink-subtle'
            } ${message.kind === 'image' || message.kind === 'video' ? 'px-1.5 pb-0.5' : ''}`}
          >
            {message.encrypted && <Lock className="h-2.5 w-2.5 opacity-60" />}
            <span>{formatMessageTime(message.timestamp)}</span>
            {statusIcon()}
          </div>
        </div>

        {/* Hover / focus message actions */}
        <div
          className={`flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 ${
            showPicker ? 'opacity-100' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="rounded-full p-1.5 text-ink-subtle transition hover:bg-surface-elevated hover:text-ink"
            aria-label="React to message"
          >
            <SmilePlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onReply(message)}
            className="rounded-full p-1.5 text-ink-subtle transition hover:bg-surface-elevated hover:text-ink"
            aria-label="Reply to message"
          >
            <Reply className="h-3.5 w-3.5" />
          </button>
          {isMine && (
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              className="rounded-full p-1.5 text-ink-subtle transition hover:bg-danger/15 hover:text-danger"
              aria-label="Delete message"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick emoji reaction popover */}
      {showPicker && (
        <div
          className={`mt-1 flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2 py-1 shadow-xl ${
            isMine ? 'mr-2' : 'ml-2'
          }`}
        >
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onReact(message.id, emoji);
                setShowPicker(false);
              }}
              className="rounded-full px-1.5 py-0.5 text-base transition hover:scale-125"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Reaction pills */}
      {message.reactions.length > 0 && (
        <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end pr-1' : 'pl-1'}`}>
          {message.reactions.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => onReact(message.id, r.key)}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${
                r.reactedByMe
                  ? 'border-accent/50 bg-accent-soft text-ink'
                  : 'border-border bg-surface-elevated text-ink-muted hover:text-ink'
              }`}
            >
              <span>{r.key}</span>
              {r.count > 1 && <span className="text-[10px] font-medium">{r.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
