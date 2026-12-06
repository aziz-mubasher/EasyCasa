import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';

import { signElevenLabs } from '../../callbacks/signature';
import { WhatsAppInboundAdminService } from '../whatsapp-inbound-admin.service';
import { WhatsAppInboundService, extractInboundMessages } from '../whatsapp-inbound.service';
import { WhatsAppIntakeService } from '../whatsapp-intake.service';
import { emptySession, reduceIntake } from '../intake/machine';
import { WaInboundDataSource } from '../../privacy/sources/wa-inbound.data-source';
import { waVoiceTextFallback } from '../../observability/metrics';
import { matchChoice } from './match-choice';
import { numberWords, VOICE_LOCALES, voiceString } from './pack';
import { deliverVoicePlan, planVoiceReply } from './plan-reply';
import { planClips, reviewHtml } from './render-plan';
import { scrubTranscript } from './scrub-transcript';
import { sha256, disclosureSpoken, DISCLOSURE_VOICE_KEY, splitSpoken, estimateOpusBytes, CLIP_MAX_BYTES } from './spoken';
import { voiceManifest } from './manifest';
import { VoiceNotesService } from './voice-notes.service';
import { VoiceCallsService } from './voice-calls.service';
import { recordingRetainUntil, parsePostCall } from './post-call';
import type { VoiceManifest } from './manifest';

const SECRET = 'voice-test-secret';
const SENDER = '393331110000';

function payload(audio: { id: string; voice?: boolean }) {
  return {
    object: 'whatsapp_business_account',
    entry: [{
      changes: [{
        value: {
          metadata: { phone_number_id: 'pnid' },
          messages: [{
            id: 'wamid.VOICE1',
            from: SENDER,
            timestamp: '1765000000',
            type: 'audio',
            audio,
          }],
        },
      }],
    }],
  };
}

function clip(key: string, locale: string, spoken: string, textSha = sha256(spoken)): VoiceManifest['clips'][number] {
  return {
    string_key: key,
    locale,
    key: 'abc',
    url: `https://clips.example/${locale}/${key}.ogg`,
    duration_s: 4,
    voice_id: 'voice',
    model: 'eleven_v3',
    text_sha: textSha,
    rendered_at: '2026-12-06T00:00:00.000Z',
  };
}

