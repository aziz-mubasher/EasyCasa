import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, isNull } from 'drizzle-orm';

import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import { crmContacts, waInboundMessages, waThreadOutbound } from '../db/schema';
import type { DeskGrant } from '../callbacks/callbacks.desk-grant';
import { WhatsAppCloudClient } from '../whatsapp/whatsapp-cloud.client';
import { formatPhone, toE164 } from './desk-contact';
import { listWhatsappChats } from './desk-eleven-chats';
import { liveSince, liveStatus, phoneKey, windowOpen } from './desk-live-rules';
import { frontDeskVisible, mapEasyCasaContact } from './desk-stage';

function grantOk(grant: DeskGrant | null): grant is DeskGrant {
  return Boolean(grant && grant.line === 'easycasa' && (grant.role === 'admin' || grant.role === 'agent'));
}

@Injectable()
export class DeskLiveService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
    private readonly cloud: WhatsAppCloudClient,
  ) {}

  async list(grant: DeskGrant | null, now = Date.now()) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const since = liveSince(now);
    const livePhone = String(this.config.WHATSAPP_LIVE_PHONE_NUMBER_ID || '').trim();
    const [inbound, outbound, chats, contacts] = await Promise.all([
      this.db.select({
        waId: waInboundMessages.waId,
        receivedAt: waInboundMessages.receivedAt,
        windowExpiresAt: waInboundMessages.windowExpiresAt,
        phoneNumberId: waInboundMessages.phoneNumberId,
      }).from(waInboundMessages).where(gte(waInboundMessages.receivedAt, since)).orderBy(desc(waInboundMessages.receivedAt)).limit(400),
      this.db.select({
        waId: waThreadOutbound.waId,
        sentAt: waThreadOutbound.sentAt,
        source: waThreadOutbound.source,
      }).from(waThreadOutbound).where(gte(waThreadOutbound.sentAt, since)).orderBy(desc(waThreadOutbound.sentAt)).limit(400),
      listWhatsappChats(this.config, now),
      this.db.select({
        id: crmContacts.id,
        fullName: crmContacts.fullName,
        phone: crmContacts.phone,
        locale: crmContacts.locale,
        deskLanguage: crmContacts.deskLanguage,
        deskStage: crmContacts.deskStage,
        createdAt: crmContacts.createdAt,
        updatedAt: crmContacts.updatedAt,
      }).from(crmContacts).where(isNull(crmContacts.deletedAt)),
    ]);
    const byPhone = new Map<string, (typeof contacts)[number]>();
    for (const contact of contacts) {
      const key = phoneKey(contact.phone);
      if (key && !byPhone.has(key)) byPhone.set(key, contact);
    }
    type Acc = { lastInboundAt: number; lastOutboundAt: number; lastOutboundSource: string; windowExpiresAt: Date | null; at: number };
    const acc = new Map<string, Acc>();
    const touch = (phone: string) => {
      const key = phoneKey(phone);
      if (!key) return null;
      const current = acc.get(key) || { lastInboundAt: 0, lastOutboundAt: 0, lastOutboundSource: '', windowExpiresAt: null, at: 0 };
      acc.set(key, current);
      return current;
    };
    for (const row of inbound) {
      if (livePhone && row.phoneNumberId && row.phoneNumberId !== livePhone) continue;
      const current = touch(row.waId);
      if (!current) continue;
      const at = row.receivedAt.getTime();
      if (at >= current.lastInboundAt) {
        current.lastInboundAt = at;
        current.windowExpiresAt = row.windowExpiresAt;
      }
      if (at > current.at) current.at = at;
    }
    for (const row of outbound) {
      const current = touch(row.waId);
      if (!current) continue;
      const at = row.sentAt.getTime();
      if (at >= current.lastOutboundAt) {
        current.lastOutboundAt = at;
        current.lastOutboundSource = row.source || '';
      }
      if (at > current.at) current.at = at;
    }
    for (const chat of chats) {
      const at = chat.at ? new Date(chat.at).getTime() : 0;
      if (!at || at < since.getTime()) continue;
      const current = touch(chat.phone);
      if (!current) continue;
      if (at > current.lastOutboundAt && at >= current.lastInboundAt) {
        current.lastOutboundAt = at;
        current.lastOutboundSource = 'ai';
      }
      if (at > current.at) current.at = at;
    }
    const rows = [];
    for (const [key, item] of acc) {
      const contact = byPhone.get(key);
      if (!contact) continue;
      const mapped = mapEasyCasaContact({ updatedAt: contact.updatedAt, createdAt: contact.createdAt });
      const stored = String(contact.deskStage || '');
      const stage = stored || mapped.deskStage;
      const hidden = stored ? false : mapped.hidden;
      if (!frontDeskVisible(stage, hidden)) continue;
      const status = liveStatus({ ...item, now });
      rows.push({
        id: 'chat:' + contact.id,
        kind: 'chat',
        line_id: 'easycasa',
        lead_id: contact.id,
        name: contact.fullName || '',
        phone_display: formatPhone(contact.phone),
        phone_e164: toE164(contact.phone),
        language: contact.deskLanguage || contact.locale || '',
        agent: status === 'ai' ? 'AI' : '',
        at: new Date(item.at).toISOString(),
        status,
        window_open: windowOpen(item.windowExpiresAt, now),
        desk_stage: stage,
        can_take_over: false,
        reply_open: false,
      });
    }
    rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return {
      status: 200,
      body: {
        ok: true,
        line_id: 'easycasa',
        rows,
        needs_human: rows.filter((row) => row.status === 'needs_human').length,
      },
    };
  }

  async action(grant: DeskGrant | null, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const action = String(body.action || '');
    if (action === 'take_over' || action === 'give_back') {
      return { status: 409, body: { ok: false, error: 'takeover-unavailable' } };
    }
    if (action === 'send') {
      return { status: 409, body: { ok: false, error: 'reply-unavailable' } };
    }
    if (action !== 'send') return { status: 400, body: { ok: false, error: 'unknown-action' } };
    const leadId = String(body.lead_id || '');
    const text = String(body.text || '').trim();
    if (!text || text.length > 1000) return { status: 400, body: { ok: false, error: 'text-required' } };
    if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { status: 404, body: { ok: false, error: 'missing' } };
    const [contact] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, leadId), isNull(crmContacts.deletedAt)));
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    const mapped = mapEasyCasaContact({ updatedAt: contact.updatedAt, createdAt: contact.createdAt });
    const stored = String(contact.deskStage || '');
    const stage = stored || mapped.deskStage;
    const hidden = stored ? false : mapped.hidden;
    if (!frontDeskVisible(stage, hidden)) return { status: 404, body: { ok: false, error: 'missing' } };
    const key = phoneKey(contact.phone);
    const inbound = await this.db.select({
      waId: waInboundMessages.waId,
      windowExpiresAt: waInboundMessages.windowExpiresAt,
      receivedAt: waInboundMessages.receivedAt,
    }).from(waInboundMessages).where(gte(waInboundMessages.receivedAt, new Date(Date.now() - 24 * 60 * 60 * 1000))).orderBy(desc(waInboundMessages.receivedAt));
    const latest = inbound.find((row) => phoneKey(row.waId) === key);
    if (!windowOpen(latest?.windowExpiresAt)) return { status: 409, body: { ok: false, error: 'window-closed' } };
    const livePhone = String(this.config.WHATSAPP_LIVE_PHONE_NUMBER_ID || '').trim();
    if (!livePhone) return { status: 409, body: { ok: false, error: 'sender-missing' } };
    const sent = await this.cloud.sendTextFrom(livePhone, toE164(contact.phone) || String(contact.phone || ''), text);
    if (!sent.ok) return { status: 502, body: { ok: false, error: 'send-failed' } };
    const waId = String(contact.phone || '').replace(/\D/g, '');
    await this.db.insert(waThreadOutbound).values({
      waId,
      providerMessageId: sent.messageId || null,
      body: text,
      windowOpen: true,
      source: 'desk',
      sentAt: new Date(),
    });
    return { status: 200, body: { ok: true, sent: true } };
  }
}
