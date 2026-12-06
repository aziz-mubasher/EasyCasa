import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { spokenLength } from '@easycasa/shared';
import { and, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';

import type { ApiConfig } from '../../config';
import { InjectConfig } from '../../config/inject-config.decorator';
import { DRIZZLE } from '../../db/db.module';
import type { Db } from '../../db/drizzle';
import { waInboundMessages, waThreadOutbound } from '../../db/schema';
import {
  waConsultantTtsChars,
  waConsultantVoiceFallback,
  waConsultantVoicePreview,
  waConsultantVoicePreviewReused,
  waConsultantVoiceRenderSeconds,
  waConsultantVoiceSent,
} from '../../observability/metrics';
import { toE164 } from '../whatsapp-inbound.service';
import { WhatsAppCloudClient } from '../whatsapp-cloud.client';
import { encodeConsultantOpus } from './consultant-encode';
import { ConsultantTtsClient } from './consultant-tts';
import {
  CONSULTANT_RENDER_LOST_AFTER_MS,
  CONSULTANT_RENDER_SWEEP_MS,
  CONSULTANT_VOICE_TIMEOUT_MS,
  ConsultantPreviewCache,
  consultantDisclosureMode,
  consultantRenderIsLost,
  decideConsultantVoice,
  renderConsultantVoice,
  sweepLostConsultantRenders,
  type ConsultantVoiceDecision,
  type VoiceRenderResult,
} from './consultant-voice';
import { voiceManifest } from './manifest';
import { voiceString } from './pack';

const WINDOW_MS = 24 * 60 * 60 * 1000;

export type ConsultantVoiceContext = {
  locale: string | null;
  latestModality: string | null;
  charsThisMonth: number;
  disclosureDue: boolean;
};

/**
 * Consultant voice notes. There is no job queue in this repo: Send stores the
 * row and this service finishes the render after the response, with a 20s cap.
 * Audio stays in the preview cache. It is not written to disk, a table, or object storage.
 */
@Injectable()
export class ConsultantVoiceService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(ConsultantVoiceService.name);
  private readonly cache = new ConsultantPreviewCache();
  private readonly tts: ConsultantTtsClient;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
    private readonly cloud: WhatsAppCloudClient,
  ) {
    this.tts = new ConsultantTtsClient(config);
  }

  onModuleInit(): void {
    void this.sweepLost().catch((err: unknown) => {
      this.log.warn(`consultant voice sweep failed: ${err instanceof Error ? err.message : 'unknown'}`);
    });
    this.timer = setInterval(() => {
      void this.sweepLost().catch((err: unknown) => {
        this.log.warn(`consultant voice sweep failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
    }, CONSULTANT_RENDER_SWEEP_MS);
    this.timer.unref?.();
  }

  private modelFor(decision: { ttsModel: string | null }): string {
    return decision.ttsModel || this.config.ELEVENLABS_TTS_MODEL_RUNTIME || 'eleven_v3';
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  decide(
    text: string,
    ctx: ConsultantVoiceContext,
    windowOpen: boolean,
    options?: { operatorRequested?: boolean; maxSeconds?: number },
  ): ConsultantVoiceDecision {
    return decideConsultantVoice({
      enabled: this.config.WA_CONSULTANT_VOICE_ENABLED,
      approvedLocales: this.config.WA_VOICE_REPLY_LOCALES,
      locale: ctx.locale,
      windowOpen,
      latestModality: ctx.latestModality,
      text,
      maxChars: this.config.WA_CONSULTANT_VOICE_MAX_CHARS,
      charsThisMonth: ctx.charsThisMonth,
      charCap: this.config.WA_CONSULTANT_TTS_MONTHLY_CHAR_CAP,
      disclosureDue: ctx.disclosureDue,
      manifest: voiceManifest,
      operatorRequested: options?.operatorRequested,
      maxSeconds: options?.maxSeconds,
    });
  }

  async context(waId: string, windowExpiresAt: Date, now: Date): Promise<ConsultantVoiceContext> {
    const empty: ConsultantVoiceContext = {
      locale: null,
      latestModality: null,
      charsThisMonth: 0,
      disclosureDue: true,
    };
    try {
      const [latest] = await this.db
        .select({ modality: waInboundMessages.modality })
        .from(waInboundMessages)
        .where(eq(waInboundMessages.waId, waId))
        .orderBy(desc(waInboundMessages.receivedAt))
        .limit(1);
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const [usage] = await this.db
        .select({
          chars: sql<number>`coalesce(sum(${waThreadOutbound.ttsChars}), 0)::int`,
        })
        .from(waThreadOutbound)
        .where(gte(waThreadOutbound.sentAt, monthStart));
      const windowStart = new Date(windowExpiresAt.getTime() - WINDOW_MS);
      const [prior] = await this.db
        .select({ id: waThreadOutbound.id })
        .from(waThreadOutbound)
        .where(and(
          eq(waThreadOutbound.waId, waId),
          or(eq(waThreadOutbound.modality, 'voice'), eq(waThreadOutbound.modality, 'voice+text')),
          eq(waThreadOutbound.voiceStatus, 'sent'),
          isNull(waThreadOutbound.voiceFallbackReason),
          gte(waThreadOutbound.sentAt, windowStart),
        ))
        .limit(1);
      return {
        locale: null,
        latestModality: latest?.modality ?? null,
        charsThisMonth: Number(usage?.chars ?? 0),
        disclosureDue: !prior,
      };
    } catch (err) {
      this.log.warn(`consultant voice context skipped: ${err instanceof Error ? err.message : 'unknown'}`);
      return empty;
    }
  }

  /** Play in the browser. Kept in memory for 10 minutes. Never uploaded and never sent. */
  async preview(decision: ConsultantVoiceDecision): Promise<Buffer[]> {
    if (!decision.eligible || !decision.voiceId) {
      throw new Error(decision.reason ?? 'not_eligible');
    }
    const cached = this.cache.get(decision.spokenSha);
    if (cached) return cached;
    const parts: Buffer[] = [];
    for (const piece of decision.pieces) {
      const pcm = await this.tts.synthesize({
        text: piece,
        voiceId: decision.voiceId,
        model: this.modelFor(decision),
      });
      const ogg = await encodeConsultantOpus(pcm);
      parts.push(ogg);
    }
    this.cache.set(decision.spokenSha, parts);
    waConsultantVoicePreview.inc();
    waConsultantTtsChars.inc(spokenLength(decision.spoken));
    return parts;
  }

  /**
   * Runs after the HTTP response. Sends the text even when speech fails.
   * `prompt` is accepted and ignored so a caller cannot pass the English description through.
   */
  async deliver(input: {
    rowId: string;
    waId: string;
    phoneE164: string;
    phoneNumberId: string;
    finalText: string;
    decision: ConsultantVoiceDecision;
    prompt?: string;
    /** False sends the voice note without a following text bubble. */
    includeText?: boolean;
  }): Promise<VoiceRenderResult> {
    const started = Date.now();
    const decision = input.decision;
    const voiceId = decision.voiceId ?? '';
    const model = this.modelFor(decision);
    const disclosureText = decision.disclosureDue && decision.disclosureUrls.length === 0 && !decision.disclosureSpoken && decision.locale
      ? voiceString(decision.locale, 'voice.consultant_disclosure')
      : null;
    const result = await renderConsultantVoice({
      finalText: input.finalText,
      spokenSha: decision.spokenSha,
      pieces: decision.pieces,
      disclosureUrls: decision.disclosureUrls,
      disclosureText,
      timeoutMs: CONSULTANT_VOICE_TIMEOUT_MS,
      includeText: input.includeText !== false,
    }, {
      tts: (piece) => this.tts.synthesize({ text: piece, voiceId, model }),
      encode: (pcm) => encodeConsultantOpus(pcm),
      upload: (ogg) => this.cloud.uploadVoiceMedia(input.phoneNumberId, ogg),
      sendLink: (url) => this.cloud.sendVoiceNoteFrom(input.phoneNumberId, input.phoneE164, url),
      sendId: (mediaId) => this.cloud.sendVoiceNoteById(input.phoneNumberId, input.phoneE164, mediaId),
      sendText: (body) => this.cloud.sendTextFrom(input.phoneNumberId, input.phoneE164, body),
      cacheGet: (sha) => this.cache.get(sha),
      cacheSet: (sha, parts) => this.cache.set(sha, parts),
      claim: (part) => this.claimPart(input.rowId, part),
    });
    if (input.prompt !== undefined) {
      this.log.warn('consultant voice ignored a prompt field');
    }
    waConsultantVoiceRenderSeconds.observe((Date.now() - started) / 1000);
    if (result.reason === 'render_lost' && !result.textSent) {
      return result;
    }
    if (result.freshChars > 0) waConsultantTtsChars.inc(result.freshChars);
    if (result.reused) waConsultantVoicePreviewReused.inc();
    if (result.voiced && decision.locale) waConsultantVoiceSent.inc({ locale: decision.locale });
    if (result.reason) waConsultantVoiceFallback.inc({ reason: result.reason });
    const disclosureMode = consultantDisclosureMode(decision);
    try {
      await this.db.update(waThreadOutbound).set({
        providerMessageId: result.messageId,
        modality: result.voiced ? 'voice+text' : 'text',
        voiceStatus: result.voiced ? 'sent' : 'text',
        voiceFallbackReason: result.reason,
        ttsChars: result.ttsChars,
        ttsVoiceId: voiceId || null,
        ttsModel: model,
        audioParts: result.voiced ? result.audioParts : 0,
        audioDurationS: result.voiced ? result.audioDurationS : 0,
        audioBytes: result.voiced ? result.audioBytes : 0,
        spokenTextSha: decision.spokenSha,
        sentTextSha: decision.sentSha,
        disclosureMode,
      }).where(and(
        eq(waThreadOutbound.id, input.rowId),
        eq(waThreadOutbound.voiceStatus, 'rendering'),
      ));
    } catch (err) {
      this.log.warn(`consultant voice row update failed: ${err instanceof Error ? err.message : 'unknown'}`);
    }
    if (result.reason) {
      this.log.warn(`consultant voice fallback reason=${result.reason} sha=${decision.spokenSha}`);
    }
    return result;
  }

  /**
   * Boot and every 30s. A rendering row older than 60s is sent as text once.
   * Named after VoiceCallsService.sweepRetention, which is the VOICE-1 interval sweep.
   */
  async sweepLost(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - CONSULTANT_RENDER_LOST_AFTER_MS);
    return sweepLostConsultantRenders({
      loadDue: async () => {
        const rows = await this.db
          .select({
            id: waThreadOutbound.id,
            body: waThreadOutbound.body,
            waId: waThreadOutbound.waId,
            renderStartedAt: waThreadOutbound.renderStartedAt,
          })
          .from(waThreadOutbound)
          .where(and(
            eq(waThreadOutbound.voiceStatus, 'rendering'),
            lte(waThreadOutbound.renderStartedAt, cutoff),
          ));
        return rows.filter((row) => consultantRenderIsLost(row.renderStartedAt, now));
      },
      claimText: (id) => this.claimPart(id, 'text'),
      sendText: async (row) => {
        const phoneNumberId = await this.phoneNumberFor(row.waId);
        const sent = await this.cloud.sendTextFrom(phoneNumberId, toE164(row.waId), row.body);
        return { ok: sent.ok, messageId: sent.ok ? sent.messageId : null };
      },
      markLost: async (id, messageId) => {
        await this.db.update(waThreadOutbound).set({
          providerMessageId: messageId,
          modality: 'text',
          voiceStatus: 'text',
          voiceFallbackReason: 'render_lost',
        }).where(and(
          eq(waThreadOutbound.id, id),
          eq(waThreadOutbound.voiceStatus, 'rendering'),
        ));
        waConsultantVoiceFallback.inc({ reason: 'render_lost' });
      },
    });
  }

  private async claimPart(rowId: string, part: string): Promise<boolean> {
    const partJson = JSON.stringify([part]);
    const result = await this.db.execute(sql`
      UPDATE wa_thread_outbound
      SET parts_sent = COALESCE(parts_sent, '[]'::jsonb) || ${partJson}::jsonb
      WHERE id = ${rowId}::uuid
        AND voice_status = 'rendering'
        AND NOT (COALESCE(parts_sent, '[]'::jsonb) @> '["text"]'::jsonb)
        AND NOT (COALESCE(parts_sent, '[]'::jsonb) @> ${partJson}::jsonb)
      RETURNING id
    `);
    if (Array.isArray(result)) return result.length > 0;
    if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)) {
      return (result as { rows: unknown[] }).rows.length > 0;
    }
    return false;
  }

  private async phoneNumberFor(waId: string): Promise<string> {
    const [row] = await this.db
      .select({ phoneNumberId: waInboundMessages.phoneNumberId })
      .from(waInboundMessages)
      .where(eq(waInboundMessages.waId, waId))
      .orderBy(desc(waInboundMessages.receivedAt))
      .limit(1);
    const live = this.config.WHATSAPP_LIVE_PHONE_NUMBER_ID?.trim() ?? '';
    if (row?.phoneNumberId && live && row.phoneNumberId === live) return live;
    return this.config.WHATSAPP_PHONE_NUMBER_ID;
  }
}