describe('inbound voice notes', () => {
  it('keeps a voice note and refuses an audio file', () => {
    const voice = extractInboundMessages(payload({ id: 'media-1', voice: true }));
    expect(voice[0]).toMatchObject({ messageType: 'audio', audioVoice: true, providerMediaId: 'media-1' });
    const file = extractInboundMessages(payload({ id: 'media-2' }));
    expect(file[0]).toMatchObject({ audioVoice: false, providerMediaId: 'media-2' });
  });

  it('processes the same provider message id once', async () => {
    const seen = new Set<string>();
    const svc = Object.create(WhatsAppInboundService.prototype) as WhatsAppInboundService;
    (svc as unknown as { config: { WA_HANDLE_SECRET: string } }).config = { WA_HANDLE_SECRET: SECRET };
    (svc as unknown as { db: unknown }).db = {
      insert: () => ({
        values: (values: { providerMessageId: string }) => ({
          onConflictDoNothing: () => ({
            returning: async () => {
              if (seen.has(values.providerMessageId)) return [];
              seen.add(values.providerMessageId);
              return [{ id: 'row-1' }];
            },
          }),
        }),
      }),
    };
    const body = payload({ id: 'media-1', voice: true });
    await expect(svc.persistNewMessages(body)).resolves.toEqual(['row-1']);
    await expect(svc.persistNewMessages(body)).resolves.toEqual([]);
  });

  it('transcribes a voice note, scrubs it, and wipes the buffer', async () => {
    const bytes = Buffer.from('audio-bytes');
    let stored = '';
    const row = {
      id: 'row-1',
      messageType: 'audio',
      audioVoice: true,
      providerMediaId: 'media-1',
      waId: SENDER,
    };
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [row],
            orderBy: () => ({ limit: async () => [] }),
          }),
        }),
      }),
      update: () => ({
        set: (values: { transcript?: string }) => {
          if (values.transcript) stored = values.transcript;
          return { where: async () => [] };
        },
      }),
    };
    const svc = new VoiceNotesService(db as never, {
      WA_VOICE_IN_ENABLED: true,
      ELEVENLABS_STT_API_KEY: 'stt',
      ELEVENLABS_STT_MODEL: 'scribe_v2',
      ELEVENLABS_API_BASE_URL: 'https://api.elevenlabs.io',
      WA_VOICE_MAX_BYTES: 1024,
      WHATSAPP_GRAPH_VERSION: 'v21.0',
      WHATSAPP_TOKEN: 'token',
    } as never);
    svc.fetcher = { fetch: async () => ({ ok: true as const, bytes }) };
    svc.duration = async () => 8;
    svc.scribe = {
      transcribe: async () => ({
        ok: true as const,
        text: `ciao RSSMRA85T10A562S via Roma 10`,
        language: 'it',
        durationS: 3,
      }),
    };
    const accepted = await svc.accept('row-1', null);
    expect(accepted).toEqual({ kind: 'ready', localeToSet: 'it' });
    expect(stored).not.toContain('RSSMRA85T10A562S');
    expect(stored.toLowerCase()).not.toContain('via roma');
    expect(bytes.every((byte) => byte === 0)).toBe(true);
  });

  it('does not send a voice note of 30 seconds or more to ElevenLabs', async () => {
    const bytes = Buffer.from('long-note');
    let called = false;
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{
              id: 'row-1',
              messageType: 'audio',
              audioVoice: true,
              providerMediaId: 'media-1',
              waId: SENDER,
            }],
          }),
        }),
      }),
    };
    const svc = new VoiceNotesService(db as never, { WA_VOICE_IN_ENABLED: true } as never);
    svc.fetcher = { fetch: async () => ({ ok: true as const, bytes }) };
    svc.duration = async () => 30;
    svc.scribe = {
      transcribe: async () => {
        called = true;
        return { ok: true as const, text: 'no', language: 'it', durationS: 30 };
      },
    };
    await expect(svc.accept('row-1', 'it')).resolves.toEqual({ kind: 'media' });
    expect(called).toBe(false);
    expect(bytes.every((byte) => byte === 0)).toBe(true);
  });

  it('does not transcribe an audio file', async () => {
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => [{ id: 'row-1', messageType: 'audio', audioVoice: false, waId: SENDER }] }),
        }),
      }),
    };
    const svc = new VoiceNotesService(db as never, { WA_VOICE_IN_ENABLED: true } as never);
    svc.fetcher = { fetch: async () => { throw new Error('should not fetch'); } };
    await expect(svc.accept('row-1', 'it')).resolves.toEqual({ kind: 'media' });
  });

  it('does not persist inbound audio bytes', () => {
    const dir = path.join(__dirname);
    const files = ['fetch-note.ts', 'scribe.ts', 'voice-notes.service.ts', 'read-capped.ts'];
    const banned = ['writeFile', 'createWriteStream', 'putObject', 'appendFile', 'minio'];
    for (const file of files) {
      const source = readFileSync(path.join(dir, file), 'utf8');
      for (const word of banned) expect(source).not.toContain(word);
    }
    const scribe = readFileSync(path.join(dir, 'scribe.ts'), 'utf8');
    expect(scribe).not.toContain('enable_logging=false');
    const inbound = readFileSync(path.join(__dirname, '../whatsapp-inbound.service.ts'), 'utf8');
    const intake = readFileSync(path.join(__dirname, '../whatsapp-intake.service.ts'), 'utf8');
    expect(inbound).not.toContain('graph.facebook.com');
    expect(intake).not.toContain('graph.facebook.com');
    expect(inbound).not.toContain('downloadMedia');
    expect(intake).not.toContain('downloadMedia');
  });
});

