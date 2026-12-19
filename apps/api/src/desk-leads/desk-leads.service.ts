import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FRONT_DESK_NOTES_MAX,
  FRONT_DESK_SILVI_NOTE,
  isFrontDeskFlag,
  isFrontDeskLostReason,
  isFrontDeskStage,
  isFrontDeskWonType,
  type FrontDeskFlag,
  type FrontDeskStage,
} from '@easycasa/shared';

import type { DeskGrant } from '../callbacks/callbacks.desk-grant';
import { suggestDeskStage, visibleStage } from './desk-leads.map';
import { crmLocaleForDesk, deskPhone, maskDeskPhone } from './desk-leads.phone';
import {
  DESK_LEADS_STORE,
  type DeskLeadCard,
  type DeskLeadRecord,
  type DeskLeadsStore,
  type MigrationDryRun,
} from './desk-leads.types';

const FORBIDDEN_KEYS = [
  'bandMaxCents',
  'band_max_cents',
  'holderInitials',
  'holder_initials',
  'handed_to_professional',
  'closedReason',
  'closed_reason',
  'transcript',
  'audio',
  'recordingObjectKey',
  'income',
  'codiceFiscale',
  'codice_fiscale',
];

@Injectable()
export class DeskLeadsService {
  constructor(@Inject(DESK_LEADS_STORE) private readonly store: DeskLeadsStore) {}

