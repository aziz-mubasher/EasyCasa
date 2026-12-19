import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import type { ApiConfig } from '../config';
import { signDeskGrant } from '../callbacks/callbacks.desk-grant';
import { DeskLeadsController } from './desk-leads.controller';
import { MemoryDeskLeadsStore } from './desk-leads.memory';
import { suggestDeskStage } from './desk-leads.map';
import { deskPhone, maskDeskPhone } from './desk-leads.phone';
import { DeskLeadsService } from './desk-leads.service';

const SECRET = 'easy-desk-secret';

function grant(role: 'admin' | 'agent' | 'none' = 'admin', id = 'azm'): string {
  return `Bearer ${signDeskGrant({ id, role, expiry: Math.floor(Date.now() / 1000) + 120, secret: SECRET })}`;
}

function harness() {
  const store = new MemoryDeskLeadsStore();
  const service = new DeskLeadsService(store);
  const controller = new DeskLeadsController(service, { DESK_TO_EASYCASA_SECRET: SECRET } as ApiConfig);
  return { store, service, controller };
}

describe('desk phone boundary', () => {
  it('keeps E.164 on the desk and wa_id without plus', () => {
    expect(deskPhone('+39 333 111 2233')).toEqual({
      e164: '+393331112233',
      waId: '393331112233',
      digits: '393331112233',
    });
    expect(deskPhone('393331112233')?.e164).toBe('+393331112233');
    expect(deskPhone('3331112233')?.waId).toBe('393331112233');
    expect(maskDeskPhone('+393331112233')).toBe('+39 ••• ••• 2233');
  });
});

describe('front desk stage mapper', () => {
  it('maps confirmed and done callbacks and does not treat unconfirmed as booked', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    expect(suggestDeskStage({ callbackStatus: 'confirmed', lastConversationAt: now, now })).toBe('callback_booked');
    expect(suggestDeskStage({ callbackStatus: 'done', lastConversationAt: now, now })).toBe('human_spoke');
    expect(suggestDeskStage({ callbackStatus: 'requested', lastConversationAt: now, now })).toBe('new');
    expect(suggestDeskStage({ callbackStatus: 'no_answer', lastConversationAt: now, now })).toBe('new');
    expect(
      suggestDeskStage({
        callbackStatus: null,
        lastConversationAt: new Date('2026-10-01T12:00:00Z'),
        now,
      }),
    ).toBeNull();
  });
});

describe('desk leads adapter', () => {
  it('rejects a missing grant and a Banks4All-style foreign token', async () => {
    const { controller } = harness();
    await expect(controller.list(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(controller.list('Bearer not-a-grant')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('creates one lead per number and returns the existing row on a second add', async () => {
    const { controller } = harness();
    const first = await controller.create(grant(), { name: 'Imran K.', phone: '393518834471', language: 'ur' });
    const second = await controller.create(grant(), { name: 'Other', phone: '+39 351 883 4471', language: 'it' });
    expect(first.lead.e164).toBe('+393518834471');
    expect(first.lead.waId).toBe('393518834471');
    expect(first.lead.stage).toBe('new');
    expect(second.lead.id).toBe(first.lead.id);
    expect(second.lead.name).toBe('Imran K.');
  });

  it('requires the won and lost dialogs and stores the eight stages', async () => {
    const { controller } = harness();
    const created = await controller.create(grant(), { name: 'Sara', phone: '+393331110000', language: 'it' });
    await expect(controller.stage(grant(), created.lead.id, { stage: 'won' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.won(grant(), created.lead.id, {})).rejects.toBeInstanceOf(BadRequestException);
    const won = await controller.won(grant(), created.lead.id, { wonType: 'callback_completed' });
    expect(won.lead.stage).toBe('won');
    expect(won.lead.wonType).toBe('callback_completed');
    const lost = await controller.lost(grant(), created.lead.id, { lostReason: 'not_a_lead' });
    expect(lost.lead.stage).toBe('lost');
    expect(lost.lead.lostReason).toBe('not_a_lead');
  });

  it('lets only an admin assign, and hides credit and professional-handoff fields', async () => {
    const { controller, store } = harness();
    const created = await controller.create(grant(), { name: 'Harpreet', phone: '+393397770000' });
    store.silvi.add(created.lead.id);
    await expect(
      controller.assign(grant('agent', 'aima'), created.lead.id, { ownerId: 'aima', ownerName: 'Aima' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const assigned = await controller.assign(grant(), created.lead.id, { ownerId: 'ibrahim', ownerName: 'Ibrahim' });
    expect(assigned.lead.ownerId).toBe('ibrahim');
    expect(assigned.lead.stage).toBe('owner_assigned');
    const detail = await controller.one(grant(), created.lead.id);
    expect(detail.lead.silviNote).toBe('Transferred to Silvi');
    expect(JSON.stringify(detail)).not.toMatch(/bandMaxCents|holderInitials|handed_to_professional|transcript/);
  });

  it('runs a dry-run that does not write stages or enable lost/unreachable', async () => {
    const { controller, store } = harness();
    store.rows.push({
      id: 'old-1',
      fullName: 'Older',
      phone: '+393330007341',
      locale: 'it',
      source: 'whatsapp',
      deskE164: '+393330007341',
      deskStage: null,
      deskStageChangedAt: null,
      deskOwnerId: null,
      deskOwnerName: null,
      deskNextAction: null,
      deskNextActionDueAt: null,
      deskNotes: null,
      deskLabels: [],
      deskFlags: [],
      deskLostReason: null,
      deskWonType: null,
      deskLanguage: 'it',
      deskTopic: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    });
    store.callbacks.set('old-1', 'confirmed');
    const dry = await controller.dryRun(grant());
    expect(dry.dryRun.applied).toBe(false);
    expect(dry.dryRun.lostUnreachableAuto).toBe(false);
    expect(dry.dryRun.callbackBooked).toBe(1);
    expect(store.rows[0]?.deskStage).toBeNull();
  });

  it('does not call routeLead, financing, or Banks4All from this module', () => {
    const dir = join(__dirname);
    const source = readdirSync(dir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'))
      .map((name) => readFileSync(join(dir, name), 'utf8'))
      .join('\n');
    expect(source).not.toMatch(/routeLead|financing_needed|partners\.service/);
    expect(source).not.toMatch(/crmB4aReferrals\.(bandMaxCents|holderInitials)/);
    expect(source).toMatch(/crmB4aReferrals\.id/);
  });
});
