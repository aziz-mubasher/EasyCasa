import { Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional, UnauthorizedException } from '@nestjs/common';
import { and, asc, eq, isNotNull, isNull, lte, sql } from 'drizzle-orm';

import type { ApiConfig } from '../../config';
import { InjectConfig } from '../../config/inject-config.decorator';
import { CRM_REPOSITORY, type CrmRepository } from '../../crm/domain/ports';
import { DRIZZLE } from '../../db/db.module';
import type { Db } from '../../db/drizzle';
import { waCallRequests, waIntakeLeads, waVoiceCalls } from '../../db/schema';
import {
  waVoiceCallCallbacks,
  waVoiceCallsReceived,
  waVoiceCallsRejectedAgent,
  waVoiceRecordingsDeleted,
  waVoiceRecordingsStored,
} from '../../observability/metrics';
import { verifyElevenLabsSignature } from '../../callbacks/signature';
import { asVoiceLocale } from './pack';
import { agentIdOf, parsePostCall, recordingRetainUntil, type ParsedPostCall } from './post-call';
import { CALL_RECORDING_BUCKET, ElevenLabsConvai, VoiceRecordingStore } from './recording-store';

const SWEEP_MS = 15 * 60 * 1000;

export type VoiceCallView = {
  id: string;
  startedAt: string;
  durationS: number;
  language: string;
  summary: string;
  collected: unknown;
  hasRecording: boolean;
};