  async list(query: {
    q?: string;
    stage?: string;
    language?: string;
    ownerId?: string;
    flag?: string;
    includeHidden?: boolean;
  }): Promise<DeskLeadCard[]> {
    const rows = await this.store.listActive();
    const cards: DeskLeadCard[] = [];
    const seenDigits = new Set<string>();
    for (const row of rows) {
      const card = await this.toCard(row, false);
      if (!card) continue;
      if (seenDigits.has(card.waId)) continue;
      seenDigits.add(card.waId);
      if (!query.includeHidden && card.hidden) continue;
      if (query.stage && card.stage !== query.stage) continue;
      if (query.language && card.language !== query.language) continue;
      if (query.ownerId === 'unassigned' && card.ownerId) continue;
      if (query.ownerId && query.ownerId !== 'unassigned' && card.ownerId !== query.ownerId) continue;
      if (query.flag && !card.flags.includes(query.flag as FrontDeskFlag)) continue;
      if (query.q && !matchesQuery(card, query.q)) continue;
      cards.push(card);
    }
    return cards.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  async kpis(): Promise<{
    newToday: number;
    withoutOwner: number;
    callbacksOverdue: number;
    recovery: number;
    wonThisMonth: number;
    conversionRate: number;
  }> {
    const cards = await this.list({ includeHidden: false });
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const startMonth = new Date(startToday.getFullYear(), startToday.getMonth(), 1);
    const now = Date.now();
    const newToday = cards.filter((card) => card.stage === 'new' && Date.parse(card.createdAt) >= startToday.getTime()).length;
    const withoutOwner = cards.filter((card) => !card.ownerId && card.stage !== 'won' && card.stage !== 'lost').length;
    const callbacksOverdue = cards.filter(
      (card) => card.stage === 'callback_booked' && card.nextActionDueAt && Date.parse(card.nextActionDueAt) < now,
    ).length;
    const recovery = cards.filter((card) => card.flags.includes('recovery')).length;
    const wonThisMonth = cards.filter(
      (card) => card.stage === 'won' && Date.parse(card.updatedAt) >= startMonth.getTime(),
    ).length;
    const closed = cards.filter((card) => card.stage === 'won' || card.stage === 'lost').length;
    const conversionRate = closed === 0 ? 0 : Math.round((wonThisMonth / closed) * 100);
    return { newToday, withoutOwner, callbacksOverdue, recovery, wonThisMonth, conversionRate };
  }

  async get(id: string): Promise<DeskLeadCard> {
    const row = await this.store.findById(id);
    if (!row) throw new NotFoundException('missing-lead');
    const card = await this.toCard(row, true);
    if (!card) throw new NotFoundException('missing-lead');
    return card;
  }

  async create(
    grant: DeskGrant,
    body: { name?: string; phone?: string; language?: string; topic?: string },
  ): Promise<DeskLeadCard> {
    this.assertWriter(grant);
    const identity = deskPhone(body.phone);
    if (!identity) throw new BadRequestException('phone-required');
    const existing = await this.store.findByDigits(identity.digits);
    if (existing[0]) {
      const card = await this.toCard(existing[0], true);
      if (!card) throw new NotFoundException('missing-lead');
      return card;
    }
    const name = String(body.name || '').trim() || 'Unknown caller';
    const language = String(body.language || 'it').trim() || 'it';
    const created = await this.store.create({
      fullName: name,
      phone: identity.e164,
      locale: crmLocaleForDesk(language),
      source: 'front_desk',
      deskE164: identity.e164,
      deskLanguage: language,
      deskTopic: body.topic ? String(body.topic) : null,
      deskStage: 'new',
    });
    await this.store.audit({
      actor: grant.id,
      action: 'front_desk_create',
      entityId: created.id,
      detail: { e164: identity.e164 },
    });
    const card = await this.toCard(created, true);
    if (!card) throw new NotFoundException('missing-lead');
    return card;
  }

  async patch(
    grant: DeskGrant,
    id: string,
    body: {
      name?: string;
      language?: string;
      topic?: string;
      nextAction?: string | null;
      nextActionDueAt?: string | null;
      notes?: string;
      labels?: string[];
      flags?: string[];
    },
  ): Promise<DeskLeadCard> {
    const row = await this.requireWritable(grant, id);
    const patch: Parameters<DeskLeadsStore['update']>[1] = {};
    if (body.name != null) patch.fullName = String(body.name).trim() || row.fullName;
    if (body.language != null) patch.deskLanguage = String(body.language).trim() || null;
    if (body.topic != null) patch.deskTopic = String(body.topic).trim() || null;
    if (body.nextAction !== undefined) patch.deskNextAction = body.nextAction ? String(body.nextAction) : null;
    if (body.nextActionDueAt !== undefined) {
      patch.deskNextActionDueAt = body.nextActionDueAt ? parseDate(body.nextActionDueAt) : null;
    }
    if (body.notes != null) {
      const notes = String(body.notes);
      if (notes.length > FRONT_DESK_NOTES_MAX) throw new BadRequestException('notes-too-long');
      patch.deskNotes = notes;
    }
    if (body.labels) patch.deskLabels = cleanLabels(body.labels);
    if (body.flags) patch.deskFlags = cleanFlags(body.flags);
    const saved = await this.store.update(id, patch);
    if (!saved) throw new NotFoundException('missing-lead');
    await this.store.audit({ actor: grant.id, action: 'front_desk_patch', entityId: id, detail: {} });
    return this.get(id);
  }

  async setStage(grant: DeskGrant, id: string, stage: string): Promise<DeskLeadCard> {
    if (stage === 'won' || stage === 'lost') throw new BadRequestException('dialog-required');
    if (!isFrontDeskStage(stage)) throw new BadRequestException('unknown-stage');
    await this.requireWritable(grant, id);
    await this.store.update(id, {
      deskStage: stage,
      deskStageChangedAt: new Date(),
      deskLostReason: null,
      deskWonType: null,
    });
    await this.store.audit({ actor: grant.id, action: 'front_desk_stage', entityId: id, detail: { stage } });
    return this.get(id);
  }

  async markWon(grant: DeskGrant, id: string, wonType: string): Promise<DeskLeadCard> {
    if (!isFrontDeskWonType(wonType)) throw new BadRequestException('won-type-required');
    await this.requireWritable(grant, id);
    await this.store.update(id, {
      deskStage: 'won',
      deskStageChangedAt: new Date(),
      deskWonType: wonType,
      deskLostReason: null,
    });
    await this.store.audit({ actor: grant.id, action: 'front_desk_won', entityId: id, detail: { wonType } });
    return this.get(id);
  }

  async markLost(grant: DeskGrant, id: string, lostReason: string): Promise<DeskLeadCard> {
    if (!isFrontDeskLostReason(lostReason)) throw new BadRequestException('lost-reason-required');
    await this.requireWritable(grant, id);
    await this.store.update(id, {
      deskStage: 'lost',
      deskStageChangedAt: new Date(),
      deskLostReason: lostReason,
      deskWonType: null,
    });
    await this.store.audit({ actor: grant.id, action: 'front_desk_lost', entityId: id, detail: { lostReason } });
    return this.get(id);
  }

  async assign(
    grant: DeskGrant,
    id: string,
    body: { ownerId?: string | null; ownerName?: string | null },
  ): Promise<DeskLeadCard> {
    if (grant.role !== 'admin') throw new ForbiddenException('no-access');
    const row = await this.store.findById(id);
    if (!row) throw new NotFoundException('missing-lead');
    const ownerId = body.ownerId ? String(body.ownerId) : null;
    const ownerName = body.ownerName ? String(body.ownerName) : null;
    const nextStage: FrontDeskStage | undefined =
      ownerId && (!row.deskStage || row.deskStage === 'new' || row.deskStage === 'qualified')
        ? 'owner_assigned'
        : undefined;
    await this.store.update(id, {
      deskOwnerId: ownerId,
      deskOwnerName: ownerName,
      ...(nextStage ? { deskStage: nextStage, deskStageChangedAt: new Date() } : {}),
    });
    await this.store.audit({
      actor: grant.id,
      action: 'front_desk_assign',
      entityId: id,
      detail: { ownerId },
    });
    return this.get(id);
  }

  async migrationDryRun(): Promise<MigrationDryRun> {
    const rows = await this.store.listActive();
    const groups = new Map<string, number>();
    let callbackBooked = 0;
    let humanSpoke = 0;
    let newFromRecentConversation = 0;
    let hiddenOlder = 0;
    let alreadyStored = 0;
    const seen = new Set<string>();
    for (const row of rows) {
      const identity = deskPhone(row.deskE164 || row.phone);
      if (!identity) continue;
      groups.set(identity.digits, (groups.get(identity.digits) || 0) + 1);
      if (seen.has(identity.digits)) continue;
      seen.add(identity.digits);
      if (row.deskStage) {
        alreadyStored += 1;
        continue;
      }
      const suggested = suggestDeskStage({
        callbackStatus: await this.store.latestCallbackStatus(row.id),
        lastConversationAt: await this.store.lastConversationAt(row.id, identity.waId),
      });
      if (suggested === 'callback_booked') callbackBooked += 1;
      else if (suggested === 'human_spoke') humanSpoke += 1;
      else if (suggested === 'new') newFromRecentConversation += 1;
      else hiddenOlder += 1;
    }
    let duplicateGroups = 0;
    let extraDuplicateRows = 0;
    for (const count of groups.values()) {
      if (count > 1) {
        duplicateGroups += 1;
        extraDuplicateRows += count - 1;
      }
    }
    return {
      applied: false,
      lostUnreachableAuto: false,
      duplicateGroups,
      extraDuplicateRows,
      callbackBooked,
      humanSpoke,
      newFromRecentConversation,
      hiddenOlder,
      alreadyStored,
    };
  }

  private async requireWritable(grant: DeskGrant, id: string): Promise<DeskLeadRecord> {
    this.assertWriter(grant);
    const row = await this.store.findById(id);
    if (!row) throw new NotFoundException('missing-lead');
    if (grant.role === 'admin') return row;
    if (row.deskOwnerId && row.deskOwnerId !== grant.id) throw new ForbiddenException('no-access');
    return row;
  }

  private assertWriter(grant: DeskGrant): void {
    if (grant.role !== 'admin' && grant.role !== 'agent') throw new ForbiddenException('no-access');
  }

  private async toCard(row: DeskLeadRecord, detail: boolean): Promise<DeskLeadCard | null> {
    const identity = deskPhone(row.deskE164 || row.phone);
    if (!identity) return null;
    const siblings = await this.store.findByDigits(identity.digits);
    const canonical = siblings[0] ?? row;
    const callbackStatus = await this.store.latestCallbackStatus(canonical.id);
    const lastConversationAt = await this.store.lastConversationAt(canonical.id, identity.waId);
    const suggested = suggestDeskStage({ callbackStatus, lastConversationAt });
    const visible = visibleStage(canonical.deskStage, suggested);
    const transferredToSilvi = await this.store.hasB4aReferral(canonical.id);
    const flags = (canonical.deskFlags || []).filter(isFrontDeskFlag);
    const card: DeskLeadCard = {
      id: canonical.id,
      e164: identity.e164,
      waId: identity.waId,
      name: canonical.fullName,
      phoneMasked: maskDeskPhone(identity.e164),
      language: canonical.deskLanguage || canonical.locale,
      source: canonical.source,
      topic: canonical.deskTopic || '',
      stage: visible.stage,
      stageSource: visible.stageSource,
      suggestedStage: suggested,
      ownerId: canonical.deskOwnerId,
      ownerName: canonical.deskOwnerName,
      nextAction: canonical.deskNextAction,
      nextActionDueAt: canonical.deskNextActionDueAt ? canonical.deskNextActionDueAt.toISOString() : null,
      flags,
      labels: canonical.deskLabels || [],
      notes: canonical.deskNotes || '',
      lostReason: canonical.deskLostReason && isFrontDeskLostReason(canonical.deskLostReason)
        ? canonical.deskLostReason
        : null,
      wonType: canonical.deskWonType && isFrontDeskWonType(canonical.deskWonType) ? canonical.deskWonType : null,
      transferredToSilvi,
      silviNote: transferredToSilvi ? FRONT_DESK_SILVI_NOTE : null,
      lastConversationAt: lastConversationAt ? lastConversationAt.toISOString() : null,
      callbackStatus,
      duplicateCount: siblings.length,
      hidden: visible.stage == null,
      createdAt: canonical.createdAt.toISOString(),
      updatedAt: canonical.updatedAt.toISOString(),
    };
    if (detail) {
      card.conversations = await this.store.conversations(canonical.id, identity.waId);
    }
    assertDeskSafe(card);
    return card;
  }
}

function matchesQuery(card: DeskLeadCard, raw: string): boolean {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  return (
    card.name.toLowerCase().includes(q) ||
    card.e164.toLowerCase().includes(q) ||
    card.waId.includes(q.replace(/\D/g, '')) ||
    card.language.toLowerCase().includes(q) ||
    card.phoneMasked.toLowerCase().includes(q)
  );
}

function cleanFlags(values: string[]): FrontDeskFlag[] {
  const out: FrontDeskFlag[] = [];
  for (const value of values) {
    if (!isFrontDeskFlag(value)) throw new BadRequestException('unknown-flag');
    if (!out.includes(value)) out.push(value);
  }
  return out;
}

function cleanLabels(values: string[]): string[] {
  return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))].slice(0, 20);
}

function parseDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException('bad-date');
  return date;
}

export function assertDeskSafe(payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const key of FORBIDDEN_KEYS) {
    if (raw.includes(`"${key}"`)) {
      throw new Error(`forbidden-desk-field:${key}`);
    }
  }
}
