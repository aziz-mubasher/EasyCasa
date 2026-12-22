import { describe, expect, it } from 'vitest';

import { chatLastAt, liveStatus, phoneKey, windowOpen } from './desk-live-rules';

describe('Easy Casa live rules', () => {
  it('waits two minutes before an unanswered chat needs a person', () => {
    const now = 200_000;
    expect(liveStatus({ lastInboundAt: now - 30_000, lastOutboundAt: 10, lastOutboundSource: 'ai', now })).toBe('ai');
    expect(liveStatus({ lastInboundAt: now - 120_000, lastOutboundAt: 10, lastOutboundSource: 'ai', now })).toBe('needs_human');
    expect(liveStatus({ lastInboundAt: 10, lastOutboundAt: 20, lastOutboundSource: 'operator', now })).toBe('human');
    expect(liveStatus({ lastInboundAt: 10, lastOutboundAt: 20, lastOutboundSource: 'ai', now })).toBe('ai');
    expect(liveStatus({ lastInboundAt: now - 10_000, lastOutboundAt: now, askedForPerson: true, now })).toBe('needs_human');
  });

  it('uses the last message time, not the chat start', () => {
    expect(chatLastAt(1_700_000_000, 90)).toBe(new Date(1_700_000_090_000).toISOString());
  });

  it('closes the reply window at the stored expiry', () => {
    const now = Date.parse('2026-12-22T10:00:00Z');
    expect(windowOpen('2026-12-22T10:00:01Z', now)).toBe(true);
    expect(windowOpen('2026-12-22T09:59:59Z', now)).toBe(false);
  });

  it('matches a phone by its last nine digits', () => {
    expect(phoneKey('+39 333 000 1111')).toBe('330001111');
  });
});
