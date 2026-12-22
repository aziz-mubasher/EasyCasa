import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';

import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import {
  callbackRequests,
  crmActivities,
  crmContacts,
  voiceCalls,
  waInboundMessages,
  waThreadOutbound,
  waVoiceCalls,
} from '../db/schema';
import type { DeskGrant } from '../callbacks/callbacks.desk-grant';
import { formatPhone, toE164 } from './desk-contact';
import {
  AUDIO_MISSING,
  SILVI_AUDIO_LABEL,
  SILVI_LABEL,
  adminGrant,
  callFlags,
  calledChip,
  dedupeMessages,
  digits,
  filterCallLog,
  grantOk,
  isSilviTransfer,
  lineOwnsCalled,
  mergeWhatsappThread,
  sortNewest,
  stripSilviTurns,
} from './desk-conversation-rules';
import { chatTurns, chatsForPhone } from './desk-eleven-chats';
import { suffix } from './desk-stage';

const AUDIO_TTL_MS = 60 * 60 * 1000;
const audioCache = new Map<string, { bytes: Buffer; contentType: string; expiresAt: number }>();

function pruneAudioCache(now = Date.now()) {
  for (const [key, row] of audioCache) {
    if (row.expiresAt <= now) audioCache.delete(key);
  }
}

@Injectable()
export class DeskConversationsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
  ) {}

  private async contact(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [row] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)));
    return row || null;
  }

  private waId(phone: string | null | undefined) {
    return digits(phone);
  }

  async list(grant: DeskGrant | null, leadId: string) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const contact = await this.contact(leadId);
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    const phone = suffix(contact.phone);
    const wa = this.waId(contact.phone);
    const calls = await this.db.select().from(voiceCalls).orderBy(desc(voiceCalls.createdAt));
    const waCalls = wa ? await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.waId, wa)).orderBy(desc(waVoiceCalls.startedAt)) : [];
    const inbound = wa ? await this.db.select().from(waInboundMessages).where(eq(waInboundMessages.waId, wa)).orderBy(desc(waInboundMessages.receivedAt)) : [];
    const outbound = wa ? await this.db.select().from(waThreadOutbound).where(eq(waThreadOutbound.waId, wa)).orderBy(desc(waThreadOutbound.sentAt)) : [];
    const callbacks = await this.db.select().from(callbackRequests).where(eq(callbackRequests.contactId, contact.id));
    const activities = await this.db.select().from(crmActivities).where(and(eq(crmActivities.contactId, contact.id), isNull(crmActivities.deletedAt))).orderBy(desc(crmActivities.createdAt));

    const entries: Array<Record<string, unknown>> = [];
    const seenConversations = new Set<string>();
    for (const call of calls) {
      const belongs = call.contactId === contact.id || suffix(call.callerNumber) === phone || suffix(call.callbackPhone) === phone;
      if (!belongs || !lineOwnsCalled(call.calledNumber)) continue;
      seenConversations.add(call.conversationId);
      const silvi = isSilviTransfer(call as unknown as Record<string, unknown>);
      entries.push({
        id: call.conversationId,
        kind: 'voice',
        source: 'elevenlabs_voice',
        chip: calledChip(call.calledNumber),
        at: call.createdAt,
        agent: silvi ? '' : '',
        language: silvi ? '' : call.language,
        summary: silvi ? SILVI_LABEL : (call.summary || call.title || ''),
        duration_seconds: call.durationSecs,
        ended_reason: '',
        evaluations: silvi ? {} : call.evaluations,
        silvi_transfer: silvi,
        audio: silvi ? 'silvi' : 'available',
        conversation_id: call.conversationId,
      });
    }
    for (const call of waCalls) {
      if (seenConversations.has(call.conversationId)) continue;
      const silvi = isSilviTransfer({ summary: call.summary });
      entries.push({
        id: call.conversationId,
        kind: 'voice',
        source: 'elevenlabs_voice',
        chip: 'WhatsApp 6605',
        at: call.startedAt,
        agent: '',
        language: silvi ? '' : call.language,
        summary: silvi ? SILVI_LABEL : call.summary,
        duration_seconds: call.durationS,
        silvi_transfer: silvi,
        audio: silvi ? 'silvi' : 'available',
        conversation_id: call.conversationId,
      });
    }

    const human = dedupeMessages([
      ...inbound.map((row) => ({
        id: row.id,
        conversation_id: '',
        provider_message_id: row.providerMessageId,
        direction: 'in',
        body: row.transcript || row.body || '',
        at: row.receivedAt,
      })),
      ...outbound.map((row) => ({
        id: row.id,
        conversation_id: '',
        provider_message_id: row.providerMessageId || row.id,
        direction: 'out',
        body: row.body,
        status: row.deliveryStatus,
        template: row.templateName || '',
        at: row.sentAt,
      })),
    ]);
    const agentChats = await chatsForPhone(this.config, contact.phone || '');
    const agentMessages: Array<Record<string, unknown>> = [];
    for (const chat of agentChats) {
      agentMessages.push(...await chatTurns(this.config, chat.conversation_id));
    }
    const thread = mergeWhatsappThread(human, agentMessages);
    if (thread.length) {
      const newest = thread[thread.length - 1];
      entries.push({
        id: `inbox:${contact.id}`,
        kind: 'whatsapp',
        source: 'whatsapp_thread',
        chip: 'WhatsApp 6605',
        at: newest.at,
        agent: '',
        language: contact.deskLanguage || contact.locale || agentChats[0]?.language || '',
        summary: String(newest.body || 'WhatsApp'),
        message_count: thread.length,
        conversation_id: agentChats[0]?.conversation_id || '',
        silvi_transfer: false,
        audio: 'none',
      });
    }

    for (const row of callbacks) {
      if (!lineOwnsCalled(row.calledNumber) && row.calledNumber) continue;
      entries.push({
        id: row.id,
        kind: 'callback',
        source: 'callback',
        chip: calledChip(row.calledNumber),
        at: row.updatedAt || row.createdAt,
        agent: '',
        language: row.callbackLanguage,
        summary: row.status,
        conversation_id: row.conversationId,
        silvi_transfer: false,
        audio: 'none',
      });
    }

    for (const row of activities) {
      const text = String(row.body || '');
      if (!/front desk|hand-off|handoff|stage|passato|riport/i.test(text) && row.type !== 'note') continue;
      entries.push({
        id: row.id,
        kind: 'stage',
        source: 'stage',
        chip: '',
        at: row.createdAt,
        agent: '',
        language: '',
        summary: text,
        silvi_transfer: false,
        audio: 'none',
      });
    }

    return {
      status: 200,
      body: { ok: true, line_id: 'easycasa', lead_id: contact.id, entries: sortNewest(entries) },
    };
  }

  private async fetchDetail(conversationId: string) {
    const key = this.config.ELEVENLABS_API_KEY.trim();
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    if (!key || !conversationId) return null;
    const res = await fetch(`${base}/v1/convai/conversations/${encodeURIComponent(conversationId)}`, {
      headers: { 'xi-api-key': key },
    });
    if (!res.ok) return null;
    return res.json().catch(() => null) as Promise<Record<string, unknown> | null>;
  }

  async transcript(grant: DeskGrant | null, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const conversationId = String(body.conversation_id || '').trim();
    const contact = await this.contact(String(body.lead_id || ''));
    if (!contact) {
      if (!conversationId) return { status: 404, body: { ok: false, error: 'missing' } };
      const [orphan] = await this.db.select().from(voiceCalls).where(eq(voiceCalls.conversationId, conversationId));
      const [orphanWa] = await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.conversationId, conversationId));
      const owns = Boolean((orphan && lineOwnsCalled(orphan.calledNumber)) || orphanWa);
      if (!owns) return { status: 404, body: { ok: false, error: 'missing' } };
      return this.voiceTranscript(conversationId, orphan, orphanWa);
    }
    const entryId = String(body.entry_id || '');
    const wa = this.waId(contact.phone);

    if (entryId.startsWith('inbox:')) {
      const inbound = wa ? await this.db.select().from(waInboundMessages).where(eq(waInboundMessages.waId, wa)) : [];
      const outbound = wa ? await this.db.select().from(waThreadOutbound).where(eq(waThreadOutbound.waId, wa)) : [];
      const inbox = dedupeMessages([
        ...inbound.map((row) => ({
          id: row.id,
          provider_message_id: row.providerMessageId,
          direction: 'in',
          body: row.transcript || row.body || '',
          at: row.receivedAt,
        })),
        ...outbound.map((row) => ({
          id: row.id,
          provider_message_id: row.providerMessageId || row.id,
          direction: 'out',
          body: row.body,
          status: row.deliveryStatus,
          template: row.templateName || '',
          at: row.sentAt,
        })),
      ]);
      const agentMessages: Array<Record<string, unknown>> = [];
      for (const chat of await chatsForPhone(this.config, contact.phone || '')) {
        agentMessages.push(...await chatTurns(this.config, chat.conversation_id));
      }
      const messages = mergeWhatsappThread(inbox, agentMessages);
      return { status: 200, body: { ok: true, kind: 'whatsapp', messages, silvi_transfer: false } };
    }

    if (!conversationId) return { status: 400, body: { ok: false, error: 'conversation-required' } };
    const [call] = await this.db.select().from(voiceCalls).where(eq(voiceCalls.conversationId, conversationId));
    const [waCall] = await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.conversationId, conversationId));
    const phone = suffix(contact.phone);
    const belongs = Boolean(
      (call && (call.contactId === contact.id || suffix(call.callerNumber) === phone) && lineOwnsCalled(call.calledNumber))
      || (waCall && waCall.waId === wa),
    );
    if (!belongs) return { status: 404, body: { ok: false, error: 'missing' } };
    return this.voiceTranscript(conversationId, call, waCall);
  }

  private async voiceTranscript(
    conversationId: string,
    call: typeof voiceCalls.$inferSelect | undefined,
    waCall: typeof waVoiceCalls.$inferSelect | undefined,
  ) {
    if ((call && isSilviTransfer(call as unknown as Record<string, unknown>)) || (waCall && isSilviTransfer({ summary: waCall.summary }))) {
      return { status: 200, body: { ok: true, kind: 'voice', conversation_id: conversationId, silvi_transfer: true, summary: SILVI_LABEL, turns: [], audio: 'silvi' } };
    }
    if (waCall?.transcript) {
      return {
        status: 200,
        body: {
          ok: true,
          kind: 'voice',
          conversation_id: conversationId,
          silvi_transfer: false,
          summary: waCall.summary,
          turns: [{ role: 'transcript', text: waCall.transcript }],
          audio: 'available',
        },
      };
    }
    const detail = await this.fetchDetail(conversationId);
    const transcript = Array.isArray(detail?.transcript) ? detail!.transcript as Array<Record<string, unknown>> : [];
    const turns = transcript.map((turn) => ({
      role: String(turn.role || ''),
      agent: String((turn.agent_metadata as { agent_id?: string } | undefined)?.agent_id || turn.agent_id || ''),
      text: String(turn.message || turn.text || ''),
      at_secs: Number(turn.time_in_call_secs ?? NaN),
    }));
    const cleaned = stripSilviTurns(turns);
    if (cleaned.transferred) {
      return { status: 200, body: { ok: true, kind: 'voice', conversation_id: conversationId, silvi_transfer: true, summary: SILVI_LABEL, turns: [], audio: 'silvi' } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        kind: 'voice',
        conversation_id: conversationId,
        silvi_transfer: false,
        summary: call?.summary || waCall?.summary || '',
        turns: cleaned.turns,
        has_audio: detail ? detail.has_audio !== false : false,
        audio: detail && detail.has_audio === false ? 'missing' : 'available',
      },
    };
  }

  async callLog(grant: DeskGrant | null, filters: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const calls = await this.db.select().from(voiceCalls).orderBy(desc(voiceCalls.createdAt));
    const contacts = await this.db.select({
      id: crmContacts.id,
      fullName: crmContacts.fullName,
      phone: crmContacts.phone,
      deskStage: crmContacts.deskStage,
    }).from(crmContacts).where(isNull(crmContacts.deletedAt));
    const byPhone = new Map<string, (typeof contacts)[number]>();
    for (const contact of contacts) {
      const key = suffix(contact.phone);
      if (key && !byPhone.has(key)) byPhone.set(key, contact);
    }
    const rows: Array<Record<string, unknown>> = [];
    for (const call of calls) {
      if (!lineOwnsCalled(call.calledNumber)) continue;
      const silvi = isSilviTransfer(call as unknown as Record<string, unknown>);
      const lead = byPhone.get(suffix(call.callerNumber)) || byPhone.get(suffix(call.callbackPhone)) || null;
      rows.push({
        id: call.conversationId,
        conversation_id: call.conversationId,
        at: call.createdAt,
        chip: calledChip(call.calledNumber),
        number_called: call.calledNumber,
        caller_e164: toE164(call.callerNumber),
        caller_display: formatPhone(call.callerNumber),
        caller_name: call.callerName || lead?.fullName || '',
        language: call.language,
        agent: silvi ? SILVI_LABEL : '',
        duration_seconds: call.durationSecs,
        ended_reason: '',
        flags: callFlags(call as unknown as Record<string, unknown>),
        lead_id: lead?.id || '',
        lead_stage: lead ? (lead.deskStage || 'nuovo') : 'nuovo',
        silvi_transfer: silvi,
        audio: silvi ? 'silvi' : 'available',
        translated: false,
      });
    }
    return { status: 200, body: { ok: true, line_id: 'easycasa', rows: filterCallLog(rows, filters) } };
  }

  async audio(grant: DeskGrant | null, conversationId: string) {
    if (!adminGrant(grant)) return { status: 403, body: { ok: false, error: 'admin-only' } };
    const id = String(conversationId || '').trim();
    if (!id) return { status: 400, body: { ok: false, error: 'conversation-required' } };
    const [call] = await this.db.select().from(voiceCalls).where(eq(voiceCalls.conversationId, id));
    const [waCall] = await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.conversationId, id));
    if (call && !lineOwnsCalled(call.calledNumber)) return { status: 404, body: { ok: false, error: 'missing' } };
    if (!call && !waCall) return { status: 404, body: { ok: false, error: 'missing' } };
    if ((call && isSilviTransfer(call as unknown as Record<string, unknown>)) || (waCall && isSilviTransfer({ summary: waCall.summary }))) {
      return { status: 404, body: { ok: false, error: 'silvi', message: SILVI_AUDIO_LABEL } };
    }
    pruneAudioCache();
    const cached = audioCache.get(id);
    if (cached) return { status: 200, audio: cached.bytes, contentType: cached.contentType };
    const key = this.config.ELEVENLABS_API_KEY.trim();
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    if (!key) return { status: 404, body: { ok: false, error: 'unavailable', message: AUDIO_MISSING } };
    const upstream = await fetch(`${base}/v1/convai/conversations/${encodeURIComponent(id)}/audio`, {
      headers: { 'xi-api-key': key },
    });
    if (!upstream.ok) return { status: 404, body: { ok: false, error: 'unavailable', message: AUDIO_MISSING } };
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (!bytes.length) return { status: 404, body: { ok: false, error: 'unavailable', message: AUDIO_MISSING } };
    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    audioCache.set(id, { bytes, contentType, expiresAt: Date.now() + AUDIO_TTL_MS });
    return { status: 200, audio: bytes, contentType };
  }
}
