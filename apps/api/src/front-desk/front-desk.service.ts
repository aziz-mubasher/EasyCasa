import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import {
  asteReportUnlocks,
  callbackRequests,
  crmContacts,
  crmOwnerProfiles,
  crmSeekerProfiles,
  waIntakeLeads,
} from '../db/schema';
import type { DeskGrant } from '../callbacks/callbacks.desk-grant';
import { consultBooked, isDeskStage, mapEasyCasaContact, suffix } from './desk-stage';

function grantOk(grant: DeskGrant | null): grant is DeskGrant {
  return Boolean(grant && grant.line === 'easycasa' && (grant.role === 'admin' || grant.role === 'agent'));
}

function maskPhone(phone: string | null | undefined): string {
  const raw = suffix(phone);
  if (raw.length < 4) return '';
  return `${'*'.repeat(Math.max(0, raw.length - 4))}${raw.slice(-4)}`;
}

@Injectable()
export class FrontDeskService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async list(grant: DeskGrant | null, query: { q?: string; translated?: string }) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const contacts = await this.db.select().from(crmContacts).where(isNull(crmContacts.deletedAt)).orderBy(desc(crmContacts.updatedAt));
    const callbacks = await this.db.select({
      contactId: callbackRequests.contactId,
      status: callbackRequests.status,
    }).from(callbackRequests);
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
      const mapped = mapEasyCasaContact({
        legendaReport: Boolean(contact.userId && legendaUsers.has(contact.userId)),
        consultBooked: consultBooked(false),
        callbackStatuses: callbacksByContact.get(contact.id) || [],
        translated: translated.has(suffix(contact.phone)),
        updatedAt: contact.updatedAt,
        createdAt: contact.createdAt,
      });
      const stored = String(contact.deskStage || '');
      const hidden = stored ? false : mapped.hidden;
      if (hidden) hiddenCount += 1;
      const row = {
        id: contact.id,
        line_id: 'easycasa',
        name: contact.fullName || '',
        phone_masked: maskPhone(contact.phone),
        source: contact.source || '',
        desk_stage: stored || mapped.deskStage,
        desk_won_type: contact.deskWonType || mapped.deskWonType || '',
        desk_lost_reason: contact.deskLostReason || mapped.deskLostReason || '',
        desk_owner: contact.deskOwner || '',
        desk_next_action: contact.deskNextAction || '',
        desk_next_action_due: contact.deskNextActionDue || null,
        desk_flags: contact.deskFlags || [],
        desk_labels: contact.deskLabels || [],
        desk_language: contact.deskLanguage || contact.locale || '',
        desk_topic: contact.deskTopic || '',
        desk_last_agent: contact.deskLastAgent || '',
        desk_sources: contact.deskSources || [],
        desk_migrated: Boolean(contact.deskMigrated),
        desk_notes: contact.deskNotes || '',
        hidden,
        seeker_stage: seekerByContact.get(contact.id) || '',
        owner_stage: ownerByContact.get(contact.id) || '',
        intake: intakeByContact.get(contact.id) || [],
        desk_stage_changed_at: contact.deskStageChangedAt || null,
        updated_at: contact.updatedAt || null,
      };
      if (!q && hidden) continue;
      if (q) {
        const hay = `${row.name} ${row.phone_masked} ${row.source} ${row.desk_language}`.toLowerCase();
        if (!hay.includes(q) && !String(contact.phone || '').includes(q)) continue;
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
    const lostReason = body.desk_lost_reason == null ? contact.deskLostReason : String(body.desk_lost_reason);
    const wonType = body.desk_won_type == null ? contact.deskWonType : String(body.desk_won_type);
    if (nextStage === 'lost' && !lostReason.trim()) return { status: 400, body: { ok: false, error: 'lost-reason-required' } };
    if (nextStage === 'won' && !wonType.trim()) return { status: 400, body: { ok: false, error: 'won-type-required' } };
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
    if (body.desk_notes != null) patch.deskNotes = String(body.desk_notes).slice(0, 1000);
    if (body.desk_lost_reason != null) patch.deskLostReason = lostReason;
    if (body.desk_won_type != null) patch.deskWonType = wonType;
    await this.db.update(crmContacts).set(patch).where(eq(crmContacts.id, id));
    return { status: 200, body: { ok: true, id, desk_stage: nextStage } };
  }

  async create(grant: DeskGrant | null, body: Record<string, unknown>) {
    if (!grantOk(grant)) return { status: 403, body: { ok: false, error: 'no-access' } };
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    if (!name || !phone) return { status: 400, body: { ok: false, error: 'name-and-phone' } };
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
    }).from(crmContacts).where(isNull(crmContacts.deletedAt));
    const match = contacts.find((row) => suffix(row.phone) === phone);
    if (!match) return { status: 404, body: { ok: false, error: 'missing' } };
    if (match.deskStage === 'won' || match.deskStage === 'lost') {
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
}
