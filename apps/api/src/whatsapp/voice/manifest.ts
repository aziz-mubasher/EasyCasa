import manifestJson from './voice-manifest.json';
import { sha256 } from './spoken';

export type VoiceClip = {
  string_key: string;
  locale: string;
  key: string;
  url: string;
  duration_s: number;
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
  | { ok: true; url: string; durationS: number }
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
  const hit = rows.find((clip) => clip.text_sha === digest);
  if (!hit || !hit.url) return { ok: false, reason: 'stale_clip' };
  return { ok: true, url: hit.url, durationS: hit.duration_s };
}
