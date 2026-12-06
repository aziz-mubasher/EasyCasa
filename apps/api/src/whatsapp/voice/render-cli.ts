/**
 * Offline clip renderer. The API process never imports this.
 * Run: pnpm --filter @easycasa/api exec tsx src/whatsapp/voice/render-cli.ts
 * or:  pnpm exec tsx tools/wa-voice/render.ts
 *
 * Needs ELEVENLABS_TTS_API_KEY on the operator machine. The server has no TTS key.
 */
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { planClips, reviewHtml, type PlannedClip } from './render-plan';
import { CLIP_MAX_BYTES, SYNTHETIC_AUDIO_COMMENT, SYNTHETIC_AUDIO_ENCODER } from './spoken';

const PRONUNCIATION = [
  { type: 'alias', string_to_replace: 'Easy Casa Italia', alias: 'Easy Casa Italia' },
  { type: 'phoneme', string_to_replace: 'Legenda', phoneme: 'leˈdʒɛnda', alphabet: 'ipa' },
  { type: 'phoneme', string_to_replace: 'Ayni', phoneme: 'ˈai.ni', alphabet: 'ipa' },
  { type: 'alias', string_to_replace: 'perizia', alias: 'perizia' },
  { type: 'alias', string_to_replace: 'asta', alias: 'asta' },
  { type: 'alias', string_to_replace: 'Ayni Group Italia', alias: 'Ayni Group Italia' },
];

type DictionaryLocator = { pronunciation_dictionary_id: string; version_id: string };

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const planOnly = argv.includes('--plan-only');
  const model = process.env.ELEVENLABS_TTS_MODEL?.trim() || undefined;
  const hindi = process.env.EC_VOICE_ID_HI?.trim() || null;
  const { clips, skippedLocales } = planClips({ model, hindiVoiceId: hindi });
  const warned = new Set<string>();
  for (const clip of clips) {
    if (clip.length !== 'warn') continue;
    const mark = `${clip.locale}:${clip.string_key}`;
    if (warned.has(mark)) continue;
    warned.add(mark);
    console.warn(`warn ${clip.locale} ${clip.string_key} over ~60s — shorten the copy if you can`);
  }
  if (skippedLocales.length) console.log(`skipped locales (no voice id): ${skippedLocales.join(', ')}`);
  console.log(`planned ${clips.length} clips`);

  const repoDir = path.resolve(__dirname, '../../../..');
  const outDir = path.join(repoDir, 'tools/wa-voice/out');
  await mkdir(outDir, { recursive: true });
  const byLocale = new Map<string, PlannedClip[]>();
  for (const clip of clips) {
    const list = byLocale.get(clip.locale) ?? [];
    list.push(clip);
    byLocale.set(clip.locale, list);
  }
  for (const [locale, rows] of byLocale) {
    const html = reviewHtml(locale, rows.map((row) => ({
      key: row.string_key,
      spoken: row.spoken,
      src: null,
      seconds: row.seconds,
    })));
    await writeFile(path.join(outDir, `review_${locale}.html`), html, 'utf8');
  }

  const key = process.env.ELEVENLABS_TTS_API_KEY?.trim() ?? '';
  if (planOnly || !key) {
    if (!key) console.error('ELEVENLABS_TTS_API_KEY is unset. Review HTML lists the text only. No audio was rendered.');
    return 0;
  }

  const base = (process.env.ELEVENLABS_API_BASE_URL?.trim() || 'https://api.elevenlabs.io').replace(/\/$/, '');
  const dictionary = await ensureDictionary(base, key);
  console.log(`pronunciation dictionary ${dictionary.pronunciation_dictionary_id} version ${dictionary.version_id}`);
  const manifestPath = path.join(repoDir, 'apps/api/src/whatsapp/voice/voice-manifest.json');
  const clipBase = (process.env.WA_VOICE_CLIP_BASE_URL ?? '').replace(/\/$/, '');
  const rendered = [];
  for (const clip of clips) {
    const audio = await renderOne(base, key, clip, dictionary);
    if (audio.length > CLIP_MAX_BYTES) {
      console.error(`fail ${clip.locale} ${clip.string_key} part ${clip.part}/${clip.parts} is ${audio.length} bytes`);
      return 1;
    }
    const url = clipBase ? `${clipBase}/${clip.locale}/${clip.object_key}.ogg` : '';
    rendered.push({
      string_key: clip.string_key,
      locale: clip.locale,
      key: clip.object_key,
      url,
      duration_s: Math.round(clip.seconds),
      bytes: audio.length,
      part: clip.part,
      parts: clip.parts,
      voice_id: clip.voice_id,
      model: clip.model,
      text_sha: clip.text_sha,
      rendered_at: new Date().toISOString(),
    });
    if (process.env.WA_VOICE_S3_BUCKET && process.env.WA_VOICE_S3_ENDPOINT) {
      await uploadClip(clip, audio);
    }
  }
  for (const [locale, rows] of byLocale) {
    const html = reviewHtml(locale, rows.map((row) => ({
      key: row.string_key,
      spoken: row.spoken,
      src: clipBase ? `${clipBase}/${row.locale}/${row.object_key}.ogg` : null,
      seconds: row.seconds,
    })));
    await writeFile(path.join(outDir, `review_${locale}.html`), html, 'utf8');
  }
  await writeFile(manifestPath, `${JSON.stringify({ schema: 'ec-wa-voice-manifest/1', clips: rendered }, null, 2)}\n`, 'utf8');
  console.log(`wrote ${rendered.length} clips to ${manifestPath}`);
  return 0;
}

