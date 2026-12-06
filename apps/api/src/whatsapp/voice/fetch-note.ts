import type { ApiConfig } from '../../config';
import { readCapped } from './read-capped';

export type FetchNoteResult =
  | { ok: true; bytes: Buffer }
  | { ok: false; reason: 'not_configured' | 'too_large' | 'http' };

/**
 * Download a WhatsApp voice note into memory. This is the only place that
 * talks to Graph for inbound audio. The bytes are not written anywhere.
 */
export class VoiceNoteFetcher {
  constructor(
    private readonly config: Pick<ApiConfig, 'WHATSAPP_TOKEN' | 'WHATSAPP_GRAPH_VERSION' | 'WA_VOICE_MAX_BYTES'>,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async fetch(mediaId: string): Promise<FetchNoteResult> {
    const token = this.config.WHATSAPP_TOKEN.trim();
    if (!token || !mediaId.trim()) return { ok: false, reason: 'not_configured' };
    const metaUrl = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(mediaId)}`;
    const meta = await this.fetchFn(metaUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!meta.ok) return { ok: false, reason: 'http' };
    const described = (await meta.json().catch(() => null)) as { url?: string } | null;
    const fileUrl = described?.url;
    if (!fileUrl) return { ok: false, reason: 'http' };
    const file = await this.fetchFn(fileUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!file.ok) return { ok: false, reason: 'http' };
    const body = await readCapped(file, this.config.WA_VOICE_MAX_BYTES);
    if (body === 'too_large') return { ok: false, reason: 'too_large' };
    return { ok: true, bytes: body };
  }
}
