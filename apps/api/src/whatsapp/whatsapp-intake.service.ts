import { BadGatewayException, Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional, ServiceUnavailableException } from '@nestjs/common';
import { and, desc, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import { callReasonLabel, parseCallBookingReason } from '@easycasa/shared';

import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { CRM_REPOSITORY, type CrmRepository } from '../crm/domain/ports';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/drizzle';
import { waCallRequests, waContacts, waInboundMessages, waIntakeLeads, waThreadOutbound } from '../db/schema';
import { EmailService } from '../email/email.service';
import { waHandleFor } from './wa-handle';
import { WhatsAppCloudClient } from './whatsapp-cloud.client';
import { WhatsAppClaudeClient } from './whatsapp-claude.client';
import { WhatsAppJourneyService } from './whatsapp-journey.service';
import { WhatsAppLeadAlertService } from './whatsapp-lead-alert.service';
import { LEAD_LINK_WINDOW_MS, PARTIAL_AFTER_MS, corpus, pickerLocales, questionIds, text } from './intake/corpus';
import templateCorpus from './intake/EC_WA_templates_v1.json';
import { approvedLanguageCodes, chooseTemplateLocale, reminderDue, workingMinutes } from './intake/rules';
import { parseTranslation, translateSystem, translateUser, type TranslateDirection } from './intake/translate-assist';
import { consultantBotAction, emptySession, reduceIntake, type IntakeSession, type InboundTurn, type Outbound } from './intake/machine';
import { VoiceNotesService } from './voice/voice-notes.service';
import { deliverVoicePlan, planVoiceReply } from './voice/plan-reply';
import { voiceManifest, type VoiceManifest } from './voice/manifest';
import { voiceString } from './voice/pack';
import { waVoiceNotUnderstood, waVoiceRepliesSent, waVoiceTextFallback } from '../observability/metrics';
import { parseSummary, summaryUserMessage, SUMMARY_SYSTEM, type SummaryInput } from './intake/summary';

const SWEEP_MS = 15 * 60 * 1000;
const ALERT_MS = 60 * 1000;
const MEDIA_TYPES = new Set(['image', 'audio', 'video', 'document', 'sticker']);

function toE164(waId: string): string {
  return `+${waId.replace(/^\+/, '').trim()}`;
}

function readSession(raw: unknown): IntakeSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as IntakeSession;
  if (typeof row.lastCustomerAt !== 'string' || !row.answers || typeof row.answers !== 'object') return null;
  return {
    locale: row.locale ?? null,
    route: row.route ?? null,
    cursor: typeof row.cursor === 'number' ? row.cursor : -1,
    answers: row.answers,
    media: Array.isArray(row.media) ? row.media : [],
    mediaNoticeSent: Boolean(row.mediaNoticeSent),
    disclosureSentAt: row.disclosureSentAt ?? null,
    lastCustomerAt: row.lastCustomerAt,
  };
}

const NOTICE_MS = 24 * 60 * 60 * 1000;

function turnFromRow(row: typeof waInboundMessages.$inferSelect): InboundTurn {
  const at = row.receivedAt.toISOString();
  if (row.modality === 'voice' && row.transcript && !row.sttFailed) {
    return { kind: 'text', modality: 'voice', text: row.transcript, at };
  }
  if (MEDIA_TYPES.has(row.messageType)) {
    return { kind: 'media', mediaType: row.messageType, at };
  }
  if (row.messageType === 'interactive' || row.messageType === 'button') {
    const match = row.body ? /\bid:\s*([a-z0-9_]+)/i.exec(row.body) : null;
    return { kind: 'interactive', interactiveId: match?.[1] ?? null, text: row.body, at };
  }
  return { kind: 'text', text: row.body, at };
}

function stageIds(route: string): string[] {
  const ids: string[] = [];
  for (const id of questionIds(route)) {
    const spec = corpus.questions[id as keyof typeof corpus.questions] as { type: string; rows?: string[]; buttons?: string[] } | undefined;
    if (spec && (spec.type === 'list' || spec.type === 'buttons')) {
      ids.push(...(spec.rows ?? []), ...(spec.buttons ?? []));
    }
  }
  return ids;
}

