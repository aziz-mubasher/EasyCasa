import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';

import type { ApiConfig } from '../../config';
import { InjectConfig } from '../../config/inject-config.decorator';
import { DRIZZLE } from '../../db/db.module';
import type { Db } from '../../db/drizzle';
import { waInboundMessages } from '../../db/schema';
import { corpus } from '../intake/corpus';
import { waVoiceNotesIn, waVoiceSttFailed } from '../../observability/metrics';
import { VoiceNoteFetcher } from './fetch-note';
import { asVoiceLocale } from './pack';
import { probeAudioDurationSeconds, voiceNoteWithinBuildLimit } from './note-duration';
import { scrubTranscript } from './scrub-transcript';
import { ScribeClient } from './scribe';

const FAILURES_BEFORE_HANDOFF = 3;

export type VoiceAccept =
  | { kind: 'media' }
  | { kind: 'skip' }
  | { kind: 'ready'; localeToSet: string | null }
  | { kind: 'failed'; handoff: boolean };

@Injectable()
export class VoiceNotesService {
  private readonly log = new Logger(VoiceNotesService.name);

  fetcher: { fetch: VoiceNoteFetcher['fetch'] };
  scribe: { transcribe: ScribeClient['transcribe'] };
  duration: (bytes: Buffer) => Promise<number | null>;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectConfig() private readonly config: ApiConfig,
  ) {
    this.fetcher = new VoiceNoteFetcher(config);
    this.scribe = new ScribeClient(config);
    this.duration = probeAudioDurationSeconds;
  }

  /**
   * Transcribe a voice note shorter than 30 seconds, or leave it for the media refusal.
   * Longer notes are not sent to ElevenLabs. The audio buffer is wiped before this returns.
   */
  async accept(rowId: string, knownLocale: string | null): Promise<VoiceAccept> {
    const rows = await this.db.select().from(waInboundMessages).where(eq(waInboundMessages.id, rowId)).limit(1);
    const row = rows[0];
    if (!row || row.messageType !== 'audio') return { kind: 'skip' };
    if (!row.audioVoice || !this.config.WA_VOICE_IN_ENABLED) return { kind: 'media' };
    const mediaId = row.providerMediaId?.trim() ?? '';
    if (!mediaId) return this.fail(row.id, row.waId);

    const fetched = await this.fetcher.fetch(mediaId);
    if (!fetched.ok) {
      this.log.warn(`voice note fetch failed id=${row.id} reason=${fetched.reason}`);
      return this.fail(row.id, row.waId);
    }
    let bytes: Buffer | null = fetched.bytes;
    try {
      const seconds = await this.duration(bytes);
      if (!voiceNoteWithinBuildLimit(seconds)) {
        this.log.warn(`voice note left as media id=${row.id} seconds=${seconds ?? 'unknown'}`);
        return { kind: 'media' };
      }
      const language = asVoiceLocale(knownLocale);
      const transcribed = await this.scribe.transcribe(bytes, language);
      if (!transcribed.ok) {
        this.log.warn(`voice note stt failed id=${row.id} reason=${transcribed.reason}`);
        return this.fail(row.id, row.waId);
      }
      const transcript = scrubTranscript(transcribed.text, corpus.answer_max_chars, row.waId);
      const sttLanguage = transcribed.language;
      const localeToSet = knownLocale ? null : asVoiceLocale(sttLanguage);
      await this.db.update(waInboundMessages).set({
        modality: 'voice',
        transcript,
        sttLanguage,
        durationS: transcribed.durationS == null ? null : Math.max(0, Math.round(transcribed.durationS)),
        audioDiscardedAt: new Date(),
        sttFailed: false,
      }).where(eq(waInboundMessages.id, row.id));
      waVoiceNotesIn.inc({ locale: localeToSet ?? knownLocale ?? sttLanguage ?? 'und' });
      return { kind: 'ready', localeToSet };
    } finally {
      if (bytes) {
        bytes.fill(0);
        bytes = null;
      }
    }
  }

  private async fail(id: string, waId: string): Promise<VoiceAccept> {
    await this.db.update(waInboundMessages).set({
      modality: 'voice',
      sttFailed: true,
      audioDiscardedAt: new Date(),
    }).where(eq(waInboundMessages.id, id));
    waVoiceSttFailed.inc();
    const recent = await this.db
      .select({ sttFailed: waInboundMessages.sttFailed })
      .from(waInboundMessages)
      .where(and(eq(waInboundMessages.waId, waId), eq(waInboundMessages.audioVoice, true)))
      .orderBy(desc(waInboundMessages.receivedAt))
      .limit(FAILURES_BEFORE_HANDOFF);
    const handoff = recent.length >= FAILURES_BEFORE_HANDOFF && recent.every((item) => item.sttFailed);
    return { kind: 'failed', handoff };
  }
}
