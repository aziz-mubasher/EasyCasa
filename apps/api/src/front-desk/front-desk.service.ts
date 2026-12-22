import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import {
  asteReportUnlocks,
  callbackRequests,
  crmActivities,
  crmContacts,
  crmOwnerProfiles,
  crmSeekerProfiles,
  users,
  voiceCalls,
  waInboundMessages,
  waIntakeLeads,
  waThreadOutbound,
  waVoiceCalls,
} from '../db/schema';
import type { DeskGrant } from '../callbacks/callbacks.desk-grant';
import { formatPhone, languageLogText, preferredLanguage, toE164, usableLanguage } from './desk-contact';
import { automaticStageLocked, handoffNoteText, missingHandoff } from './desk-handoff';
import { channelsForLead } from './desk-conversation-rules';
import { chatsForPhone, listWhatsappChats } from './desk-eleven-chats';
import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { consultBooked, frontDeskVisible, isDeskStage, isExitStage, isFrontDeskStage, mapEasyCasaContact, suffix } from './desk-stage';

function grantOk(grant: DeskGrant | null): grant is DeskGrant {
  return Boolean(grant && grant.line === 'easycasa' && (grant.role === 'admin' || grant.role === 'agent'));
}

type LangHit = { callbackLanguage: string; callLanguage: string; callbackAt: number; callAt: number };

function rememberLanguage(map: Map<string, LangHit>, key: string, field: 'callback' | 'call', value: unknown, at: Date | null | undefined) {
  const lang = usableLanguage(value);
  if (!key || !lang) return;
  const current = map.get(key) || { callbackLanguage: '', callLanguage: '', callbackAt: 0, callAt: 0 };
  const stamp = at ? at.getTime() : 0;
  if (field === 'callback' && stamp >= current.callbackAt) {
    current.callbackLanguage = lang;
    current.callbackAt = stamp;
  }
  if (field === 'call' && stamp >= current.callAt) {
    current.callLanguage = lang;
    current.callAt = stamp;
  }
  map.set(key, current);
}

