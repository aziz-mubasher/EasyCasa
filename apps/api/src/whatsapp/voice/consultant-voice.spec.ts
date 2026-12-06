import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { consultantSpoken, spokenLength } from '@easycasa/shared';
import { describe, expect, it, vi } from 'vitest';

import { WhatsAppInboundAdminService } from '../whatsapp-inbound-admin.service';
import { waHandleFor } from '../wa-handle';
import {
  CONSULTANT_RENDER_LOST_AFTER_MS,
  CONSULTANT_TEMPLATE_VOICE,
  CONSULTANT_VOICE_MAX_PARTS,
  ConsultantPreviewCache,
  consultantDisclosureMode,
  consultantFallbackFromError,
  consultantRenderIsLost,
  decideConsultantVoice,
  renderConsultantVoice,
  sweepLostConsultantRenders,
  type VoiceRenderDeps,
} from './consultant-voice';
import { CONSULTANT_PCM_HZ, encodeConsultantOpus } from './consultant-encode';
import type { VoiceManifest } from './manifest';
import { voiceString } from './pack';
import { consultantPersona } from './consultant-personas';
import { CLIP_MAX_BYTES, estimateOpusBytes, sha256 } from './spoken';

const disclosure = voiceString('it', 'voice.consultant_disclosure');
const manifest: VoiceManifest = {
  schema: 'ec-wa-voice-manifest/1',
  clips: [{
    string_key: 'voice.consultant_disclosure',
    locale: 'it',
    key: 'disclosure',
    url: 'https://clips.example/it/disclosure.ogg',
    duration_s: 4,
    bytes: 1200,
    part: 1,
    parts: 1,
    voice_id: 'W71zT1VwIFFx3mMGH2uZ',
    model: 'eleven_v3',
    text_sha: sha256(disclosure),
    rendered_at: '2026-12-06T00:00:00.000Z',
  }],
};

function decision(over: Partial<Parameters<typeof decideConsultantVoice>[0]> = {}) {
  return decideConsultantVoice({
    enabled: true,
    approvedLocales: ['it'],
    locale: 'it',
    windowOpen: true,
    latestModality: 'voice',
    text: 'Buongiorno, la richiamiamo domani.',
    maxChars: 1500,
    charsThisMonth: 0,
    charCap: 300_000,
    disclosureDue: true,
    manifest,
    ...over,
  });
}

function deps(over: Partial<VoiceRenderDeps> = {}): VoiceRenderDeps & { order: string[]; texts: string[] } {
  const order: string[] = [];
  const texts: string[] = [];
  const cache = new ConsultantPreviewCache();
  return {
    order,
    texts,
    tts: vi.fn(async (piece: string) => {
      texts.push(piece);
      return Buffer.from(`pcm:${piece}`);
    }),
    encode: vi.fn(async () => Buffer.from('ogg-small')),
    upload: vi.fn(async () => ({ ok: true as const, mediaId: `mid-${order.length + 1}` })),
    sendLink: vi.fn(async (url: string) => {
      order.push(`link:${url}`);
      return { ok: true };
    }),
    sendId: vi.fn(async (mediaId: string) => {
      order.push(`id:${mediaId}`);
      return { ok: true };
    }),
    sendText: vi.fn(async (body: string) => {
      order.push(`text:${body}`);
      return { ok: true, messageId: 'wamid.text' };
    }),
    cacheGet: (sha) => cache.get(sha),
    cacheSet: (sha, parts) => cache.set(sha, parts),
    ...over,
  };
}

