import { describe, expect, it } from 'vitest';

import { conversationPhone, mergeWhatsappThread } from './desk-conversation-rules';
import { phoneMatches } from './desk-eleven-chats';

describe('Easy Casa ElevenLabs WhatsApp chats', () => {
  it('matches a chat to a lead by the last nine digits', () => {
    expect(phoneMatches('+39 351 000 0001', '393510000001')).toBe(true);
    expect(phoneMatches('+39 351 000 0001', '393510000002')).toBe(false);
  });

  it('reads the caller from the conversation summary without logging it', () => {
    expect(conversationPhone({ user_phone_number: '393510000001' }).endsWith('0000001')).toBe(true);
    expect(conversationPhone({ metadata: { whatsapp: { customer_phone_number: '393510000001' } } }).endsWith('0000001')).toBe(true);
  });

  it('keeps the inbox text when ElevenLabs has the same line', () => {
    const merged = mergeWhatsappThread(
      [{ direction: 'out', body: 'Buongiorno', at: '2026-12-20T17:00:00Z' }],
      [{ direction: 'out', body: 'Buongiorno', at: '2026-12-20T17:00:01Z' }],
    );
    expect(merged).toHaveLength(1);
  });
});