describe('scrub and list matching', () => {
  const dirty = 'RSSMRA85T10A562S IT60X0542811101000000123456 RGE 123/2024 via Roma 10';

  it('removes identifiers in every picker locale', () => {
    for (const locale of VOICE_LOCALES) {
      const cleaned = scrubTranscript(`${locale} ${dirty}`, 1000, SENDER);
      expect(cleaned).not.toContain('RSSMRA85T10A562S');
      expect(cleaned).not.toContain('IT60X0542811101000000123456');
      expect(cleaned).not.toMatch(/RGE/i);
      expect(cleaned.toLowerCase()).not.toContain('via roma');
    }
  });

  it('matches labels, digits and short number words, and refuses guesses', () => {
    const options = [
      { id: 'a', label: 'Comprare casa' },
      { id: 'b', label: 'Vendere casa' },
    ];
    expect(matchChoice('vorrei comprare casa', options, 'it')).toEqual({ kind: 'one', id: 'a' });
    expect(matchChoice('2', options, 'it')).toEqual({ kind: 'one', id: 'b' });
    expect(matchChoice('uno', options, 'it')).toEqual({ kind: 'one', id: 'a' });
    expect(matchChoice('oggi vorrei capire se sei ancora disponibile per la visita', options, 'it')).toEqual({ kind: 'none' });
    expect(matchChoice('uno e due', options, 'it').kind).toBe('many');

    for (const locale of VOICE_LOCALES) {
      const words = numberWords(locale);
      const local = [
        { id: 'one', label: 'alpha' },
        { id: 'two', label: 'beta' },
      ];
      expect(matchChoice(words[0]![0]!, local, locale)).toEqual({ kind: 'one', id: 'one' });
      expect(matchChoice(words[1]![words[1]!.length - 1]!, local, locale)).toEqual({ kind: 'one', id: 'two' });
      const long = `${words[1]![0]} ${'parola '.repeat(8)}`;
      expect(matchChoice(long, local, locale)).toEqual({ kind: 'none' });
    }
    expect(matchChoice('੧', [{ id: 'one', label: 'alpha' }], 'pa')).toEqual({ kind: 'one', id: 'one' });
    expect(matchChoice('٢', [{ id: 'a', label: 'alpha' }, { id: 'b', label: 'beta' }], 'ar')).toEqual({ kind: 'one', id: 'b' });
  });

  it('takes a spoken route number as the menu choice', () => {
    const session = emptySession('2026-12-06T10:00:00.000Z');
    session.locale = 'it';
    const turn = reduceIntake(session, { kind: 'text', modality: 'voice', text: 'uno', at: session.lastCustomerAt });
    expect(turn.session.route).toBe('route_buy');
    const fresh = emptySession('2026-12-06T10:00:00.000Z');
    fresh.locale = 'it';
    const noisy = reduceIntake(fresh, {
      kind: 'text',
      modality: 'voice',
      text: 'oggi vorrei capire se sei ancora disponibile per la visita della casa',
      at: fresh.lastCustomerAt,
    });
    expect(noisy.outbound[0]?.voice?.key).toBe('voice.not_understood');
  });
});

