import manifestJson from './voice-manifest.json';
import { CLIP_MAX_BYTES, sha256 } from './spoken';

export type VoiceClip = {
  string_key: string;
  locale: string;
  key: string;
  url: string;
  duration_s: number;
  bytes?: number;
  part?: number;
  parts?: number;
  voice_id: string;
  model: string;
  text_sha: string;
  rendered_at: string;
};

export type VoiceManifest = {
  schema: string;
  clips: VoiceClip[];
};

export const voiceManifest = manifestJson as VoiceManifest;

export type ClipLookup =
  | { ok: true; urls: string[]; durationS: number }
  | { ok: false; reason: 'no_clip' | 'stale_clip' };

export function lookupClip(
  manifest: VoiceManifest,
  stringKey: string,
  locale: string,
  spoken: string,
): ClipLookup {
  const rows = manifest.clips.filter((clip) => clip.string_key === stringKey && clip.locale === locale);
  if (rows.length === 0) return { ok: false, reason: 'no_clip' };
  const digest = sha256(spoken);
  const hits = rows.filter((clip) => clip.text_sha === digest && clip.url);
  if (hits.length === 0) return { ok: false, reason: 'stale_clip' };
  if (hits.some((clip) => typeof clip.bytes === 'number' && clip.bytes > CLIP_MAX_BYTES)) {
    return { ok: false, reason: 'no_clip' };
  }
  const ordered = [...hits].sort((a, b) => (a.part ?? 1) - (b.part ?? 1));
  const expected = ordered[0]?.parts ?? 1;
  if (ordered.length !== expected) return { ok: false, reason: 'stale_clip' };
  return { ok: true, urls: ordered.map((clip) => clip.url), durationS: ordered[0]!.duration_s };
}
