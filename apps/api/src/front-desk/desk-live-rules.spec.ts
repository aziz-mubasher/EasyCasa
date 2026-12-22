import { describe, expect, it } from 'vitest';

import { liveStatus, phoneKey, windowOpen } from './desk-live-rules';

describe('Easy Casa live rules', () => {
  it('marks an unanswered inbound chat as needing a person', () => {
    expect(liveStatus({ lastInboundAt: 20, lastOutboundAt: 10, lastOutboundSource: 'ai' })).toBe('needs_human');
    expect(liveStatus({ lastInboundAt: 10, lastOutboundAt: 20, lastOutboundSource: 'operator' })).toBe('human');
    expect(liveStatus({ lastInboundAt: 10, lastOutboundAt: 20, lastOutboundSource: 'ai' })).toBe('ai');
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