describe('mirror rule', () => {
  const spoken = voiceString('it', 'voice.not_understood');
  const disclosure = disclosureSpoken('it');
  const manifest: VoiceManifest = {
    schema: 'test',
    clips: [
      clip('voice.not_understood', 'it', spoken),
      clip(DISCLOSURE_VOICE_KEY, 'it', disclosure),
    ],
  };

  const base = {
    locale: 'it',
    replyEnabled: true,
    approvedLocales: ['it'],
    manifest,
    langNoticeDue: true,
  };

  it('voices a voice note and stays text for a typed message', () => {
    const message = { type: 'text' as const, body: spoken, voice: { key: 'voice.not_understood' } };
    const voiced = planVoiceReply({ ...base, messages: [message], inboundModality: 'voice', disclosureDue: false });
    expect(voiced.sends[0]).toMatchObject({ kind: 'audio' });
    expect(voiced.sends.some((item) => item.kind === 'text' && item.body === spoken)).toBe(true);
    const typed = planVoiceReply({ ...base, messages: [message], inboundModality: 'text', disclosureDue: false });
    expect(typed.sends.every((item) => item.kind !== 'audio')).toBe(true);
  });

  it('sends the language notice once when the locale is not approved', () => {
    const message = { type: 'text' as const, body: 'hello' };
    const first = planVoiceReply({
      ...base,
      locale: 'hi',
      approvedLocales: ['it'],
      messages: [message],
      inboundModality: 'voice',
      disclosureDue: false,
      langNoticeDue: true,
    });
    expect(first.sends[0]).toMatchObject({ kind: 'text', body: voiceString('hi', 'voice.lang_text_only') });
    expect(first.fallbacks).toContain('locale_off');
    const second = planVoiceReply({
      ...base,
      locale: 'hi',
      approvedLocales: ['it'],
      messages: [message],
      inboundModality: 'voice',
      disclosureDue: false,
      langNoticeDue: false,
    });
    expect(second.sends.map((item) => item.kind === 'text' ? item.body : '')).not.toContain(voiceString('hi', 'voice.lang_text_only'));
  });

  it('drops a stale clip and still sends the text', async () => {
    const stale: VoiceManifest = {
      schema: 'test',
      clips: [clip('voice.not_understood', 'it', spoken, sha256('old copy'))],
    };
    const message = { type: 'text' as const, body: spoken, voice: { key: 'voice.not_understood' } };
    const plan = planVoiceReply({
      ...base,
      manifest: stale,
      messages: [message],
      inboundModality: 'voice',
      disclosureDue: false,
    });
    expect(plan.fallbacks).toContain('stale_clip');
    expect(plan.sends.every((item) => item.kind !== 'audio')).toBe(true);
    const before = (await waVoiceTextFallback.get()).values.find((row) => row.labels.reason === 'stale_clip')?.value ?? 0;
    const svc = Object.create(WhatsAppIntakeService.prototype) as WhatsAppIntakeService;
    (svc as unknown as { config: unknown; log: { warn: () => void } }).config = {
      WA_VOICE_REPLY_ENABLED: true,
      WA_VOICE_REPLY_LOCALES: ['it'],
    };
    (svc as unknown as { log: { warn: () => void } }).log = { warn: () => undefined };
    (svc as unknown as { cloud: unknown }).cloud = {
      sendVoiceNote: vi.fn(),
      sendText: vi.fn().mockResolvedValue({ ok: true, messageId: 'm1' }),
      sendInteractiveButtons: vi.fn(),
      sendInteractiveList: vi.fn(),
    };
    await (svc as unknown as { sendAll: (...args: unknown[]) => Promise<unknown> }).sendAll(SENDER, [message], {
      modality: 'voice',
      locale: 'it',
      disclosureDue: false,
      langNoticeDue: false,
      manifest: stale,
    });
    const after = (await waVoiceTextFallback.get()).values.find((row) => row.labels.reason === 'stale_clip')?.value ?? 0;
    expect(after).toBeGreaterThan(before);
    expect((svc as unknown as { cloud: { sendVoiceNote: ReturnType<typeof vi.fn> } }).cloud.sendVoiceNote).not.toHaveBeenCalled();
  });

  it('never voices a customer-data parameter', () => {
    const message = { type: 'text' as const, body: 'Ciao Ada', voice: { key: 'echo.name', params: { name: 'Ada' } } };
    const plan = planVoiceReply({ ...base, messages: [message], inboundModality: 'voice', disclosureDue: false });
    expect(plan.fallbacks).toContain('not_voiceable');
    expect(plan.sends.filter((item) => item.kind === 'audio')).toHaveLength(0);
    expect(plan.sends).toContainEqual({ kind: 'text', body: 'Ciao Ada' });
  });

  it('plays the disclosure clip only on the first voice reply of the window', () => {
    const message = { type: 'text' as const, body: spoken, voice: { key: 'voice.not_understood' } };
    const first = planVoiceReply({ ...base, messages: [message], inboundModality: 'voice', disclosureDue: true });
    expect(first.sends[0]).toMatchObject({ kind: 'audio', key: DISCLOSURE_VOICE_KEY });
    const later = planVoiceReply({ ...base, messages: [message], inboundModality: 'voice', disclosureDue: false });
    expect(later.sends.filter((item) => item.kind === 'audio' && item.key === DISCLOSURE_VOICE_KEY)).toHaveLength(0);
  });

  it('sends the text when the audio send fails', async () => {
    const plan = planVoiceReply({
      ...base,
      messages: [{ type: 'text', body: spoken, voice: { key: 'voice.not_understood' } }],
      inboundModality: 'voice',
      disclosureDue: false,
    });
    const text = vi.fn().mockResolvedValue({ ok: true, messageId: 'm1' });
    const delivered = await deliverVoicePlan(plan, {
      audio: async () => ({ ok: false, reason: 'http' }),
      text,
      buttons: async () => ({ ok: true }),
      list: async () => ({ ok: true }),
    }, { audioFailed: () => undefined, audioSent: () => undefined });
    expect(delivered.ok).toBe(true);
    expect(text).toHaveBeenCalledWith(spoken);
  });
});

