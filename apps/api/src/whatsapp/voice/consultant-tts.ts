import type { ApiConfig } from '../../config';
import { CONSULTANT_PCM_FORMAT } from './consultant-encode';

export type TtsRequest = {
  text: string;
  voiceId: string;
  model: string;
};

/**
 * ElevenLabs text-to-speech for one consultant reply.
 * `enable_logging=false` is sent. It is not a zero-retention guarantee.
 * The PCM is returned to the caller and is not stored here.
 */
export class ConsultantTtsClient {
  constructor(
    private readonly config: Pick<
      ApiConfig,
      | 'ELEVENLABS_TTS_API_KEY'
      | 'ELEVENLABS_API_BASE_URL'
      | 'ELEVENLABS_PRONUNCIATION_DICTIONARY_ID'
      | 'ELEVENLABS_PRONUNCIATION_DICTIONARY_VERSION_ID'
    >,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async synthesize(input: TtsRequest, signal?: AbortSignal): Promise<Buffer> {
    const key = this.config.ELEVENLABS_TTS_API_KEY.trim();
    if (!key) throw new Error('tts_not_configured');
    const base = this.config.ELEVENLABS_API_BASE_URL.replace(/\/$/, '');
    const url = `${base}/v1/text-to-speech/${encodeURIComponent(input.voiceId)}?output_format=${CONSULTANT_PCM_FORMAT}&enable_logging=false`;
    const dictionaryId = this.config.ELEVENLABS_PRONUNCIATION_DICTIONARY_ID.trim();
    const versionId = this.config.ELEVENLABS_PRONUNCIATION_DICTIONARY_VERSION_ID.trim();
    const body: Record<string, unknown> = {
      text: input.text,
      model_id: input.model,
    };
    if (dictionaryId && versionId) {
      body.pronunciation_dictionary_locators = [{
        pronunciation_dictionary_id: dictionaryId,
        version_id: versionId,
      }];
    }
    const res = await this.fetchFn(url, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'content-type': 'application/json',
        accept: 'application/octet-stream',
      },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) throw new Error(`tts_http_${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
}