describe('consultant voice decision', () => {
  it('voices an Italian voice-note lead inside the window, disclosure first, in Giulia’s voice', () => {
    const row = decision();
    expect(row.eligible).toBe(true);
    expect(row.persona).toBe('Giulia');
    expect(row.voiceId).toBe('yqYUuLveKQAg3xn3wYbI');
    expect(row.ttsModel).toBe('eleven_v4_turbo');
    expect(row.disclosureUrls).toEqual([]);
    expect(row.disclosureSpoken).toBe(true);
    expect(row.pieces.join(' ').startsWith(disclosure)).toBe(true);
    expect(row.pieces.join(' ')).toContain('Buongiorno, la richiamiamo domani.');
  });

  it('keeps text when the latest inbound is text', () => {
    const row = decision({ latestModality: 'text' });
    expect(row.eligible).toBe(false);
    expect(row.reason).toBe('last_was_text');
  });

  it('voices an operator request in the chosen language even when the customer wrote by text', () => {
    const row = decision({ latestModality: 'text', operatorRequested: true, maxSeconds: 30 });
    expect(row.eligible).toBe(true);
    expect(row.locale).toBe('it');
    expect(row.persona).toBe('Giulia');
  });

  it('uses the Banks4All community voice even when that language is not on the old allowlist', () => {
    const row = decision({
      locale: 'ur',
      approvedLocales: ['it'],
      latestModality: 'text',
      operatorRequested: true,
      maxSeconds: 30,
      disclosureDue: false,
    });
    expect(row.eligible).toBe(true);
    expect(row.persona).toBe('Aima');
    expect(row.voiceId).toBe('pzcyKOReoWeslII1eYsm');
    expect(row.ttsModel).toBe('eleven_v3_conversational');
    expect(consultantPersona('pa')?.name).toBe('Noor');
    expect(consultantPersona('pnb')?.voiceId).toBe(consultantPersona('pa')?.voiceId);
    expect(consultantPersona('es')?.name).toBe('María');
    expect(consultantPersona('en')?.name).toBe('Blessing');
    expect(consultantPersona('hi')?.name).toBe('Priya');
    expect(consultantPersona('bn')?.name).toBe('Nusrat');
    expect(consultantPersona('ar')?.name).toBe('Fatima');
    expect(consultantPersona('fr')?.name).toBe('Aminata');
    expect(consultantPersona('de')).toBeNull();
  });

  it('refuses an operator voice note at 30 seconds or more', () => {
    const row = decision({
      operatorRequested: true,
      maxSeconds: 30,
      text: 'a'.repeat(14 * 30),
      disclosureDue: false,
    });
    expect(row.eligible).toBe(false);
    expect(row.reason).toBe('too_long');
  });

  it('keeps text when the language has no community voice', () => {
    const row = decision({ locale: 'de', approvedLocales: ['de'], operatorRequested: true });
    expect(row.eligible).toBe(false);
    expect(row.reason).toBe('no_voice');
    expect(row.voiceId).toBeNull();
  });

  it('never voices a closed window', () => {
    expect(decision({ windowOpen: false }).reason).toBe('window_closed');
    expect(CONSULTANT_TEMPLATE_VOICE).toBe(false);
  });

  it('strips urls, emoji and WhatsApp formatting, and keeps the sha of the final text', () => {
    const text = 'Ciao *Ada* 😀 https://easycasaita.com/it vedi sotto';
    const row = decision({ text, disclosureDue: false });
    expect(row.spoken).not.toContain('http');
    expect(row.spoken).not.toContain('*');
    expect(row.spoken).not.toContain('😀');
    expect(row.spoken).toContain(voiceString('it', 'voice.link_in_text'));
    expect(row.spoken).toContain('Ada');
    expect(row.sentSha).toBe(sha256(text));
    expect(row.spokenSha).toBe(sha256(row.spoken));
    expect(row.spoken).toBe(consultantSpoken(text, voiceString('it', 'voice.link_in_text')));
  });

  it('stops at the monthly cap', () => {
    const row = decision({ charsThisMonth: 300_000, charCap: 300_000 });
    expect(row.reason).toBe('cap_reached');
  });

  it('splits long speech and refuses more than three parts or the character cap', () => {
    const sentence = 'Questa è una frase abbastanza lunga per il messaggio vocale. ';
    let two = '';
    while (estimateOpusBytes(two) <= CLIP_MAX_BYTES) two += sentence;
    const split = decision({ text: two, maxChars: 20_000, disclosureDue: false });
    expect(split.eligible).toBe(true);
    expect(split.pieces.length).toBeGreaterThan(1);
    expect(split.pieces.length).toBeLessThanOrEqual(CONSULTANT_VOICE_MAX_PARTS);
    for (const piece of split.pieces) expect(estimateOpusBytes(piece)).toBeLessThanOrEqual(CLIP_MAX_BYTES);

    let four = two;
    while (estimateOpusBytes(four) <= CLIP_MAX_BYTES * 3) four += sentence;
    expect(decision({ text: four, maxChars: 20_000 }).reason).toBe('too_long');
    expect(decision({ text: 'x'.repeat(20), maxChars: 10 }).reason).toBe('too_long');
  });
});

