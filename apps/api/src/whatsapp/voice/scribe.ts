import type { ApiConfig } from '../../config';

export type ScribeResult =
  | { ok: true; text: string; language: string | null; durationS: number | null }
  | { ok: false; reason: 'not_configured' | 'http' | 'empty' };

/**
 * ElevenLabs Scribe. Voice notes are transcribed by ElevenLabs as our processor.
 * We delete the audio immediately after transcription.
 * `enable_logging=false` is sent. It is not a zero-retention guarantee, and
 * nothing customer-facing may say the provider never stores the audio.
 * The raw JSON is not stored.
 */
export class ScribeClient {
  constructor(
    private readonly config: Pick<ApiConfig, 'ELEVENLABS_STT_API_KEY' | 'ELEVENLABS_STT_MODEL' | 'ELEVENLABS_API_BASE_URL'>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async transcribe(bytes: Buffer, languageCode: string | null): Promise<ScribeResult> {
    const key = this.config.ELEVENLABS_STT_API_KEY.trim();
    if (!key) return { ok: false, reason: 'not_configured' };
    const form = new FormData();
    form.set('model_id', this.config.ELEVENLABS_STT_MODEL || 'scribe_v2');
    form.set('tag_audio_events', 'false');
    form.set('diarize', 'false');
    form.set('enable_logging', 'false');
    if (languageCode) form.set('language_code', languageCode);
    form.set('file', new Blob([new Uint8Array(bytes)]), 'note.ogg');
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    const res = await this.fetchFn(`${base}/v1/speech-to-text?enable_logging=false`, {
      method: 'POST',
      headers: { 'xi-api-key': key },
      body: form,
    });
    if (!res.ok) return { ok: false, reason: 'http' };
    const json = (await res.json().catch(() => null)) as {
      text?: string;
      language_code?: string;
      audio_duration_secs?: number;
      words?: Array<{ end?: number }>;
    } | null;
    const text = json?.text?.trim() ?? '';
    if (!text) return { ok: false, reason: 'empty' };
    let durationS: number | null = null;
    if (typeof json?.audio_duration_secs === 'number') durationS = json.audio_duration_secs;
    else if (json?.words?.length) {
      const end = json.words[json.words.length - 1]?.end;
      if (typeof end === 'number') durationS = end;
    }
    return {
      ok: true,
      text,
      language: json?.language_code?.trim() || null,
      durationS,
    };
  }
}
