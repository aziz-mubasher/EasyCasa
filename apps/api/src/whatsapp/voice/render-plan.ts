import { collectVoiceMessages } from '../intake/machine';
import { spokenFor } from './plan-reply';
import { VOICE_LOCALES, voiceString, voiceStringIsVoiceable, type VoiceLocale } from './pack';
import {
  clipObjectKey,
  disclosureSpoken,
  DISCLOSURE_VOICE_KEY,
  estimateSpokenSeconds,
  sha256,
  spokenLengthIssue,
  VOICE_BY_LOCALE,
  VOICE_MODEL_DEFAULT,
} from './spoken';

export type PlannedClip = {
  string_key: string;
  locale: string;
  voice_id: string;
  model: string;
  spoken: string;
  text_sha: string;
  object_key: string;
  seconds: number;
  length: 'ok' | 'warn' | 'fail';
};

const PACK_KEYS = ['voice.not_understood', 'voice.link_in_text', 'voice.say_number'] as const;

/**
 * Every clip the operator renders. Hindi is skipped until EC_VOICE_ID_HI is set.
 * A clip over ~120s is listed with length `fail` and must not be uploaded.
 */
export function planClips(options: { model?: string; hindiVoiceId?: string | null } = {}): {
  clips: PlannedClip[];
  skippedLocales: string[];
} {
  const model = options.model?.trim() || VOICE_MODEL_DEFAULT;
  const clips: PlannedClip[] = [];
  const skippedLocales: string[] = [];
  const seen = new Set<string>();

  for (const locale of VOICE_LOCALES) {
    const voiceId = voiceIdFor(locale, options.hindiVoiceId ?? null);
    if (!voiceId) {
      skippedLocales.push(locale);
      continue;
    }
    const rows: { key: string; spoken: string }[] = [];
    for (const message of collectVoiceMessages(locale)) {
      const spec = spokenFor(message, locale);
      if (spec?.voiceable && spec.spoken) rows.push({ key: spec.key, spoken: spec.spoken });
    }
    for (const key of PACK_KEYS) {
      if (!voiceStringIsVoiceable(key)) continue;
      rows.push({ key, spoken: voiceString(locale, key) });
    }
    rows.push({ key: DISCLOSURE_VOICE_KEY, spoken: disclosureSpoken(locale) });
    for (const row of rows) {
      const objectKey = clipObjectKey(locale, voiceId, model, row.spoken);
      if (seen.has(objectKey)) continue;
      seen.add(objectKey);
      clips.push({
        string_key: row.key,
        locale,
        voice_id: voiceId,
        model,
        spoken: row.spoken,
        text_sha: sha256(row.spoken),
        object_key: objectKey,
        seconds: estimateSpokenSeconds(row.spoken),
        length: spokenLengthIssue(row.spoken),
      });
    }
  }
  return { clips, skippedLocales };
}

function voiceIdFor(locale: VoiceLocale, hindiVoiceId: string | null): string | null {
  if (locale === 'hi') return hindiVoiceId?.trim() || null;
  return VOICE_BY_LOCALE[locale];
}

export function reviewHtml(locale: string, rows: { key: string; spoken: string; src: string | null; seconds: number }[]): string {
  const items = rows.map((row) => {
    const player = row.src
      ? `<audio controls src="${escapeHtml(row.src)}"></audio>`
      : '<audio controls></audio><p>No clip yet. Render with a TTS key, then listen.</p>';
    return `<article><h2>${escapeHtml(row.key)}</h2><p>${escapeHtml(row.spoken)}</p><p>${row.seconds.toFixed(1)}s</p>${player}</article>`;
  }).join('\n');
  return `<!DOCTYPE html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><title>Voice review ${escapeHtml(locale)}</title></head><body><h1>${escapeHtml(locale)}</h1>${items}</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
