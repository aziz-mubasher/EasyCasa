import { parseVoiceEvent, type ParsedVoiceCall } from './parse-event';
import { EASY_CASA_PHONE_E164, callChannel } from './desk-call-row';

export const BACKFILL_PHONE_ID = 'phnum_3001m9tyev9vfj685vep36bhmzxn';
/** 16 Dec 2026 00:00 Europe/Rome. */
export const BACKFILL_FROM_UNIX = Math.floor(Date.parse('2026-12-15T23:00:00Z') / 1000);
/** 19 Dec 2026 21:29 Europe/Rome, when the 030 number started being stored. */
export const BACKFILL_UNTIL_UNIX = Math.floor(Date.parse('2026-12-19T20:29:00Z') / 1000);

export type BackfillCounts = {
  total: number;
  longEnough: number;
  callbackRequested: number;
  inserted: number;
  alreadyStored: number;
  callbacksCreated: number;
};

type Store = {
  findCall(conversationId: string): Promise<{ id: string } | null>;
  insertCall(row: {
    conversationId: string;
    calledNumber: string;
    callerNumber: string | null;
    contactId: null;
    callerName: string;
    callbackPhone: string | null;
    callbackRequested: boolean;
    preferredCallbackTime: string;
    language: string;
    topic: string;
    callerRole: string;
    summary: string;
    title: string;
    durationSecs: number;
    evaluations: Record<string, string>;
    elevenlabsUrl: string;
  }): Promise<{ row: { id: string }; created: boolean }>;
  findCallbackByConversation(conversationId: string): Promise<{ id: string } | null>;
  insertCallback(row: {
    contactId: null;
    voiceCallId: string;
    conversationId: string;
    calledNumber: string;
    callbackLanguage: string;
    topic: string;
    callerRole: string;
    callerWords: string;
    ownerProfileId: string;
    backupProfileId: null;
    dueAt: string;
    status: 'requested';
  }): Promise<{ id: string }>;
  profiles(): Promise<Array<{ id: string; name: string; kind?: string }>>;
};

export function conversationEvent(detail: unknown): unknown {
  const row = detail && typeof detail === 'object' ? detail as Record<string, unknown> : {};
  if (row.type === 'post_call_transcription') return row;
  const data = row.data && typeof row.data === 'object' ? row.data : row;
  return { type: 'post_call_transcription', data };
}

export function keeperProfileId(profiles: Array<{ id: string; name: string }>): string {
  const ibrahim = profiles.find((row) => /ibrahim/i.test(row.name));
  if (ibrahim) return ibrahim.id;
  const azm = profiles.find((row) => /\bazm\b/i.test(row.name) || /^azm$/i.test(row.name));
  if (azm) return azm.id;
  return '';
}

function emptyCounts(): BackfillCounts {
  return { total: 0, longEnough: 0, callbackRequested: 0, inserted: 0, alreadyStored: 0, callbacksCreated: 0 };
}

/**
 * Dry run counts only. Apply inserts through the same parser and insertCall as the webhook.
 * It never calls the WhatsApp or email client.
 */
export async function backfillPhoneCalls(input: {
  apply: boolean;
  listIds: () => Promise<string[]>;
  fetchConversation: (id: string) => Promise<unknown>;
  store: Store;
  now?: Date;
}): Promise<BackfillCounts> {
  const counts = emptyCounts();
  const ids = await input.listIds();
  const keeper = keeperProfileId(await input.store.profiles());
  const now = input.now || new Date();
  for (const id of ids) {
    const parsed = parseVoiceEvent(conversationEvent(await input.fetchConversation(id)));
    if (parsed.kind !== 'call') continue;
    const call = parsed.call;
    if (callChannel(call.calledNumber || '') !== 'phone') continue;
    counts.total += 1;
    if (call.durationSecs >= 30) counts.longEnough += 1;
    if (call.callbackRequested) counts.callbackRequested += 1;
    if (!input.apply) continue;
    const saved = await storeCall(input.store, call);
    if (saved.created) counts.inserted += 1;
    else counts.alreadyStored += 1;
    if (!call.callbackRequested || !keeper) continue;
    const existing = await input.store.findCallbackByConversation(call.conversationId);
    if (existing) continue;
    await input.store.insertCallback({
      contactId: null,
      voiceCallId: saved.id,
      conversationId: call.conversationId,
      calledNumber: call.calledNumber || EASY_CASA_PHONE_E164,
      callbackLanguage: call.language,
      topic: call.topic,
      callerRole: call.callerRole,
      callerWords: call.preferredCallbackTime,
      ownerProfileId: keeper,
      backupProfileId: null,
      dueAt: now.toISOString(),
      status: 'requested',
    });
    counts.callbacksCreated += 1;
  }
  return counts;
}

async function storeCall(store: Store, call: ParsedVoiceCall): Promise<{ id: string; created: boolean }> {
  const saved = await store.insertCall({
    conversationId: call.conversationId,
    calledNumber: call.calledNumber || '',
    callerNumber: call.callerNumber,
    contactId: null,
    callerName: call.callerName,
    callbackPhone: call.callbackPhone,
    callbackRequested: call.callbackRequested,
    preferredCallbackTime: call.preferredCallbackTime,
    language: call.language,
    topic: call.topic,
    callerRole: call.callerRole,
    summary: call.summary,
    title: call.title,
    durationSecs: call.durationSecs,
    evaluations: call.evaluations,
    elevenlabsUrl: `https://elevenlabs.io/app/conversational-ai/history/${call.conversationId}`,
  });
  return { id: saved.row.id, created: saved.created };
}