describe('consultant voice render', () => {
  it('sends disclosure, then each part, then the same text', async () => {
    const row = decision();
    const ports = deps();
    const result = await renderConsultantVoice({
      finalText: 'Buongiorno, la richiamiamo domani.',
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: row.disclosureUrls,
      disclosureText: null,
      timeoutMs: 20_000,
    }, ports);
    expect(result.voiced).toBe(true);
    expect(result.order[0]).toContain('audio:');
    expect(ports.texts[0]).toContain(disclosure);
    expect(result.order.at(-1)).toBe('text');

    const voiceOnly = await renderConsultantVoice({
      finalText: 'Buongiorno, la richiamiamo domani.',
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: row.disclosureUrls,
      disclosureText: null,
      timeoutMs: 20_000,
      includeText: false,
    }, deps());
    expect(voiceOnly.voiced).toBe(true);
    expect(voiceOnly.textSent).toBe(false);
    expect(voiceOnly.order).not.toContain('text');
    expect(ports.order.at(-1)).toBe('text:Buongiorno, la richiamiamo domani.');
    expect(ports.texts).toEqual(row.pieces);
    expect(ports.texts.join('')).not.toMatch(/English|Describe the reply/);
  });

  it('sends the text when TTS times out or the upload fails', async () => {
    const row = decision({ disclosureDue: false });
    const hanging = deps({
      tts: vi.fn(() => new Promise<Buffer>(() => undefined)),
    });
    const timed = await renderConsultantVoice({
      finalText: row.spoken,
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: [],
      disclosureText: null,
      timeoutMs: 30,
    }, hanging);
    expect(timed.reason).toBe('tts_failed');
    expect(timed.textSent).toBe(true);
    expect(hanging.order).toEqual([`text:${row.spoken}`]);

    const upload = deps({
      upload: vi.fn(async () => ({ ok: false as const })),
    });
    const failed = await renderConsultantVoice({
      finalText: row.spoken,
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: [],
      disclosureText: null,
      timeoutMs: 20_000,
    }, upload);
    expect(failed.reason).toBe('upload_failed');
    expect(failed.textSent).toBe(true);
    expect(upload.sendId).not.toHaveBeenCalled();
  });

  it('reuses a preview and renders again after the text changes', async () => {
    const row = decision({ disclosureDue: false });
    const ports = deps();
    const input = {
      finalText: 'Buongiorno, la richiamiamo domani.',
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: [] as string[],
      disclosureText: null,
      timeoutMs: 20_000,
    };
    await renderConsultantVoice(input, ports);
    await renderConsultantVoice(input, ports);
    expect(ports.tts).toHaveBeenCalledTimes(row.pieces.length);
    const edited = decision({ text: 'Buongiorno, la richiamiamo lunedì.', disclosureDue: false });
    await renderConsultantVoice({ ...input, finalText: edited.spoken, spokenSha: edited.spokenSha, pieces: edited.pieces }, ports);
    expect(ports.tts).toHaveBeenCalledTimes(row.pieces.length + edited.pieces.length);
  });

  it('does not keep an encoded part that is over 500 KB', async () => {
    const row = decision({ disclosureDue: false });
    const ports = deps({
      encode: vi.fn(async () => Buffer.alloc(CLIP_MAX_BYTES + 1)),
    });
    const result = await renderConsultantVoice({
      finalText: row.spoken,
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: [],
      disclosureText: null,
      timeoutMs: 20_000,
    }, ports);
    expect(result.reason).toBe('too_long');
    expect(ports.upload).not.toHaveBeenCalled();
    expect(result.textSent).toBe(true);
  });
});

describe('consultant voice persistence', () => {
  it('has no path that writes TTS audio to disk, the database, MinIO or a log', () => {
    const files = [
      'consultant-voice.ts',
      'consultant-tts.ts',
      'consultant-encode.ts',
      'consultant-voice.service.ts',
    ];
    const banned = /writeFile|createWriteStream|PutObject|minio|getSignedUrl|console\.log/i;
    for (const file of files) {
      const source = readFileSync(join(process.cwd(), 'src/whatsapp/voice', file), 'utf8');
      expect(source).not.toMatch(banned);
    }
  });
});