@Injectable()
export class FrontDeskService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
  ) {}

  async list(grant: DeskGrant | null, query: { q?: string; translated?: string }) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const contacts = await this.db.select().from(crmContacts).where(isNull(crmContacts.deletedAt)).orderBy(desc(crmContacts.updatedAt));
    const callbacks = await this.db.select({
      contactId: callbackRequests.contactId,
      status: callbackRequests.status,
      callbackLanguage: callbackRequests.callbackLanguage,
      updatedAt: callbackRequests.updatedAt,
      createdAt: callbackRequests.createdAt,
    }).from(callbackRequests);
    const calls = await this.db.select({
      contactId: voiceCalls.contactId,
      language: voiceCalls.language,
      createdAt: voiceCalls.createdAt,
      calledNumber: voiceCalls.calledNumber,
      callerNumber: voiceCalls.callerNumber,
    }).from(voiceCalls);
    const waCalls = await this.db.select({
      leadId: waVoiceCalls.leadId,
      waId: waVoiceCalls.waId,
    }).from(waVoiceCalls);
    const langByContact = new Map<string, LangHit>();
    for (const row of callbacks) {
      if (!row.contactId) continue;
      rememberLanguage(langByContact, row.contactId, 'callback', row.callbackLanguage, row.updatedAt || row.createdAt);
    }
    const calledByContact = new Map<string, string[]>();
    const calledByPhone = new Map<string, string[]>();
    for (const row of calls) {
      if (row.contactId) {
        rememberLanguage(langByContact, row.contactId, 'call', row.language, row.createdAt);
        const list = calledByContact.get(row.contactId) || [];
        list.push(row.calledNumber || '');
        calledByContact.set(row.contactId, list);
      }
      const phone = suffix(row.callerNumber);
      if (phone) {
        const list = calledByPhone.get(phone) || [];
        list.push(row.calledNumber || '');
        calledByPhone.set(phone, list);
      }
    }
    const waCallLeads = new Set(waCalls.map((row) => row.leadId).filter(Boolean) as string[]);
    const waCallPhones = new Set(waCalls.map((row) => suffix(row.waId)).filter(Boolean));
    const inbound = await this.db.select({ waId: waInboundMessages.waId }).from(waInboundMessages);
    const chatPhones = new Set(inbound.map((row) => suffix(row.waId)).filter(Boolean));
    for (const chat of await listWhatsappChats(this.config)) {
      const key = suffix(chat.phone);
      if (key) chatPhones.add(key);
    }
    const unlocks = await this.db.select({ userId: asteReportUnlocks.userId }).from(asteReportUnlocks);
    const seekers = await this.db.select({
      contactId: crmSeekerProfiles.contactId,
      stage: crmSeekerProfiles.stage,
    }).from(crmSeekerProfiles).where(isNull(crmSeekerProfiles.deletedAt));
    const owners = await this.db.select({
      contactId: crmOwnerProfiles.contactId,
      stage: crmOwnerProfiles.stage,
    }).from(crmOwnerProfiles).where(isNull(crmOwnerProfiles.deletedAt));
    const intake = await this.db.select({
      id: waIntakeLeads.id,
      crmContactId: waIntakeLeads.crmContactId,
      status: waIntakeLeads.status,
    }).from(waIntakeLeads);

    const callbacksByContact = new Map<string, string[]>();
    for (const row of callbacks) {
      if (!row.contactId) continue;
      const list = callbacksByContact.get(row.contactId) || [];
      list.push(row.status);
      callbacksByContact.set(row.contactId, list);
    }
    const legendaUsers = new Set(unlocks.map((row) => row.userId));
    const seekerByContact = new Map(seekers.map((row) => [row.contactId, row.stage]));
    const ownerByContact = new Map(owners.map((row) => [row.contactId, row.stage]));
    const intakeByContact = new Map<string, { id: string; status: string }[]>();
    for (const row of intake) {
      if (!row.crmContactId) continue;
      const list = intakeByContact.get(row.crmContactId) || [];
      list.push({ id: row.id, status: row.status });
      intakeByContact.set(row.crmContactId, list);
    }
    const translated = new Set(String(query.translated || '').split(',').map((item) => suffix(item)).filter(Boolean));
    const q = String(query.q || '').trim().toLowerCase();
    const leads = [];
    let hiddenCount = 0;
    for (const contact of contacts) {
      const isTranslated = translated.has(suffix(contact.phone));
      const mapped = mapEasyCasaContact({
        legendaReport: Boolean(contact.userId && legendaUsers.has(contact.userId)),
        consultBooked: consultBooked(false),
        callbackStatuses: callbacksByContact.get(contact.id) || [],
        translated: isTranslated,
        updatedAt: contact.updatedAt,
        createdAt: contact.createdAt,
      });
      const phoneKey = suffix(contact.phone);
      const channels = channelsForLead({
        calledNumbers: [
          ...(calledByContact.get(contact.id) || []),
          ...(calledByPhone.get(phoneKey) || []),
        ],
        hasWhatsappCall: waCallLeads.has(contact.id) || waCallPhones.has(phoneKey),
        hasChat: chatPhones.has(phoneKey),
        translated: isTranslated,
      });
      const stored = String(contact.deskStage || '');
      const stage = stored || mapped.deskStage;
      const hidden = stored ? false : mapped.hidden;
      const exit = isExitStage(stage);
      if (hidden) hiddenCount += 1;
      const langs = langByContact.get(contact.id) || { callbackLanguage: '', callLanguage: '', callbackAt: 0, callAt: 0 };
      const preferred = preferredLanguage({
        deskLanguage: contact.deskLanguage,
        callbackLanguage: langs.callbackLanguage,
        callLanguage: langs.callLanguage,
      });
      const row = {
        id: contact.id,
        line_id: 'easycasa',
        name: contact.fullName || '',
        phone_e164: toE164(contact.phone),
        phone_display: formatPhone(contact.phone),
        source: contact.source || '',
        desk_stage: stage,
        desk_won_type: contact.deskWonType || mapped.deskWonType || '',
        desk_lost_reason: contact.deskLostReason || mapped.deskLostReason || '',
        desk_owner: contact.deskOwner || '',
        desk_next_action: contact.deskNextAction || '',
        desk_next_action_due: contact.deskNextActionDue || null,
        desk_flags: contact.deskFlags || [],
        desk_labels: contact.deskLabels || [],
        desk_language: preferred,
        call_language: langs.callLanguage || '',
        desk_topic: contact.deskTopic || '',
        desk_last_agent: contact.deskLastAgent || '',
        desk_sources: contact.deskSources || [],
        channels,
        desk_migrated: Boolean(contact.deskMigrated),
        desk_notes: contact.deskNotes || '',
        hidden,
        seeker_stage: seekerByContact.get(contact.id) || '',
        owner_stage: ownerByContact.get(contact.id) || '',
        intake: intakeByContact.get(contact.id) || [],
        desk_stage_changed_at: contact.deskStageChangedAt || null,
        updated_at: contact.updatedAt || null,
        handed_off_at: contact.deskHandedOffAt || null,
        handed_to: contact.deskHandedTo || '',
        read_only: exit,
        portal: exit ? 'Easy Casa' : '',
        portal_owner: '',
        portal_href: exit ? `https://admin.easycasaita.com/#crm/contacts/${contact.id}` : '',
      };
      if (!q && !frontDeskVisible(stage, hidden)) continue;
      if (q) {
        const hay = `${row.name} ${row.phone_display} ${row.phone_e164} ${row.source} ${row.desk_language}`.toLowerCase();
        const digits = q.replace(/\D/g, '');
        const phoneHit = digits.length >= 4 && String(contact.phone || '').includes(digits);
        if (!hay.includes(q) && !phoneHit) continue;
        if (hidden || exit || !isFrontDeskStage(stage)) {
          row.read_only = true;
          row.portal = 'Easy Casa';
          row.portal_href = `https://admin.easycasaita.com/#crm/contacts/${contact.id}`;
          const ownerId = contact.deskHandedTo || contact.ownerAdminId || '';
          if (ownerId) {
            const [owner] = await this.db.select({ displayName: users.displayName }).from(users).where(eq(users.id, ownerId));
            row.portal_owner = owner?.displayName || '';
          }
        }
      }
      leads.push(row);
    }
    return { status: 200, body: { ok: true, line_id: 'easycasa', leads, hidden_count: hiddenCount } };
  }

  async patch(grant: DeskGrant | null, id: string, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: 404, body: { ok: false, error: 'missing' } };
    const [contact] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)));
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    const nextStage = body.desk_stage == null ? contact.deskStage : String(body.desk_stage);
    if (nextStage && !isDeskStage(nextStage)) return { status: 400, body: { ok: false, error: 'bad-stage' } };
    if (body.desk_stage === 'won' || body.desk_stage === 'handed_off') {
      return { status: 400, body: { ok: false, error: 'portal-only' } };
    }
    if (isExitStage(String(contact.deskStage || '')) && body.desk_stage != null && body.desk_stage !== contact.deskStage) {
      return { status: 409, body: { ok: false, error: 'exit-locked' } };
    }
    const lostReason = body.desk_lost_reason == null ? contact.deskLostReason : String(body.desk_lost_reason);
    if (nextStage === 'lost' && !lostReason.trim()) return { status: 400, body: { ok: false, error: 'lost-reason-required' } };
    const patch: Partial<typeof crmContacts.$inferInsert> = {
      deskMigrated: false,
      updatedAt: new Date(),
    };
    if (body.desk_stage != null) {
      patch.deskStage = nextStage;
      patch.deskStageChangedAt = new Date();
      patch.deskStageChangedBy = grant.id;
    }
    if (body.desk_owner != null) patch.deskOwner = String(body.desk_owner);
    if (body.desk_next_action != null) patch.deskNextAction = String(body.desk_next_action);
    if (body.desk_next_action_due != null) {
      const due = String(body.desk_next_action_due || '').trim();
      const parsed = due ? new Date(due) : null;
      patch.deskNextActionDue = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
    }
    if (body.desk_notes != null) patch.deskNotes = String(body.desk_notes).slice(0, 1000);
    const previousLanguage = usableLanguage(contact.deskLanguage);
    if (body.desk_language != null) patch.deskLanguage = usableLanguage(body.desk_language);
    if (body.desk_topic != null) patch.deskTopic = String(body.desk_topic).slice(0, 40);
    if (body.desk_lost_reason != null) patch.deskLostReason = lostReason;
    await this.db.update(crmContacts).set(patch).where(eq(crmContacts.id, id));
    if (body.desk_language != null && usableLanguage(patch.deskLanguage) !== previousLanguage) {
      await this.db.insert(crmActivities).values({
        contactId: id,
        type: 'note',
        body: languageLogText(patch.deskLanguage),
        actorAdminId: null,
      });
    }
    return { status: 200, body: { ok: true, id, desk_stage: nextStage } };
  }

  async create(grant: DeskGrant | null, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    if (!name || !phone) return { status: 400, body: { ok: false, error: 'name-and-phone' } };
    const phoneSuffix = suffix(phone);
    const existing = await this.db.select({
      id: crmContacts.id,
      phone: crmContacts.phone,
      deskStage: crmContacts.deskStage,
    }).from(crmContacts).where(isNull(crmContacts.deletedAt));
    const match = existing.find((row) => suffix(row.phone) === phoneSuffix);
    if (match && isExitStage(String(match.deskStage || ''))) {
      return { status: 200, body: { ok: true, id: match.id, created: false, read_only: true } };
    }
    if (match) return { status: 200, body: { ok: true, id: match.id, created: false } };
    const [created] = await this.db.insert(crmContacts).values({
      fullName: name,
      phone,
      locale: 'it',
      source: 'manual',
      deskStage: 'new',
      deskStageChangedAt: new Date(),
      deskStageChangedBy: grant.id,
      deskMigrated: false,
    }).returning({ id: crmContacts.id });
    return { status: 200, body: { ok: true, id: created.id } };
  }

  async humanSpoke(grant: DeskGrant | null, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const seconds = Number(body.duration_seconds || 0);
    if (seconds < 30) return { status: 200, body: { ok: true, skipped: 'short' } };
    const phone = suffix(String(body.phone || ''));
    if (!phone) return { status: 400, body: { ok: false, error: 'phone' } };
    const contacts = await this.db.select({
      id: crmContacts.id,
      phone: crmContacts.phone,
      deskStage: crmContacts.deskStage,
      userId: crmContacts.userId,
      updatedAt: crmContacts.updatedAt,
      createdAt: crmContacts.createdAt,
    }).from(crmContacts).where(isNull(crmContacts.deletedAt));
    const match = contacts.find((row) => suffix(row.phone) === phone);
    if (!match) return { status: 404, body: { ok: false, error: 'missing' } };
    const unlocks = match.userId
      ? await this.db.select({ userId: asteReportUnlocks.userId }).from(asteReportUnlocks).where(eq(asteReportUnlocks.userId, match.userId))
      : [];
    const mapped = mapEasyCasaContact({
      legendaReport: unlocks.length > 0,
      updatedAt: match.updatedAt,
      createdAt: match.createdAt,
      translated: true,
    });
    if (automaticStageLocked(String(match.deskStage || '')) || (!match.deskStage && isExitStage(mapped.deskStage))) {
      return { status: 200, body: { ok: true, skipped: 'closed' } };
    }
    await this.db.update(crmContacts).set({
      deskStage: 'human_spoke',
      deskStageChangedAt: new Date(),
      deskStageChangedBy: grant.id || 'system',
      deskMigrated: false,
      updatedAt: new Date(),
    }).where(eq(crmContacts.id, match.id));
    return { status: 200, body: { ok: true, id: match.id, desk_stage: 'human_spoke' } };
  }

  private async shownStage(
    contact: { id: string; deskStage?: string | null; userId?: string | null; phone?: string | null; updatedAt?: Date | null; createdAt?: Date | null },
    translatedRaw: string,
  ): Promise<string> {
    const stored = String(contact.deskStage || '');
    if (stored) return stored;
    const callbacks = await this.db.select({ status: callbackRequests.status }).from(callbackRequests).where(eq(callbackRequests.contactId, contact.id));
    const unlocks = contact.userId
      ? await this.db.select({ userId: asteReportUnlocks.userId }).from(asteReportUnlocks).where(eq(asteReportUnlocks.userId, contact.userId))
      : [];
    const translated = new Set(translatedRaw.split(',').map((item) => suffix(item)).filter(Boolean));
    return mapEasyCasaContact({
      legendaReport: unlocks.length > 0,
      consultBooked: consultBooked(false),
      callbackStatuses: callbacks.map((row) => row.status),
      translated: translated.has(suffix(contact.phone)),
      updatedAt: contact.updatedAt,
      createdAt: contact.createdAt,
    }).deskStage;
  }

  private async resolvedLanguage(contact: { id: string; deskLanguage?: string | null }): Promise<string> {
    const stored = usableLanguage(contact.deskLanguage);
    if (stored) return stored;
    const callbacks = await this.db.select({
      callbackLanguage: callbackRequests.callbackLanguage,
      updatedAt: callbackRequests.updatedAt,
    }).from(callbackRequests).where(eq(callbackRequests.contactId, contact.id));
    const calls = await this.db.select({
      language: voiceCalls.language,
      createdAt: voiceCalls.createdAt,
    }).from(voiceCalls).where(eq(voiceCalls.contactId, contact.id));
    callbacks.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    calls.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    return preferredLanguage({
      deskLanguage: '',
      callbackLanguage: callbacks.find((row) => usableLanguage(row.callbackLanguage))?.callbackLanguage,
      callLanguage: calls.find((row) => usableLanguage(row.language))?.language,
    });
  }

  async handoffOwners(grant: DeskGrant | null) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const rows = await this.db.select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
    }).from(users).where(eq(users.role, 'admin'));
    return {
      status: 200,
      body: {
        ok: true,
        line_id: 'easycasa',
        owners: rows.map((row) => ({
          id: row.id,
          name: row.displayName || row.email || row.id,
          email: String(row.email || '').toLowerCase(),
          kind: 'admin',
        })),
      },
    };
  }

  async handoff(grant: DeskGrant | null, id: string, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: 404, body: { ok: false, error: 'missing' } };
    const [contact] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)));
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    if (contact.deskStage === 'handed_off') {
      return { status: 200, body: { ok: true, id, desk_stage: 'handed_off', idempotent: true } };
    }
    const stage = await this.shownStage(contact, String(body.translated || ''));
    if (isExitStage(stage) || isExitStage(String(contact.deskStage || ''))) {
      return { status: 409, body: { ok: false, error: 'exit-locked' } };
    }
    const language = body.desk_language == null
      ? await this.resolvedLanguage(contact)
      : usableLanguage(body.desk_language);
    const topic = body.desk_topic == null ? contact.deskTopic : String(body.desk_topic).slice(0, 40);
    const missing = missingHandoff({ deskStage: stage, deskLanguage: language, deskTopic: topic }, body);
    if (missing.length) return { status: 400, body: { ok: false, error: 'handoff-blocked', missing } };
    const handedTo = String(body.handed_to || '');
    const [owner] = await this.db.select().from(users).where(and(eq(users.id, handedTo), eq(users.role, 'admin')));
    if (!owner) return { status: 400, body: { ok: false, error: 'owner-not-on-line' } };
    const note = String(body.note || '').trim();
    try {
      await this.db.transaction(async (tx) => {
        await tx.update(crmContacts).set({
          deskLanguage: language,
          deskTopic: topic,
          deskStage: 'handed_off',
          deskStageChangedAt: new Date(),
          deskStageChangedBy: grant.id,
          deskHandedOffAt: new Date(),
          deskHandedOffBy: grant.id,
          deskHandedTo: owner.id,
          deskHandoffNote: note,
          deskStageBeforeHandoff: stage || contact.deskStage || '',
          deskOwnerAdminBeforeHandoff: contact.ownerAdminId || '',
          ownerAdminId: owner.id,
          deskMigrated: false,
          updatedAt: new Date(),
        }).where(eq(crmContacts.id, id));
        await tx.insert(crmActivities).values({
          contactId: id,
          type: 'note',
          body: handoffNoteText(note, topic, language),
          actorAdminId: owner.id,
        });
      });
    } catch {
      return { status: 500, body: { ok: false, error: 'handoff-failed' } };
    }
    return {
      status: 200,
      body: { ok: true, id, desk_stage: 'handed_off', handed_to_name: owner.displayName || owner.email || '' },
    };
  }

  async returnToDesk(
    id: string,
    reasonRaw: unknown,
    actor: { deskAdmin?: boolean; deskId?: string; portalUserId?: string; crmAdmin?: boolean },
  ) {
    const reason = String(reasonRaw || '').trim();
    if (!reason) return { status: 400, body: { ok: false, error: 'reason-required' } };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: 404, body: { ok: false, error: 'missing' } };
    const [contact] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, id), isNull(crmContacts.deletedAt)));
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    if (contact.deskStage !== 'handed_off') return { status: 409, body: { ok: false, error: 'not-handed-off' } };
    const portalUserId = String(actor.portalUserId || '');
    const allowed = Boolean(actor.deskAdmin) || portalUserId === String(contact.deskHandedTo || '');
    if (!allowed) return { status: 403, body: { ok: false, error: 'not-receiving-owner' } };
    const previousStage = contact.deskStageBeforeHandoff || 'qualified';
    const previousOwner = contact.deskOwnerAdminBeforeHandoff || null;
    const actorId = actor.deskId || portalUserId || 'portal';
    try {
      await this.db.transaction(async (tx) => {
        await tx.update(crmContacts).set({
          deskStage: previousStage,
          deskStageChangedAt: new Date(),
          deskStageChangedBy: actorId,
          ownerAdminId: previousOwner && /^[0-9a-f-]{36}$/i.test(previousOwner) ? previousOwner : null,
          deskHandedTo: '',
          deskHandoffReturnedAt: new Date(),
          deskHandoffReturnedBy: actorId,
          deskHandoffReturnedReason: reason.slice(0, 500),
          updatedAt: new Date(),
        }).where(eq(crmContacts.id, id));
        await tx.insert(crmActivities).values({
          contactId: id,
          type: 'note',
          body: `Returned to front desk. ${reason}`.slice(0, 500),
          actorAdminId: portalUserId || null,
        });
      });
    } catch {
      return { status: 500, body: { ok: false, error: 'return-failed' } };
    }
    return { status: 200, body: { ok: true, id, desk_stage: previousStage } };
  }

  /** Read-only. Used by the desk before a permission status or request. Creates nothing. */
  async contactCheck(grant: DeskGrant | null, leadId: string) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    if (!/^[0-9a-f-]{36}$/i.test(leadId)) return { status: 404, body: { ok: false, error: 'missing' } };
    const [contact] = await this.db.select().from(crmContacts).where(and(eq(crmContacts.id, leadId), isNull(crmContacts.deletedAt)));
    if (!contact) return { status: 404, body: { ok: false, error: 'missing' } };
    const mapped = mapEasyCasaContact({
      updatedAt: contact.updatedAt,
      createdAt: contact.createdAt,
    });
    const stage = String(contact.deskStage || '') || mapped.deskStage;
    const hidden = contact.deskStage ? false : mapped.hidden;
    const onBoard = frontDeskVisible(stage, hidden);
    const phone = suffix(contact.phone);
    const wa = String(contact.phone || '').replace(/\D/g, '');
    const inbound = wa ? await this.db.select({
      receivedAt: waInboundMessages.receivedAt,
      windowExpiresAt: waInboundMessages.windowExpiresAt,
      waId: waInboundMessages.waId,
    }).from(waInboundMessages) : [];
    const wroteInbox = inbound.some((row) => suffix(row.waId) === phone);
    const outbound = wa ? await this.db.select({ waId: waThreadOutbound.waId }).from(waThreadOutbound) : [];
    const wroteOut = outbound.some((row) => suffix(row.waId) === phone);
    const calls = await this.db.select({
      contactId: voiceCalls.contactId,
      callerNumber: voiceCalls.callerNumber,
      callbackPhone: voiceCalls.callbackPhone,
      calledNumber: voiceCalls.calledNumber,
    }).from(voiceCalls);
    const called = calls.some((row) => (
      (row.contactId === contact.id || suffix(row.callerNumber) === phone || suffix(row.callbackPhone) === phone)
      && Boolean(row.calledNumber)
    ));
    const waCalls = await this.db.select({ waId: waVoiceCalls.waId, leadId: waVoiceCalls.leadId }).from(waVoiceCalls);
    const waCalled = waCalls.some((row) => row.leadId === contact.id || suffix(row.waId) === phone);
    const agentChats = await chatsForPhone(this.config, contact.phone || '');
    const wroteOrCalled = wroteInbox || wroteOut || called || waCalled || agentChats.length > 0;
    const latestWindow = inbound
      .filter((row) => suffix(row.waId) === phone)
      .map((row) => row.windowExpiresAt)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const windowOpen = Boolean(latestWindow && latestWindow.getTime() > Date.now())
      || agentChats.some((chat) => chat.at && Date.now() - new Date(chat.at).getTime() < 24 * 60 * 60 * 1000);
    return {
      status: 200,
      body: {
        ok: true,
        lead_id: contact.id,
        on_board: onBoard,
        wrote_or_called: wroteOrCalled,
        eligible: onBoard && wroteOrCalled,
        language: usableLanguage(contact.deskLanguage) || usableLanguage(contact.locale) || '',
        phone_e164: toE164(contact.phone),
        window_open: windowOpen,
      },
    };
  }
}
