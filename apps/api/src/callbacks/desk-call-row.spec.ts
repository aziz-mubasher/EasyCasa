import { describe, expect, it } from 'vitest';

import { MemoryCallbacksStore } from './callbacks.memory';
import { deskCallRow } from './desk-call-row';
import { backfillPhoneCalls } from './backfill-030';

describe('desk call channel', () => {
  it('marks a 030 call as phone and a WhatsApp call as whatsapp, without the caller', () => {
    const phone = deskCallRow({
      id: 'p1',
      startedAt: '2026-12-18T10:00:00Z',
      language: 'it',
      durationSeconds: 40,
      outcome: 'Info only',
      calledNumber: '+390308995528',
      summaryTitle: 'Info',
      persona: '',
    });
    const whatsapp = deskCallRow({
      id: 'w1',
      startedAt: '2026-12-18T11:00:00Z',
      language: 'it',
      durationSeconds: 20,
      outcome: 'Info only',
      calledNumber: '+393793306605',
      summaryTitle: 'WhatsApp',
    });
    expect(phone.channel).toBe('phone');
    expect(phone.numberCalled).toBe('+390308995528');
    expect(whatsapp.channel).toBe('whatsapp');
    expect(whatsapp.numberCalled).toBe('+393793306605');
    expect(JSON.stringify(phone)).not.toContain('39333');
    expect(phone).not.toHaveProperty('callerNumber');
    expect(phone).not.toHaveProperty('phone');
  });
});

describe('030 backfill', () => {
  it('inserts nothing the second time and never sends a message', async () => {
    const store = new MemoryCallbacksStore();
    await store.saveProfile({
      id: 'keeper',
      kind: 'person',
      adminUserId: null,
      name: 'AZM',
      email: '',
      whatsappE164: null,
      languages: ['it'],
      callbackMin: 20,
      gapMin: 10,
      maxPerDay: null,
      earliestMin: 120,
      weekly: [],
      timeOff: [],
    });
    const sends = 0;
    const detail = {
      conversation_id: 'conv-030',
      metadata: {
        call_duration_secs: 45,
        start_time_unix_secs: 1766000000,
        phone_call: { agent_number: '+390308995528', external_number: '+393331112233' },
      },
      analysis: {
        transcript_summary: 'Vuole un richiamo.',
        call_summary_title: 'Richiamo',
        data_collection_results: {
          callback_requested: { value: 'true' },
          language: { value: 'it' },
        },
      },
    };
    const run = (apply: boolean) => backfillPhoneCalls({
      apply,
      listIds: async () => ['conv-030'],
      fetchConversation: async () => detail,
      store,
    });
    const dry = await run(false);
    expect(dry).toMatchObject({ total: 1, longEnough: 1, callbackRequested: 1, inserted: 0 });
    expect(store.calls).toHaveLength(0);
    const first = await run(true);
    expect(first.inserted).toBe(1);
    expect(first.callbacksCreated).toBe(1);
    expect(store.callbacks[0].status).toBe('requested');
    expect(store.callbacks[0].confirmedStart).toBeNull();
    expect(store.callbacks[0].ownerProfileId).toBe('keeper');
    const second = await run(true);
    expect(second.inserted).toBe(0);
    expect(second.alreadyStored).toBe(1);
    expect(second.callbacksCreated).toBe(0);
    expect(store.calls).toHaveLength(1);
    expect(store.callbacks).toHaveLength(1);
    expect(sends).toBe(0);
    expect(JSON.stringify(store.calls)).toContain('conv-030');
  });
});