describe('consultant voice recovery', () => {
  it('sends a lost render as text once, and a second sweep sends nothing', async () => {
    const row = { id: 'row-1', body: 'Buongiorno.', waId: '393331112233' };
    const claimed = new Set<string>();
    const sends: string[] = [];
    const marked: string[] = [];
    const deps = {
      loadDue: async () => [row],
      claimText: async (id: string) => {
        if (claimed.has(id)) return false;
        claimed.add(id);
        return true;
      },
      sendText: async (item: { body: string }) => {
        sends.push(item.body);
        return { ok: true, messageId: 'wamid.lost' };
      },
      markLost: async (id: string) => {
        marked.push(id);
      },
    };
    await expect(sweepLostConsultantRenders(deps)).resolves.toBe(1);
    await expect(sweepLostConsultantRenders(deps)).resolves.toBe(0);
    expect(sends).toEqual(['Buongiorno.']);
    expect(marked).toEqual(['row-1']);
    const now = new Date('2026-12-06T12:00:00.000Z');
    const started = new Date(now.getTime() - CONSULTANT_RENDER_LOST_AFTER_MS - 1);
    expect(consultantRenderIsLost(started, now)).toBe(true);
    expect(consultantRenderIsLost(new Date(now.getTime() - 1_000), now)).toBe(false);
  });

  it('sends the disclosure as text until the clip exists, and never both', async () => {
    const sentence = voiceString('it', 'voice.consultant_disclosure');
    const missing = decision({ disclosureDue: true, manifest: { schema: 'ec-wa-voice-manifest/1', clips: [] } });
    expect(consultantDisclosureMode(missing)).toBe('clip');
    expect(missing.disclosureSpoken).toBe(true);
    const ports = deps();
    const spoken = await renderConsultantVoice({
      finalText: 'Buongiorno, la richiamiamo domani.',
      spokenSha: missing.spokenSha,
      pieces: missing.pieces,
      disclosureUrls: [],
      disclosureText: sentence,
      timeoutMs: 20_000,
    }, ports);
    expect(spoken.order[0]).toBe('disclosure-text');
    expect(ports.order[0]).toBe(`text:${sentence}`);
    expect(ports.order.filter((item) => item.startsWith('link:'))).toEqual([]);
    expect(ports.order.at(-1)).toBe('text:Buongiorno, la richiamiamo domani.');

    const present = decision({ disclosureDue: true });
    expect(consultantDisclosureMode(present)).toBe('clip');
    expect(present.disclosureSpoken).toBe(true);
    const clip = deps();
    const voiced = await renderConsultantVoice({
      finalText: 'Buongiorno, la richiamiamo domani.',
      spokenSha: present.spokenSha,
      pieces: present.pieces,
      disclosureUrls: ['https://clips.example/it/disclosure.ogg'],
      disclosureText: sentence,
      timeoutMs: 20_000,
    }, clip);
    expect(voiced.order[0]).toContain('disclosure.ogg');
    expect(clip.order.some((item) => item.includes(sentence))).toBe(false);

    const again = decision({ disclosureDue: false });
    expect(consultantDisclosureMode(again)).toBe('none');
    expect(again.disclosureUrls).toEqual([]);
  });

  it('does not send the text when the sweep already claimed the row', async () => {
    const row = decision({ disclosureDue: false });
    const ports = deps({
      claim: async (part: string) => part !== 'text',
    });
    const result = await renderConsultantVoice({
      finalText: row.spoken,
      spokenSha: row.spokenSha,
      pieces: row.pieces,
      disclosureUrls: [],
      disclosureText: null,
      timeoutMs: 20_000,
    }, ports);
    expect(result.reason).toBe('render_lost');
    expect(result.textSent).toBe(false);
    expect(ports.sendText).not.toHaveBeenCalled();
  });

  it('names a failed transcode separately from a speech failure', () => {
    expect(consultantFallbackFromError(new Error('ffmpeg exit 1'))).toBe('transcode_failed');
  });

  it('transcodes through pipes to 32 kb/s mono 48 kHz and writes no temp file', async () => {
    const source = readFileSync(join(process.cwd(), 'src/whatsapp/voice/consultant-encode.ts'), 'utf8');
    const tts = readFileSync(join(process.cwd(), 'src/whatsapp/voice/consultant-tts.ts'), 'utf8');
    expect(source).not.toMatch(/writeFile|createWriteStream|mkdtemp|tmpdir|\/tmp/);
    expect(tts).toContain('CONSULTANT_PCM_FORMAT');
    expect(tts).not.toContain('pcm_44100');
    expect(source).toContain("'-b:a', '32k'");
    expect(source).toContain("'-ar', '48000'");
    const probe = spawnSync('ffprobe', ['-version']);
    expect(probe.status).toBe(0);
    const samples = CONSULTANT_PCM_HZ;
    const pcm = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i += 1) {
      pcm.writeInt16LE(((i * 17) % 40_001) - 20_000, i * 2);
    }
    const ogg = await encodeConsultantOpus(pcm);
    const spec = spawnSync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_name,sample_rate,channels',
      '-of', 'json',
      '-i', 'pipe:0',
    ], { input: ogg });
    expect(spec.status).toBe(0);
    const parsed = JSON.parse(spec.stdout.toString()) as {
      streams?: Array<{ codec_name?: string; sample_rate?: string; channels?: number }>;
    };
    const stream = parsed.streams?.[0];
    expect(stream?.codec_name).toBe('opus');
    expect(stream?.sample_rate).toBe('48000');
    expect(stream?.channels).toBe(1);
    const bitsPerSecond = (ogg.length * 8) / (samples / CONSULTANT_PCM_HZ);
    expect(bitsPerSecond).toBeGreaterThan(24_000);
    expect(bitsPerSecond).toBeLessThan(48_000);
  });
});

