import { spawn } from 'node:child_process';

import { SYNTHETIC_AUDIO_COMMENT, SYNTHETIC_AUDIO_ENCODER } from './spoken';

/**
 * Raw PCM from the runtime speech request. 44.1 kHz PCM is a higher ElevenLabs
 * tier than this account, so the request is 24 kHz 16-bit mono.
 */
export const CONSULTANT_PCM_HZ = 24_000;
export const CONSULTANT_PCM_FORMAT = 'pcm_24000';

/**
 * PCM mono to OGG/Opus 48 kHz mono 32 kb/s, then the AI-generated tag.
 * Pipes only. Nothing is written to disk.
 * ElevenLabs `opus_48000_64` is 64 kb/s, so the bitrate is applied here.
 */
export function encodeConsultantOpus(pcm: Buffer): Promise<Buffer> {
  return transcode(pcm).then(tagOgg);
}

function transcode(bytes: Buffer): Promise<Buffer> {
  const wav = bytes.subarray(0, 4).toString('ascii') === 'RIFF';
  const input = wav ? ['-i', 'pipe:0'] : ['-f', 's16le', '-ar', String(CONSULTANT_PCM_HZ), '-ac', '1', '-i', 'pipe:0'];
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
