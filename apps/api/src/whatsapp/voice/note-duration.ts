import { spawn } from 'node:child_process';

/** A voice note shorter than this can be sent to ElevenLabs. */
export const VOICE_NOTE_MAX_SECONDS = 30;

export function voiceNoteWithinBuildLimit(seconds: number | null): boolean {
  return seconds != null && seconds > 0 && seconds < VOICE_NOTE_MAX_SECONDS;
}

/** Duration in seconds from an in-memory audio buffer. Nothing is written out. */
export function probeAudioDurationSeconds(bytes: Buffer): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      '-i', 'pipe:0',
    ]);
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString('utf8');
    });
    child.on('error', () => resolve(null));
    child.on('close', (code) => {
      if (code !== 0) {
        resolve(null);
        return;
      }
      const seconds = Number(out.trim());
      resolve(Number.isFinite(seconds) && seconds >= 0 ? seconds : null);
    });
    child.stdin.end(bytes);
  });
}