describe('post-call recordings', () => {
  function signed(body: string, now: Date): string {
    return signElevenLabs(body, SECRET, Math.floor(now.getTime() / 1000));
  }

  function event(callback = true, agentId = 'agent_4101m7mysnsyfv7v1bwh9gjp0r7b') {
    return JSON.stringify({
      type: 'post_call_transcription',
      data: {
        agent_id: agentId,
        conversation_id: 'conv-1',
        metadata: {
          start_time_unix_secs: 1765000000,
          call_duration_secs: 42,
          phone_call: { external_number: `+${SENDER}` },
        },
        analysis: {
          transcript_summary: 'asked for a call',
          data_collection_results: {
            callback_requested: { value: callback ? 'true' : 'false' },
            preferred_callback_time: { value: 'domani mattina' },
            caller_name: { value: 'Ada' },
            language: { value: 'it' },
          },
        },
        transcript: [{ role: 'user', message: 'vorrei un richiamo' }],
      },
    });
  }

  function service(retention: number | null) {
    const inserts: unknown[] = [];
    const updates: unknown[] = [];
    let due: unknown[] = [];
    const db = {
      inserts,
      updates,
      setDue(rows: unknown[]) { due = rows; },
      insert: () => ({
        values: (values: unknown) => {
          inserts.push(values);
          const call = inserts.length;
          const returning = async () => (call === 1 ? [{ id: 'call-row' }] : [{ id: 'lead-1' }]);
          return { onConflictDoNothing: () => ({ returning }), returning };
        },
      }),
      select: () => ({
        from: () => ({
          where: () => Object.assign(Promise.resolve(due), {
            orderBy: () => ({ limit: async () => [] }),
            limit: async () => [],
          }),
        }),
      }),
      update: () => ({
        set: (values: unknown) => {
          updates.push(values);
          return { where: async () => [] };
        },
      }),
      delete: () => ({
        where: () => ({ returning: async () => [{ id: 'call-row' }] }),
      }),
    };
    const recordings = { put: vi.fn(), delete: vi.fn(), open: vi.fn() };
    const crm = {
      findContactByPhone: vi.fn().mockResolvedValue(null),
      createContact: vi.fn().mockResolvedValue({ id: 'crm-1' }),
      createTask: vi.fn().mockResolvedValue({ id: 'task-1' }),
    };
    const svc = new VoiceCallsService(
      db as never,
      { ELEVENLABS_WEBHOOK_SECRET: SECRET, CALL_RECORDING_RETENTION_DAYS: retention, EC_CALL_AGENT_IDS: ['agent_4101m7mysnsyfv7v1bwh9gjp0r7b'], ELEVENLABS_API_KEY: 'key', ELEVENLABS_API_BASE_URL: 'https://api.elevenlabs.io' } as never,
      recordings as never,
      crm as never,
    );
    svc.convai = {
      fetchAudio: vi.fn().mockResolvedValue({ bytes: Buffer.from('call-audio'), contentType: 'audio/mpeg' }),
      deleteConversation: vi.fn().mockResolvedValue(true),
    } as never;
    return { svc, db, recordings, crm };
  }

  it('stores nothing when the agent is not the EasyCasa call agent', async () => {
    const { svc, db, crm, recordings } = service(null);
    const now = new Date('2026-12-06T10:00:00.000Z');
    const body = event(true, 'agent_other_workspace');
    await expect(svc.ingest(body, signed(body, now), now)).resolves.toMatchObject({ received: true, ignored: 'agent' });
    expect(db.inserts).toHaveLength(0);
    expect(crm.createTask).not.toHaveBeenCalled();
    expect(recordings.put).not.toHaveBeenCalled();
  });

  it('rejects a bad signature', async () => {
    const { svc } = service(null);
    const now = new Date('2026-12-06T10:00:00.000Z');
    await expect(svc.ingest(event(), 't=1,v0=dead', now)).rejects.toThrow();
  });

  it('stores one callback request and one CRM task', async () => {
    const { svc, db, crm, recordings } = service(null);
    const now = new Date('2026-12-06T10:00:00.000Z');
    const body = event(true);
    await expect(svc.ingest(body, signed(body, now), now)).resolves.toMatchObject({ received: true });
    const again = service(null);
    (again.db as unknown as { insert: () => { values: () => { onConflictDoNothing: () => { returning: () => Promise<unknown[]> } } } }).insert = () => ({
      values: () => ({ onConflictDoNothing: () => ({ returning: async () => [] }) }),
    });
    await expect(again.svc.ingest(body, signed(body, now), now)).resolves.toMatchObject({ duplicate: true });
    expect(crm.createTask).toHaveBeenCalledOnce();
    expect(db.inserts.some((row) => JSON.stringify(row).includes('requested'))).toBe(true);
    expect(recordings.put).not.toHaveBeenCalled();
  });

  it('copies a recording only when retention is set, then deletes it on the sweep', async () => {
    expect(recordingRetainUntil(new Date(), null)).toBeNull();
    const closed = service(null);
    const now = new Date('2026-12-06T10:00:00.000Z');
    const body = event(false);
    await closed.svc.ingest(body, signed(body, now), now);
    expect(closed.recordings.put).not.toHaveBeenCalled();

    const open = service(7);
    await open.svc.ingest(body, signed(body, now), now);
    expect(open.recordings.put).toHaveBeenCalledWith('calls/conv-1', expect.any(Buffer), 'audio/mpeg');
    open.db.setDue([{ id: 'call-row', key: 'calls/conv-1' }]);
    await expect(open.svc.sweepRetention(new Date('2026-12-20T10:00:00.000Z'))).resolves.toBe(1);
    expect(open.recordings.delete).toHaveBeenCalledWith('calls/conv-1');
  });

  it('audits a recording reveal and never publishes a URL', async () => {
    const source = readFileSync(path.join(__dirname, 'recording-store.ts'), 'utf8');
    expect(source).not.toContain('getSignedUrl');
    expect(source).not.toContain('public-read');
    const audit = { record: vi.fn().mockResolvedValue({ id: 'audit-1' }) };
    const calls = { openRecording: vi.fn().mockResolvedValue({ stream: Readable.from(['x']), contentType: 'audio/ogg' }) };
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 'audit-1' }] }) }) }),
    };
    const admin = new WhatsAppInboundAdminService(
      db as never,
      audit as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      calls as never,
    );
    await admin.openVoiceRecording('lead-1', 'call-1', 'actor-1');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'whatsapp_call_recording_reveal',
      resourceId: 'call-1',
    }));
    expect(calls.openRecording).toHaveBeenCalledWith('lead-1', 'call-1');
    const parsed = parsePostCall(JSON.parse(event()));
    expect(parsed).not.toHaveProperty('url');
    const { svc } = service(null);
    expect(svc.toView({
      id: 'call-1',
      startedAt: nowish(),
      durationS: 10,
      language: 'it',
      summary: 's',
      collected: {},
      recordingObjectKey: 'calls/conv-1',
      recordingDeletedAt: null,
    } as never)).not.toHaveProperty('url');
  });

  it('includes transcripts, call rows and recordings in export and erasure', async () => {
    const voice = {
      listForWaId: vi.fn().mockResolvedValue([{
        id: 'call-1',
        conversationId: 'conv-1',
        language: 'it',
        summary: 's',
        transcript: 't',
        collected: {},
        recordingObjectKey: 'calls/conv-1',
      }]),
      eraseForWaId: vi.fn().mockResolvedValue({ erased: 1, elevenLabs: [true] }),
    };
    let orders = 0;
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ phoneE164: `+${SENDER}` }],
            orderBy: async () => {
              orders += 1;
              if (orders !== 1) return [];
              return [{
                providerMessageId: 'm1',
                messageType: 'audio',
                body: 'media',
                modality: 'voice',
                transcript: 'ciao dalla nota',
                contactName: null,
                receivedAt: new Date('2026-12-06T10:00:00.000Z'),
                autoRepliedAt: null,
              }];
            },
          }),
        }),
      }),
      delete: () => ({ where: () => ({ returning: async () => [] }) }),
    };
    const src = new WaInboundDataSource(db as never, voice as never);
    const exported = await src.collect('user-1');
    expect(JSON.stringify(exported)).toContain('voice_call');
    expect(JSON.stringify(exported)).toContain('ciao dalla nota');
    expect(JSON.stringify(exported)).toContain('conv-1');
    const erased = await src.erase('user-1');
    expect(voice.eraseForWaId).toHaveBeenCalled();
    expect(erased.erased).toBeGreaterThan(0);
    expect(erased.note).toContain('elevenlabs delete ok');
  });
});

