import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { FrontDeskStage } from '@easycasa/shared';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import {
  callbackRequests,
  crmAuditLog,
  crmB4aReferrals,
  crmContacts,
  voiceCalls,
  waContacts,
  waVoiceCalls,
} from '../db/schema';
import type {
  DeskConversation,
  DeskLeadPatch,
  DeskLeadRecord,
  DeskLeadsStore,
} from './desk-leads.types';

type ContactRow = typeof crmContacts.$inferSelect;

function toRecord(row: ContactRow): DeskLeadRecord {
  return {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    locale: row.locale,
    source: row.source,
    deskE164: row.deskE164,
    deskStage: row.deskStage,
    deskStageChangedAt: row.deskStageChangedAt,
    deskOwnerId: row.deskOwnerId,
    deskOwnerName: row.deskOwnerName,
    deskNextAction: row.deskNextAction,
    deskNextActionDueAt: row.deskNextActionDueAt,
    deskNotes: row.deskNotes,
    deskLabels: row.deskLabels ?? [],
    deskFlags: row.deskFlags ?? [],
    deskLostReason: row.deskLostReason,
    deskWonType: row.deskWonType,
    deskLanguage: row.deskLanguage,
    deskTopic: row.deskTopic,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class DrizzleDeskLeadsStore implements DeskLeadsStore {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async listActive(): Promise<DeskLeadRecord[]> {
    const rows = await this.db
      .select()
      .from(crmContacts)
      .where(and(isNull(crmContacts.deletedAt), sql`${crmContacts.phone} IS NOT NULL`));
    return rows.map(toRecord);
  }

  async findById(id: string): Promise<DeskLeadRecord | null> {
    const [row] = await this.db
      .select()
      .from(crmContacts)
      .where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)))
      .limit(1);
    return row ? toRecord(row) : null;
  }

  async findByDigits(digits: string): Promise<DeskLeadRecord[]> {
    const rows = await this.db
      .select()
      .from(crmContacts)
      .where(
        and(
          isNull(crmContacts.deletedAt),
          sql`regexp_replace(coalesce(${crmContacts.deskE164}, ${crmContacts.phone}, ''), '\\D', '', 'g') = ${digits}`,
        ),
      )
      .orderBy(crmContacts.createdAt);
    return rows.map(toRecord);
  }

  async create(input: {
    fullName: string;
    phone: string;
    locale: string;
    source: string;
    deskE164: string;
    deskLanguage: string | null;
    deskTopic: string | null;
    deskStage: FrontDeskStage;
  }): Promise<DeskLeadRecord> {
    const [row] = await this.db
      .insert(crmContacts)
      .values({
        fullName: input.fullName,
        phone: input.phone,
        locale: input.locale,
        source: input.source,
        deskE164: input.deskE164,
        deskLanguage: input.deskLanguage,
        deskTopic: input.deskTopic,
        deskStage: input.deskStage,
        deskStageChangedAt: new Date(),
      })
      .returning();
    if (!row) throw new Error('desk-lead-insert');
    return toRecord(row);
  }

  async update(id: string, patch: DeskLeadPatch): Promise<DeskLeadRecord | null> {
    const [row] = await this.db
      .update(crmContacts)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)))
      .returning();
    return row ? toRecord(row) : null;
  }

  async latestCallbackStatus(contactId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ status: callbackRequests.status })
      .from(callbackRequests)
      .where(eq(callbackRequests.contactId, contactId))
      .orderBy(desc(callbackRequests.updatedAt))
      .limit(1);
    return row?.status ?? null;
  }

  async lastConversationAt(contactId: string, waId: string | null): Promise<Date | null> {
    const stamps: Date[] = [];
    const [voice] = await this.db
      .select({ at: voiceCalls.createdAt })
      .from(voiceCalls)
      .where(eq(voiceCalls.contactId, contactId))
      .orderBy(desc(voiceCalls.createdAt))
      .limit(1);
    if (voice?.at) stamps.push(voice.at);
    if (waId) {
      const [chat] = await this.db
        .select({ at: waContacts.lastInboundAt })
        .from(waContacts)
        .where(eq(waContacts.waId, waId))
        .limit(1);
      if (chat?.at) stamps.push(chat.at);
      const [waCall] = await this.db
        .select({ at: waVoiceCalls.startedAt })
        .from(waVoiceCalls)
        .where(eq(waVoiceCalls.waId, waId))
        .orderBy(desc(waVoiceCalls.startedAt))
        .limit(1);
      if (waCall?.at) stamps.push(waCall.at);
    }
    if (stamps.length === 0) return null;
    return stamps.reduce((latest, item) => (item > latest ? item : latest));
  }

  async conversations(contactId: string, waId: string | null): Promise<DeskConversation[]> {
    const out: DeskConversation[] = [];
    const voices = await this.db
      .select({
        at: voiceCalls.createdAt,
        language: voiceCalls.language,
        topic: voiceCalls.topic,
        summary: voiceCalls.summary,
        durationSecs: voiceCalls.durationSecs,
      })
      .from(voiceCalls)
      .where(eq(voiceCalls.contactId, contactId))
      .orderBy(desc(voiceCalls.createdAt))
      .limit(20);
    for (const row of voices) {
      out.push({
        kind: 'voice_call',
        at: row.at.toISOString(),
        language: row.language,
        topic: row.topic,
        summary: row.summary,
        durationSeconds: row.durationSecs,
      });
    }
    if (waId) {
      const calls = await this.db
        .select({
          at: waVoiceCalls.startedAt,
          language: waVoiceCalls.language,
          summary: waVoiceCalls.summary,
          durationS: waVoiceCalls.durationS,
        })
        .from(waVoiceCalls)
        .where(eq(waVoiceCalls.waId, waId))
        .orderBy(desc(waVoiceCalls.startedAt))
        .limit(20);
      for (const row of calls) {
        out.push({
          kind: 'whatsapp_call',
          at: row.at.toISOString(),
          language: row.language,
          topic: '',
          summary: row.summary,
          durationSeconds: row.durationS,
        });
      }
      const [chat] = await this.db
        .select({
          at: waContacts.lastInboundAt,
          language: waContacts.language,
        })
        .from(waContacts)
        .where(eq(waContacts.waId, waId))
        .limit(1);
      if (chat?.at) {
        out.push({
          kind: 'whatsapp_chat',
          at: chat.at.toISOString(),
          language: chat.language || '',
          topic: '',
          summary: '',
          durationSeconds: 0,
        });
      }
    }
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  async hasB4aReferral(contactId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: crmB4aReferrals.id })
      .from(crmB4aReferrals)
      .where(and(eq(crmB4aReferrals.contactId, contactId), isNull(crmB4aReferrals.deletedAt)))
      .limit(1);
    return Boolean(row);
  }

  async audit(input: {
    actor: string;
    action: string;
    entityId: string;
    detail: Record<string, unknown>;
  }): Promise<void> {
    await this.db.insert(crmAuditLog).values({
      actorAdminId: null,
      action: input.action,
      entityType: 'front_desk_lead',
      entityId: input.entityId,
      detail: { ...input.detail, deskActor: input.actor },
    });
  }
}