describe('consultant reply send', () => {
  const now = new Date('2026-12-06T10:00:00.000Z');
  const waId = '393331112233';
  const handle = waHandleFor(waId, 'test-wa-handle-secret-xx');

  function chain(result: unknown) {
    const self: Record<string, unknown> = {};
    self.from = vi.fn(() => self);
    self.where = vi.fn(() => self);
    self.orderBy = vi.fn(() => self);
    self.limit = vi.fn(async () => result);
    self.then = (resolve: (value: unknown) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject);
    return self;
  }

  function service(voice: { deliver: ReturnType<typeof vi.fn>; decide: ReturnType<typeof vi.fn> }) {
    const select = vi.fn()
      .mockReturnValueOnce(chain([{ waId }]))
      .mockReturnValueOnce(chain([{
        windowExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        phoneNumberId: '2045',
      }]))
      .mockReturnValueOnce(chain([]));
    const inserted = { id: 'row-1' };
    const insertChain = {
      values: vi.fn(() => insertChain),
      returning: vi.fn(async () => [inserted]),
    };
    const db = {
      select,
      insert: vi.fn(() => insertChain),
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn(async () => undefined) })) })),
    };
    const cloud = { sendTextFrom: vi.fn(async () => ({ ok: true, messageId: 'wamid.1' })) };
    const svc = new WhatsAppInboundAdminService(
      db as never,
      { record: vi.fn(async () => ({ id: 'audit' })) } as never,
      cloud as never,
      { getByWaId: vi.fn(async () => ({ language: 'it', blockedAt: null })) } as never,
      { clearLead: vi.fn() } as never,
      {
        WA_HANDLE_SECRET: 'test-wa-handle-secret-xx',
        WHATSAPP_PHONE_NUMBER_ID: '2045',
        WHATSAPP_LIVE_PHONE_NUMBER_ID: '999',
        WA_CONSULTANT_REPLY_ENABLED: false,
      } as never,
      { sendToWaId: vi.fn() } as never,
      undefined,
      {
        context: vi.fn(async () => ({
          locale: null,
          latestModality: 'voice',
          charsThisMonth: 0,
          disclosureDue: false,
        })),
        decide: voice.decide,
        deliver: voice.deliver,
        preview: vi.fn(),
      } as never,
    );
    return { svc, cloud, db, insertChain };
  }

  it('refuses caparra before any send or speech', async () => {
    const voice = { deliver: vi.fn(), decide: vi.fn() };
    const { svc, cloud } = service(voice);
    await expect(svc.replyToHandle(handle, 'actor', 'Invia la caparra sul conto.', now, { voice: true }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(voice.deliver).not.toHaveBeenCalled();
    expect(cloud.sendTextFrom).not.toHaveBeenCalled();
  });

  it('returns while the voice note is still rendering, and a toggle-off send is text only', async () => {
    const row = decision({ disclosureDue: false });
    const voice = {
      deliver: vi.fn(async () => ({ voiced: true })),
      decide: vi.fn(() => row),
    };
    const first = service(voice);
    const pending = await first.svc.replyToHandle(handle, 'actor', row.spoken, now, { voice: true });
    expect(pending).toMatchObject({ voiceStatus: 'rendering' });
    expect(voice.deliver).toHaveBeenCalledTimes(1);
    expect(first.cloud.sendTextFrom).not.toHaveBeenCalled();
    const args = first.insertChain.values.mock.calls as unknown as Array<[Record<string, unknown>]>;
    const stored = args[0]?.[0];
    expect(stored?.voiceStatus).toBe('rendering');
    expect(stored?.sentTextSha).toBe(sha256(row.spoken));
    expect(stored?.renderStartedAt).toBeInstanceOf(Date);
    expect(stored?.disclosureMode).toBe('none');
    expect(spokenLength(row.spoken)).toBeLessThanOrEqual(1500);

    const second = service(voice);
    await second.svc.replyToHandle(handle, 'actor', 'Seconda risposta.', now, { voice: false });
    expect(second.cloud.sendTextFrom).toHaveBeenCalledWith('2045', '+393331112233', 'Seconda risposta.');
    expect(voice.deliver).toHaveBeenCalledTimes(1);
  });
});