describe('render plan', () => {
  it('skips Hindi until a voice id is set and writes a review page', () => {
    const planned = planClips();
    expect(planned.skippedLocales).toContain('hi');
    expect(planned.clips.some((clip) => clip.locale === 'it')).toBe(true);
    const withHindi = planClips({ hindiVoiceId: 'hindi-voice' });
    expect(withHindi.skippedLocales).not.toContain('hi');
    const html = reviewHtml('it', [{ key: 'welcome.disclosure', spoken: 'Le risponde un assistente automatico', src: null, seconds: 3 }]);
    expect(html).toContain('Le risponde un assistente automatico');
    expect(html).toContain('<audio');
  });

  it('splits an oversized string into ordered parts and keeps the manifest under 500 KB', () => {
    const sentence = 'Questa frase resta sotto il limite del messaggio vocale. ';
    const spoken = sentence.repeat(80).trim();
    const parts = splitSpoken(spoken);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(estimateOpusBytes(part)).toBeLessThanOrEqual(CLIP_MAX_BYTES);
    expect(parts.join(' ')).toBe(spoken);
    for (const row of voiceManifest.clips) {
      expect(row.bytes).toBeLessThanOrEqual(CLIP_MAX_BYTES);
    }
    const digest = sha256(spoken);
    const manifest: VoiceManifest = {
      schema: 'test',
      clips: [1, 2].map((part) => ({
        string_key: 'long.body',
        locale: 'it',
        key: `part-${part}`,
        url: `https://clips.example/${part}.ogg`,
        duration_s: 40,
        bytes: 1000,
        part,
        parts: 2,
        voice_id: 'voice',
        model: 'eleven_v3',
        text_sha: digest,
        rendered_at: '2026-12-06T00:00:00.000Z',
      })),
    };
    const plan = planVoiceReply({
      messages: [{ type: 'text', body: spoken, voice: { key: 'long.body' } }],
      locale: 'it',
      inboundModality: 'voice',
      replyEnabled: true,
      approvedLocales: ['it'],
      manifest,
      disclosureDue: false,
      langNoticeDue: false,
    });
    expect(plan.sends.filter((item) => item.kind === 'audio').map((item) => item.kind === 'audio' ? item.url : '')).toEqual([
      'https://clips.example/1.ogg',
      'https://clips.example/2.ogg',
    ]);
  });
});

function nowish(): Date {
  return new Date('2026-12-06T10:00:00.000Z');
}
