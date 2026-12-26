import { describe, expect, it } from 'vitest';
import {
  aggregateReactions,
  formatCallDuration,
  stripReplyFallback,
  truncatePreview,
} from '../lib/messageHelpers';

describe('Message helpers', () => {
  it('strips Matrix rich reply fallback headers cleanly', () => {
    const raw = '> <@alice:chat.example.com> Good morning!\n> miss you\n\nGood morning love!';
    expect(stripReplyFallback(raw)).toBe('Good morning love!');
    expect(stripReplyFallback('Plain message')).toBe('Plain message');
  });

  it('aggregates reactions and tracks current user reaction event ID', () => {
    const map = aggregateReactions(
      [
        { eventId: '$1', senderId: '@alice:x', targetEventId: '$msg', key: '❤️' },
        { eventId: '$2', senderId: '@bob:x', targetEventId: '$msg', key: '❤️' },
        { eventId: '$3', senderId: '@bob:x', targetEventId: '$msg', key: '😂' },
      ],
      '@bob:x'
    );
    const list = map.get('$msg')!;
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({ key: '❤️', count: 2, reactedByMe: true, myEventId: '$2' });
    expect(list[1]).toEqual({ key: '😂', count: 1, reactedByMe: true, myEventId: '$3' });
  });

  it('truncates previews and formats call duration', () => {
    expect(truncatePreview('short')).toBe('short');
    expect(truncatePreview('a'.repeat(120), 20)).toHaveLength(20);
    expect(formatCallDuration(65)).toBe('01:05');
    expect(formatCallDuration(0)).toBe('00:00');
  });
});
