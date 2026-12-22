import { describe, expect, it } from 'vitest';

import {
  callFlags,
  calledChip,
  channelFromCalled,
  channelsForLead,
  dedupeMessages,
  filterCallLog,
  mergeWhatsappThread,
  isSilviTransfer,
  lineOwnsCalled,
  stripSilviTurns,
} from './desk-conversation-rules';

describe('Easy Casa Front Desk conversation rules', () => {
  it('keeps 6605 and 5528 and hides 1369, 5545 and Banks numbers', () => {
    expect(lineOwnsCalled('+393793306605')).toBe(true);
    expect(lineOwnsCalled('390308995528')).toBe(true);
    expect(lineOwnsCalled('+393793111369')).toBe(false);
    expect(lineOwnsCalled('390308995545')).toBe(false);
    expect(lineOwnsCalled('+393792749294')).toBe(false);
    expect(lineOwnsCalled('')).toBe(false);
    expect(lineOwnsCalled('390308995528')).toBe(true);
  });

  it('flags a 10 second 030 call as short', () => {
    expect(callFlags({ durationSecs: 10 })).toEqual(['short']);
    expect(calledChip('390308995528')).toBe('Locale 030 899 5528');
    expect(channelFromCalled('390308995528')).toBe('local_030');
    expect(channelFromCalled('393793306605')).toBe('whatsapp_call');
    expect(channelsForLead({ calledNumbers: ['390308995528'], hasWhatsappCall: true })).toEqual(['whatsapp_call', 'local_030']);
    expect(channelsForLead({})).toEqual(['form_other']);
  });

  it('treats a Silvi transfer as a label-only call', () => {
    expect(isSilviTransfer({ summary: 'Trasferito a Silvi' })).toBe(true);
    const cleaned = stripSilviTurns([
      { role: 'agent', agent: 'Sara', text: 'Buongiorno' },
      { role: 'agent', agent: 'Silvi', text: 'credit field' },
    ]);
    expect(cleaned.transferred).toBe(true);
    expect(cleaned.turns).toHaveLength(1);
  });

  it('keeps one copy per conversation and Meta message id', () => {
    const rows = dedupeMessages([
      { conversation_id: 'conv_1', provider_message_id: 'wamid.1', body: 'ciao' },
      { conversation_id: 'conv_1', provider_message_id: 'wamid.1', body: 'again' },
    ]);
    expect(rows).toHaveLength(1);
  });

  it('lets the inbox copy win and keeps each message once', () => {
    const merged = mergeWhatsappThread(
      [{ direction: 'in', body: 'Ciao', at: '2026-12-20T16:26:00Z' }],
      [
        { direction: 'in', body: 'Ciao', at: '2026-12-20T16:26:02Z' },
        { direction: 'out', role: 'agent', body: 'Buongiorno', at: '2026-12-20T16:26:05Z' },
      ],
    );
    expect(merged.map((row) => row.body)).toEqual(['Ciao', 'Buongiorno']);
  });

  it('never returns a Banks chip on the Easy Casa log filter', () => {
    const rows = filterCallLog([
      { chip: 'Locale 030 899 5528', flags: ['short'], agent: 'Sara', at: '2026-12-21T09:00:00Z' },
      { chip: 'WhatsApp 6605', flags: [], agent: 'Sara', at: '2026-12-21T09:00:00Z' },
    ], { flag: 'short' });
    expect(rows).toHaveLength(1);
    expect(String(rows[0].chip)).not.toMatch(/9294|5538/);
  });
});