@Injectable()
export class WhatsAppIntakeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(WhatsAppIntakeService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private alertTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
    private readonly cloud: WhatsAppCloudClient,
    private readonly claude: WhatsAppClaudeClient,
    private readonly email: EmailService,
    private readonly journey: WhatsAppJourneyService,
    private readonly leadAlerts: WhatsAppLeadAlertService,
    private readonly voiceNotes: VoiceNotesService,
    @Optional() @Inject(CRM_REPOSITORY) private readonly crm?: CrmRepository,
  ) {}

  onModuleInit(): void {
    if (this.config.WA_INTAKE_ENABLED || this.config.WA_CALL_REQUESTS_ENABLED) {
    this.timer = setInterval(() => {
      void this.sweepPartial().catch((err: unknown) => {
        this.log.warn(`intake partial sweep failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
      void this.sweepCallReminders().catch((err: unknown) => {
        this.log.warn(`call reminder sweep failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
      void this.sweepLeadAlerts().catch((err: unknown) => {
        this.log.warn(`lead alert sweep failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
    }, SWEEP_MS);
    this.timer.unref?.();
    }
    if (this.config.WA_LEAD_ALERTS_ENABLED || this.config.WA_LEAD_DETAIL_ALERT_EMAIL.trim()) {
      this.alertTimer = setInterval(() => {
        void this.leadAlerts.sweep().catch((err: unknown) => {
          this.log.warn(`lead alert ladder failed: ${err instanceof Error ? err.message : 'unknown'}`);
        });
        void this.leadAlerts.sweepDetailEmails().catch((err: unknown) => {
          this.log.warn(`lead detail email failed: ${err instanceof Error ? err.message : 'unknown'}`);
        });
      }, ALERT_MS);
      this.alertTimer.unref?.();
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.alertTimer) clearInterval(this.alertTimer);
  }

  async handleInboundRow(id: string): Promise<void> {
    const rows = await this.db.select().from(waInboundMessages).where(eq(waInboundMessages.id, id)).limit(1);
    let row = rows[0];
    if (!row) return;
    const contact = await this.ensureContact(row);
    if (contact.blockedAt || contact.contactType === 'client') return;

    let session = readSession(contact.intakeState);
    const knownLocale = session?.locale ?? (contact.language && pickerLocales().includes(contact.language) ? contact.language : null);
    let localeFromVoice: string | null = null;
    if (row.messageType === 'audio') {
      const accepted = await this.voiceNotes.accept(row.id, knownLocale);
      const reloaded = await this.db.select().from(waInboundMessages).where(eq(waInboundMessages.id, id)).limit(1);
      row = reloaded[0] ?? row;
      if (accepted.kind === 'failed') {
        if (contact.voicePausedAt) return;
        if (accepted.handoff) {
          await this.handoffVoiceFailures(row.waId, session, knownLocale);
          return;
        }
        const locale = knownLocale ?? 'en';
        await this.sendAll(row.waId, [{
          type: 'text',
          body: voiceString(locale, 'voice.not_understood'),
          voice: { key: 'voice.not_understood' },
        }], { modality: 'voice', locale, disclosureDue: false, langNoticeDue: false });
        return;
      }
      if (accepted.kind === 'ready') localeFromVoice = accepted.localeToSet;
    }

    if (this.config.WA_CONSULTANT_REPLY_ENABLED && contact.consultantRepliedAt) {
      const turn = turnFromRow(row);
      const action = consultantBotAction(true, turn);
      if (action === 'silent') return;
      if (action === 'media') {
        const locale = (corpus.locales as readonly string[]).includes(contact.language ?? '') ? contact.language! : 'en';
        await this.sendAll(row.waId, [{ type: 'text', body: text(locale, 'intake.media_refused'), voice: { key: 'intake.media_refused' } }]);
        return;
      }
    }

    if (session && row.receivedAt.getTime() - Date.parse(session.lastCustomerAt) >= PARTIAL_AFTER_MS) {
      await this.writeLead(contact.waId, session, 'partial', null);
      session = null;
    }
    if (!session?.locale && contact.language && pickerLocales().includes(contact.language)) {
      session = { ...(session ?? emptySession(row.receivedAt.toISOString())), locale: contact.language };
    }
    if (!session?.locale && localeFromVoice) {
      session = { ...(session ?? emptySession(row.receivedAt.toISOString())), locale: localeFromVoice };
      await this.db.update(waContacts).set({ language: localeFromVoice, updatedAt: new Date() }).where(eq(waContacts.waId, row.waId));
    }
    const turn = turnFromRow(row);
    const result = reduceIntake(session, turn);
    if (turn.modality === 'voice' && result.outbound.some((message) => message.voice?.key === 'voice.not_understood')) {
      waVoiceNotUnderstood.inc();
    }
    const now = Date.now();
    const send = await this.sendAll(row.waId, result.outbound, {
      modality: turn.modality === 'voice' ? 'voice' : 'text',
      locale: result.session.locale,
      disclosureDue: !contact.voiceDisclosureAt || now - contact.voiceDisclosureAt.getTime() >= NOTICE_MS,
      langNoticeDue: !contact.voiceLangNoticeAt || now - contact.voiceLangNoticeAt.getTime() >= NOTICE_MS,
    });
    if (!send.ok) {
      this.log.warn(`intake send failed id=${row.id} reason=${send.reason}`);
      return;
    }
    if (send.disclosureSent || send.langNoticeSent) {
      await this.db.update(waContacts).set({
        voiceDisclosureAt: send.disclosureSent ? new Date() : contact.voiceDisclosureAt,
        voiceLangNoticeAt: send.langNoticeSent ? new Date() : contact.voiceLangNoticeAt,
        updatedAt: new Date(),
      }).where(eq(waContacts.waId, row.waId));
    }
    if (result.handoff && result.session.route && result.session.locale) {
      await this.writeLead(row.waId, result.session, 'complete', result.handoff.contactPref);
      await this.saveSession(row.waId, null);
    } else {
      await this.saveSession(row.waId, result.session);
    }
    await this.audit(row, result.outbound, send.messageId);
  }

  private async handoffVoiceFailures(waId: string, session: IntakeSession | null, locale: string | null): Promise<void> {
    const at = new Date().toISOString();
    const next = session ?? emptySession(at);
    if (!next.locale) next.locale = locale ?? 'en';
    if (!next.route) next.route = 'route_human';
    await this.db.update(waContacts).set({ voicePausedAt: new Date(), updatedAt: new Date() }).where(eq(waContacts.waId, waId));
    await this.writeLead(waId, next, 'partial', null);
    await this.saveSession(waId, null);
  }

  async sweepPartial(now = new Date()): Promise<number> {
    const rows = await this.db.select().from(waContacts).where(isNotNull(waContacts.intakeState));
    let n = 0;
    for (const contact of rows) {
      const session = readSession(contact.intakeState);
      if (!session?.route || !session.locale) continue;
      if (now.getTime() - Date.parse(session.lastCustomerAt) < PARTIAL_AFTER_MS) continue;
      await this.writeLead(contact.waId, session, 'partial', null);
      await this.saveSession(contact.waId, null);
      this.notifyLinkOnly();
      n += 1;
    }
    return n;
  }

  private async ensureContact(row: typeof waInboundMessages.$inferSelect) {
    const context = await this.journey.contactContext(row.waId);
    const existing = await this.db.select().from(waContacts).where(eq(waContacts.waId, row.waId)).limit(1);
    const handle = row.waHandle ?? waHandleFor(row.waId, this.config.WA_HANDLE_SECRET);
    if (!existing[0]) {
      const [created] = await this.db
        .insert(waContacts)
        .values({
          waId: row.waId,
          waHandle: handle,
          lastInboundAt: row.receivedAt,
          contactType: context.contactType,
          matchedUserId: context.userId,
          updatedAt: new Date(),
        })
        .returning();
      return created!;
    }
    const [updated] = await this.db
      .update(waContacts)
      .set({
        lastInboundAt: row.receivedAt,
        waHandle: existing[0].waHandle ?? handle,
        contactType: context.contactType,
        matchedUserId: context.userId ?? existing[0].matchedUserId,
        updatedAt: new Date(),
      })
      .where(eq(waContacts.waId, row.waId))
      .returning();
    return updated ?? existing[0];
  }

  private async saveSession(waId: string, session: IntakeSession | null): Promise<void> {
    await this.db.update(waContacts).set({ intakeState: session, updatedAt: new Date() }).where(eq(waContacts.waId, waId));
  }

  private async sendAll(
    waId: string,
    messages: Outbound[],
    voice?: { modality: 'text' | 'voice'; locale: string | null; disclosureDue: boolean; langNoticeDue: boolean; manifest?: VoiceManifest },
  ): Promise<{ ok: boolean; reason?: string; messageId: string | null; disclosureSent: boolean; langNoticeSent: boolean }> {
    const to = toE164(waId);
    const plan = planVoiceReply({
      messages,
      locale: voice?.locale ?? null,
      inboundModality: voice?.modality ?? 'text',
      replyEnabled: this.config.WA_VOICE_REPLY_ENABLED,
      approvedLocales: this.config.WA_VOICE_REPLY_LOCALES,
      manifest: voice?.manifest ?? voiceManifest,
      disclosureDue: voice?.disclosureDue ?? false,
      langNoticeDue: voice?.langNoticeDue ?? false,
    });
    for (const reason of plan.fallbacks) waVoiceTextFallback.inc({ reason });
    const delivered = await deliverVoicePlan(plan, {
      audio: (url) => this.cloud.sendVoiceNote(to, url),
      text: (body) => this.cloud.sendText(to, body),
      buttons: (body, buttons) => this.cloud.sendInteractiveButtons(to, body, buttons),
      list: (body, button, rows) => this.cloud.sendInteractiveList(to, body, button, rows),
    }, {
      audioFailed: () => {
        waVoiceTextFallback.inc({ reason: 'send_failed' });
        this.log.warn('voice note send failed; text still goes out');
      },
      audioSent: () => waVoiceRepliesSent.inc({ locale: voice?.locale ?? 'und' }),
    });
    return { ...delivered, disclosureSent: plan.disclosureSent, langNoticeSent: plan.langNoticeSent };
  }

  private async audit(row: typeof waInboundMessages.$inferSelect, messages: Outbound[], messageId: string | null): Promise<void> {
    if (messages.length === 0) return;
    const body = messages.map((message) => message.body).join('\n---\n');
    try {
      await this.db.update(waInboundMessages).set({ autoRepliedAt: new Date() }).where(eq(waInboundMessages.id, row.id));
      await this.db.insert(waThreadOutbound).values({
        waId: row.waId,
        waHandle: row.waHandle ?? waHandleFor(row.waId, this.config.WA_HANDLE_SECRET),
        providerMessageId: messageId,
        body,
        source: 'intake',
        actorUserId: null,
        sentAt: new Date(),
      });
    } catch (err) {
      this.log.warn(`intake audit insert failed id=${row.id}: ${err instanceof Error ? err.message : 'unknown'}`);
    }
  }

  private async writeLead(
    waId: string,
    session: IntakeSession,
    status: 'complete' | 'partial',
    contactPref: 'call' | 'write' | null,
  ): Promise<void> {
    if (!session.route || !session.locale) return;
    const since = new Date(Date.now() - LEAD_LINK_WINDOW_MS);
    const previous = await this.db
      .select()
      .from(waIntakeLeads)
      .where(and(eq(waIntakeLeads.waId, waId), gte(waIntakeLeads.createdAt, since)))
      .orderBy(desc(waIntakeLeads.createdAt))
      .limit(1);
    const values = {
      venture: 'easycasa',
      product: session.route === 'route_auction' ? 'easy_legenda' : 'easy_casa',
      route: session.route,
      locale: session.locale,
      answers: session.answers,
      media: session.media,
      intakeStatus: status,
      contactPref,
      bookingRequestId: null,
      bookingStatus: contactPref === 'call' ? 'request_until_confirmed' : null,
      disclosureSentAt: session.disclosureSentAt ? new Date(session.disclosureSentAt) : null,
      summaryStatus: this.config.WA_INTAKE_SUMMARY_ENABLED ? 'pending' : 'skipped',
      updatedAt: new Date(),
    };
    const leadId = previous[0]
      ? previous[0].id
      : (await this.db.insert(waIntakeLeads).values({ waId, ...values }).returning({ id: waIntakeLeads.id }))[0]?.id;
    if (previous[0]) {
      await this.db.update(waIntakeLeads).set(values).where(eq(waIntakeLeads.id, previous[0].id));
    }
    if (leadId && contactPref === 'call' && this.config.WA_CALL_REQUESTS_ENABLED) {
      await this.openCallRequest(leadId, waId, session);
    }
    if (leadId) {
      void this.leadAlerts.notifyLeadDetail(leadId).catch((err: unknown) => {
        this.log.warn(`lead detail email failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
    }
    if (!leadId || !this.config.WA_INTAKE_SUMMARY_ENABLED) return;
    await this.writeSummary(leadId, {
      route: session.route,
      locale: session.locale,
      answers: session.answers,
      stageIds: stageIds(session.route),
    });
  }

  private async writeSummary(leadId: string, input: SummaryInput): Promise<void> {
    try {
      const result = await this.claude.complete(SUMMARY_SYSTEM, summaryUserMessage(input), 1200);
      const summary = result.ok ? parseSummary(result.text, input.stageIds) : null;
      await this.db
        .update(waIntakeLeads)
        .set(summary ? { summary, summaryStatus: 'ready', updatedAt: new Date() } : { summaryStatus: 'failed', updatedAt: new Date() })
        .where(eq(waIntakeLeads.id, leadId));
    } catch (err) {
      this.log.warn(`intake summary failed: ${err instanceof Error ? err.message : 'unknown'}`);
      await this.db.update(waIntakeLeads).set({ summaryStatus: 'failed', updatedAt: new Date() }).where(eq(waIntakeLeads.id, leadId));
    }
  }

  private async openCallRequest(leadId: string, waId: string, session: IntakeSession): Promise<void> {
    const preference = session.answers['close.call_time'] ?? null;
    const reason = parseCallBookingReason(
      session.route === 'route_sell' ? 'sell' : session.route === 'route_auction' ? 'easy-legenda' : session.route === 'route_buy' ? 'buy' : 'other',
    );
    let crmContactId: string | null = null;
    let crmTaskId: string | null = null;
    if (this.crm) {
      try {
        const phone = toE164(waId);
        let contact = await this.crm.findContactByPhone(phone);
        if (!contact) {
          const named = session.answers['close.name'];
          const locale = session.locale === 'en' || session.locale === 'es' || session.locale === 'it' ? session.locale : 'en';
          contact = await this.crm.createContact({
            fullName: named && named !== 'skip' ? named : 'WhatsApp',
            phone,
            locale,
            source: 'whatsapp',
          });
        }
        crmContactId = contact.id;
        const task = await this.crm.createTask({
          contactId: contact.id,
          title: `Call · WhatsApp · ${reason ? callReasonLabel(reason, 'en') : 'Other'}`,
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
        crmTaskId = task.id;
        await this.db.update(waIntakeLeads).set({ crmContactId, updatedAt: new Date() }).where(eq(waIntakeLeads.id, leadId));
      } catch (err) {
        this.log.warn(`call request CRM link failed: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }
    await this.db.insert(waCallRequests).values({
      leadId,
      crmTaskId,
      customerPreference: preference,
      durationMin: 15,
      callLanguage: 'it',
      status: 'requested',
    });
  }

  /** Consultant writes in Italian or English, reads the customer locale, and sends it themselves. */
  async translateAssist(text: string, locale: string, direction: TranslateDirection = 'to_customer') {
    if (!this.config.WA_TRANSLATE_ASSIST_ENABLED) {
      throw new ServiceUnavailableException('translate assist is off');
    }
    const result = await this.claude.complete(translateSystem(direction, locale), translateUser(text), 800);
    if (!result.ok) throw new BadGatewayException('translate failed');
    const translation = parseTranslation(result.text);
    if (!translation) throw new BadGatewayException('translate failed');
    return { translation, machineTranslated: true as const, locale };
  }

  /** One reminder, two hours before a confirmed slot. Uses the intake interval, not a new scheduler. */
  async sweepCallReminders(now = new Date()): Promise<number> {
    if (!this.config.WA_CALL_REQUESTS_ENABLED) return 0;
    const rows = await this.db
      .select()
      .from(waCallRequests)
      .where(and(eq(waCallRequests.status, 'confirmed'), isNull(waCallRequests.reminderSentAt)));
    let n = 0;
    for (const row of rows) {
      if (!reminderDue({ status: row.status, slot: row.requestedSlot, reminderSentAt: row.reminderSentAt, now })) continue;
      const [lead] = await this.db.select().from(waIntakeLeads).where(eq(waIntakeLeads.id, row.leadId)).limit(1);
      if (!lead || !row.requestedSlot) continue;
      const approved = approvedLanguageCodes(await this.cloud.templateLanguageStatuses('ec_call_reminder'));
      const locale = chooseTemplateLocale(lead.locale, approved ?? []);
      if (!locale) {
        this.log.log(`call reminder held until ec_call_reminder is approved lead=${lead.id} locale=${lead.locale}`);
        continue;
      }
      const time = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).format(row.requestedSlot);
      const pack = templateCorpus.templates.ec_call_reminder[locale as keyof typeof templateCorpus.templates.ec_call_reminder];
      const send = await this.cloud.sendTemplate({
        phoneE164: `+${lead.waId}`,
        templateName: 'ec_call_reminder',
        languageCode: pack?.meta_language ?? locale,
        bodyParams: [time],
      });
      if (!send.ok) {
        this.log.warn(`call reminder send failed lead=${lead.id} reason=${send.reason}`);
        continue;
      }
      await this.db.update(waCallRequests).set({ reminderSentAt: now, updatedAt: now }).where(eq(waCallRequests.id, row.id));
      await this.db.insert(waThreadOutbound).values({
        waId: lead.waId,
        waHandle: waHandleFor(lead.waId, this.config.WA_HANDLE_SECRET),
        providerMessageId: send.messageId,
        body: time,
        templateName: 'ec_call_reminder',
        windowOpen: false,
        source: 'operator',
      });
      n += 1;
    }
    return n;
  }

  async sweepLeadAlerts(now = new Date()): Promise<number> {
    if (this.config.WA_LEAD_ALERTS_ENABLED) return 0;
    const recipients = this.config.WA_LEAD_ALERT_RECIPIENTS.split(',').map((item) => item.trim()).filter(Boolean);
    if (recipients.length === 0) return 0;
    const leads = await this.db.select().from(waIntakeLeads).where(sql`${waIntakeLeads.status} in ('new', 'assigned')`);
    let n = 0;
    for (const lead of leads) {
      const link = `${this.config.ADMIN_PUBLIC_URL.replace(/\/$/, '')}/#whatsapp/leads/${lead.id}`;
      if (lead.status === 'new' && !lead.assignAlertedAt && workingMinutes(lead.createdAt, now) >= this.config.WA_LEAD_ASSIGN_ALERT_MIN) {
        await this.db.update(waIntakeLeads).set({ assignAlertedAt: now }).where(eq(waIntakeLeads.id, lead.id));
        for (const to of recipients) void this.email.sendText(to, 'WhatsApp lead unassigned', `Open the lead:\n${link}\n`);
        n += 1;
      }
      const assignedAt = lead.assignedAt;
      if (
        lead.status === 'assigned' &&
        !lead.contactedAt &&
        !lead.windowAlertedAt &&
        assignedAt &&
        now.getTime() - assignedAt.getTime() >= this.config.WA_LEAD_WINDOW_ALERT_H * 60 * 60 * 1000
      ) {
        await this.db.update(waIntakeLeads).set({ windowAlertedAt: now }).where(eq(waIntakeLeads.id, lead.id));
        for (const to of recipients) void this.email.sendText(to, 'WhatsApp lead not contacted', `Open the lead:\n${link}\n`);
        n += 1;
      }
    }
    return n;
  }

  /** Link only. The message body never leaves the admin viewer. */
  private notifyLinkOnly(): void {
    const to = this.config.WHATSAPP_INBOUND_OPS_EMAIL.trim() || this.config.AGENCY_PUBLIC_EMAIL;
    const link = `${this.config.ADMIN_PUBLIC_URL.replace(/\/$/, '')}/#whatsapp`;
    void this.email.sendText(to, '1 WhatsApp intake is ready', `Open the conversation in the admin viewer:\n${link}\n`).catch((err: unknown) => {
      this.log.warn(`intake notify failed: ${err instanceof Error ? err.message : 'unknown'}`);
    });
  }
}
