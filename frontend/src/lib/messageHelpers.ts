/**
 * Pure helper functions for Matrix message formatting, reply fallback parsing,
 * timestamp formatting, and reaction aggregation.
 */

import type { ReactionSummary } from '../types/chat';

/**
 * Strips Matrix rich-reply fallback lines (`> <@user:server> text\n\n`).
 */
export function stripReplyFallback(body: string): string {
  if (!body.startsWith('> ')) return body;
  const lines = body.split('\n');
  let i = 0;
  while (i < lines.length && lines[i].startsWith('>')) {
    i++;
  }
  while (i < lines.length && lines[i].trim() === '') {
    i++;
  }
  return lines.slice(i).join('\n').trim() || body;
}

export function truncatePreview(text: string, max = 90): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function formatMessageTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatDaySeparator(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  }).format(date);
}

export function isSameCalendarDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export interface RawReactionEvent {
  eventId: string;
  senderId: string;
  targetEventId: string;
  key: string;
}

export function aggregateReactions(
  rawReactions: RawReactionEvent[],
  currentUserId: string
): Map<string, ReactionSummary[]> {
  const byEvent = new Map<string, Map<string, ReactionSummary>>();

  for (const r of rawReactions) {
    if (!r.targetEventId || !r.key) continue;
    let emojiMap = byEvent.get(r.targetEventId);
    if (!emojiMap) {
      emojiMap = new Map();
      byEvent.set(r.targetEventId, emojiMap);
    }
    const existing = emojiMap.get(r.key);
    const isMine = r.senderId.toLowerCase() === currentUserId.toLowerCase();
    if (existing) {
      existing.count += 1;
      if (isMine) {
        existing.reactedByMe = true;
        existing.myEventId = r.eventId;
      }
    } else {
      emojiMap.set(r.key, {
        key: r.key,
        count: 1,
        reactedByMe: isMine,
        myEventId: isMine ? r.eventId : undefined,
      });
    }
  }

  const out = new Map<string, ReactionSummary[]>();
  for (const [eventId, emojiMap] of byEvent.entries()) {
    out.set(eventId, Array.from(emojiMap.values()));
  }
  return out;
}

export function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