@Injectable()
export class VoiceCallsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(VoiceCallsService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  convai: ElevenLabsConvai;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
    private readonly recordings: VoiceRecordingStore,
    @Optional() @Inject(CRM_REPOSITORY) private readonly crm?: CrmRepository,
  ) {
    this.convai = new ElevenLabsConvai(config);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.sweepRetention().catch((err: unknown) => {
        this.log.warn(`recording retention failed: ${err instanceof Error ? err.message : 'unknown'}`);
      });
    }, SWEEP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async ingest(rawBody: string, signature: string | undefined, now = new Date()): Promise<{ received: true; duplicate?: boolean; ignored?: string }> {
    const secret = this.config.ELEVENLABS_WEBHOOK_SECRET.trim();
    if (!verifyElevenLabsSignature(rawBody, signature, secret, now.getTime())) {
      throw new UnauthorizedException();
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { received: true, ignored: 'not-json' };
    }
    const agentId = agentIdOf(body);
    if (!this.config.EC_CALL_AGENT_IDS.includes(agentId)) {
      const label = (agentId || 'missing').slice(0, 80);
      waVoiceCallsRejectedAgent.inc({ agent: label });
      this.log.warn(`post-call ignored agent=${label}`);
      return { received: true, ignored: 'agent' };
    }
    const parsed = parsePostCall(body, now);
    if ('ignore' in parsed) return { received: true, ignored: parsed.ignore };

    const inserted = await this.db.insert(waVoiceCalls).values({
      conversationId: parsed.conversationId,
      waId: parsed.waId ?? 'unknown',
      startedAt: parsed.startedAt,
      durationS: parsed.durationS,
      language: parsed.language,
      collected: parsed.collected,
      summary: parsed.summary,
      transcript: parsed.transcript,
    }).onConflictDoNothing().returning({ id: waVoiceCalls.id });
    if (!inserted[0]) return { received: true, duplicate: true };

    waVoiceCallsReceived.inc();
    const leadId = parsed.waId ? await this.attachLead(parsed) : null;
    if (leadId) {
      await this.db.update(waVoiceCalls).set({ leadId }).where(eq(waVoiceCalls.id, inserted[0].id));
    }
    if (parsed.callbackRequested && parsed.waId && leadId) {
      await this.openCallback(parsed, leadId);
    }
    await this.copyRecording(inserted[0].id, parsed);
    return { received: true };
  }

  async sweepRetention(now = new Date()): Promise<number> {
    const due = await this.db
      .select({ id: waVoiceCalls.id, key: waVoiceCalls.recordingObjectKey })
      .from(waVoiceCalls)
      .where(and(
        isNotNull(waVoiceCalls.recordingObjectKey),
        isNull(waVoiceCalls.recordingDeletedAt),
        lte(waVoiceCalls.recordingRetainUntil, now),
      ));
    let n = 0;
    for (const row of due) {
      if (!row.key) continue;
      await this.recordings.delete(row.key);
      await this.db.update(waVoiceCalls).set({ recordingDeletedAt: now }).where(eq(waVoiceCalls.id, row.id));
      waVoiceRecordingsDeleted.inc();
      n += 1;
    }
    return n;
  }

  async listForLead(leadId: string): Promise<VoiceCallView[]> {
    const rows = await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.leadId, leadId)).orderBy(asc(waVoiceCalls.startedAt));
    return rows.map((row) => this.toView(row));
  }

  async listForWaId(waId: string) {
    return this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.waId, waId)).orderBy(asc(waVoiceCalls.startedAt));
  }

  /** Audit must already have succeeded. Returns the private object stream. */
  async openRecording(leadId: string, callId: string): Promise<{ stream: NodeJS.ReadableStream; contentType: string }> {
    const [row] = await this.db.select().from(waVoiceCalls).where(eq(waVoiceCalls.id, callId)).limit(1);
    if (!row || row.leadId !== leadId || !row.recordingObjectKey || row.recordingDeletedAt) {
      throw new NotFoundException('Recording not found');
    }
    const opened = await this.recordings.open(row.recordingObjectKey);
    if (!opened) throw new NotFoundException('Recording not found');
    return opened;
  }

  /**
   * Delete our copy and ask ElevenLabs to delete the conversation.
   * The boolean is whether ElevenLabs confirmed deletion.
   */
  async eraseForWaId(waId: string): Promise<{ erased: number; elevenLabs: boolean[] }> {
    const rows = await this.listForWaId(waId);
    const elevenLabs: boolean[] = [];
    for (const row of rows) {
      if (row.recordingObjectKey && !row.recordingDeletedAt) {
        await this.recordings.delete(row.recordingObjectKey).catch((err: unknown) => {
          this.log.warn(`recording erase failed: ${err instanceof Error ? err.message : 'unknown'}`);
        });
      }
      elevenLabs.push(await this.convai.deleteConversation(row.conversationId));
    }
    const deleted = await this.db.delete(waVoiceCalls).where(eq(waVoiceCalls.waId, waId)).returning({ id: waVoiceCalls.id });
    return { erased: deleted.length, elevenLabs };
  }

  toView(row: typeof waVoiceCalls.$inferSelect): VoiceCallView {
    return {
      id: row.id,
      startedAt: row.startedAt.toISOString(),
      durationS: row.durationS,
      language: row.language,
      summary: row.summary,
      collected: row.collected,
      hasRecording: Boolean(row.recordingObjectKey) && !row.recordingDeletedAt,
    };
  }

  private async attachLead(parsed: ParsedPostCall): Promise<string | null> {
    if (!parsed.waId) return null;
    const [existing] = await this.db
      .select({ id: waIntakeLeads.id })
      .from(waIntakeLeads)
      .where(eq(waIntakeLeads.waId, parsed.waId))
      .orderBy(sql`${waIntakeLeads.createdAt} desc`)
      .limit(1);
    if (existing) return existing.id;
    const locale = asVoiceLocale(parsed.language) ?? 'en';
    const [created] = await this.db.insert(waIntakeLeads).values({
      waId: parsed.waId,
      venture: 'easycasa',
      product: 'easy_casa',
      route: 'call',
      locale,
      answers: {},
      intakeStatus: 'partial',
      summaryStatus: 'skipped',
    }).returning({ id: waIntakeLeads.id });
    return created?.id ?? null;
  }

  private async openCallback(parsed: ParsedPostCall, leadId: string): Promise<void> {
    let crmTaskId: string | null = null;
    if (this.crm && parsed.waId) {
      try {
        const phone = `+${parsed.waId}`;
        let contact = await this.crm.findContactByPhone(phone);
        if (!contact) {
          const named = parsed.collected.caller_name;
          const locale = parsed.language === 'en' || parsed.language === 'es' || parsed.language === 'it' ? parsed.language : 'en';
          contact = await this.crm.createContact({
            fullName: named && named !== '[removed]' ? named : 'WhatsApp',
            phone,
            locale,
            source: 'whatsapp',
          });
        }
        const task = await this.crm.createTask({
          contactId: contact.id,
          title: 'Call · WhatsApp · voice call',
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
        crmTaskId = task.id;
        await this.db.update(waIntakeLeads).set({ crmContactId: contact.id, updatedAt: new Date() }).where(eq(waIntakeLeads.id, leadId));
      } catch (err) {
        this.log.warn(`voice call CRM link failed: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    }
    await this.db.insert(waCallRequests).values({
      leadId,
      crmTaskId,
      customerPreference: parsed.collected.preferred_callback_time || null,
      durationMin: 15,
      callLanguage: asVoiceLocale(parsed.language) ?? 'it',
      status: 'requested',
    });
    waVoiceCallCallbacks.inc();
  }

  private async copyRecording(id: string, parsed: ParsedPostCall): Promise<void> {
    const retain = recordingRetainUntil(parsed.startedAt, this.config.CALL_RECORDING_RETENTION_DAYS);
    if (!retain) return;
    const audio = await this.convai.fetchAudio(parsed.conversationId);
    if (!audio) {
      this.log.warn(`call recording copy skipped conversation=${parsed.conversationId}`);
      return;
    }
    const key = `calls/${parsed.conversationId}`;
    await this.recordings.put(key, audio.bytes, audio.contentType);
    audio.bytes.fill(0);
    await this.db.update(waVoiceCalls).set({
      recordingObjectKey: key,
      recordingRetainUntil: retain,
    }).where(eq(waVoiceCalls.id, id));
    waVoiceRecordingsStored.inc();
    void CALL_RECORDING_BUCKET;
  }
}