async function ensureDictionary(base: string, key: string): Promise<DictionaryLocator> {
  const res = await fetch(`${base}/v1/pronunciation-dictionaries/add-from-rules`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'ec-wa-voice', rules: PRONUNCIATION }),
  });
  if (!res.ok) throw new Error(`pronunciation dictionary ${res.status}`);
  const json = await res.json() as { id?: string; version_id?: string };
  if (!json.id || !json.version_id) throw new Error('pronunciation dictionary response missing id');
  return { pronunciation_dictionary_id: json.id, version_id: json.version_id };
}

async function renderOne(base: string, key: string, clip: PlannedClip, dictionary: DictionaryLocator): Promise<Buffer> {
  // pcm_44100 is 16-bit mono. ffmpeg always makes 32 kb/s Opus. Native opus_48000_64 is 64 kb/s.
  const url = `${base}/v1/text-to-speech/${clip.voice_id}?output_format=pcm_44100`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'application/octet-stream' },
    body: JSON.stringify({
      text: clip.spoken,
      model_id: clip.model,
      pronunciation_dictionary_locators: [dictionary],
    }),
  });
  if (!res.ok) throw new Error(`tts ${clip.locale} ${clip.string_key} ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return tagOgg(await transcode(bytes));
}

function transcode(bytes: Buffer): Promise<Buffer> {
  const wav = bytes.subarray(0, 4).toString('ascii') === 'RIFF';
  const input = wav ? ['-i', 'pipe:0'] : ['-f', 's16le', '-ar', '44100', '-ac', '1', '-i', 'pipe:0'];
  return runFfmpeg([
    ...input,
    '-c:a', 'libopus',
    '-b:a', '32k',
    '-ac', '1',
    '-ar', '48000',
    '-application', 'voip',
    '-f', 'ogg',
    'pipe:1',
  ], bytes);
}

function tagOgg(bytes: Buffer): Promise<Buffer> {
  return runFfmpeg([
    '-i', 'pipe:0',
    '-c', 'copy',
    '-metadata', `comment=${SYNTHETIC_AUDIO_COMMENT}`,
    '-metadata', `encoder=${SYNTHETIC_AUDIO_ENCODER}`,
    '-f', 'ogg',
    'pipe:1',
  ], bytes);
}

function runFfmpeg(args: string[], input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args]);
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', () => undefined);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`ffmpeg exit ${code}`));
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.end(input);
  });
}

async function uploadClip(clip: PlannedClip, bytes: Buffer): Promise<void> {
  const client = new S3Client({
    region: process.env.WA_VOICE_S3_REGION || 'us-east-1',
    endpoint: process.env.WA_VOICE_S3_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.WA_VOICE_S3_ACCESS_KEY || '',
      secretAccessKey: process.env.WA_VOICE_S3_SECRET_KEY || '',
    },
  });
  await client.send(new PutObjectCommand({
    Bucket: process.env.WA_VOICE_S3_BUCKET,
    Key: `${clip.locale}/${clip.object_key}.ogg`,
    Body: bytes,
    ContentType: 'audio/ogg',
  }));
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('render-cli.ts') || entry.endsWith('render-cli.js')) {
  main().then((code) => process.exit(code)).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
