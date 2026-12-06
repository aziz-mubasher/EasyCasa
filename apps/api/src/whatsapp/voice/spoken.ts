import { createHash } from 'node:crypto';

import { text } from '../intake/corpus';
import { numberWords, voiceString } from './pack';

export const VOICE_MODEL_DEFAULT = 'eleven_v3';

export const VOICE_BY_LOCALE: Record<string, string | null> = {
  it: 'W71zT1VwIFFx3mMGH2uZ',
  es: 'W71zT1VwIFFx3mMGH2uZ',
  en: 'EkK5I93UQWFDigLMpZcX',
  ur: 'kD4dEWy2fbcyXlge6iHh',
  ar: 'kD4dEWy2fbcyXlge6iHh',
  bn: 'kD4dEWy2fbcyXlge6iHh',
  pa: 'RxnH5jCRKb1ez2lcmQC1',
  hi: null,
};

/** Machine-readable marking for synthetic audio (Art. 50(2) AI Act). */
export const SYNTHETIC_AUDIO_COMMENT = 'AI-generated speech (ElevenLabs) · Ayni Group Italia';
export const SYNTHETIC_AUDIO_ENCODER = 'ec-wa-voice/1';

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function clipObjectKey(locale: string, voiceId: string, model: string, spoken: string): string {
  return sha256(`${locale}|${voiceId}|${model}|${spoken}`);
}

const URL_MARK = /https?:\/\/\S+|\{[a-z0-9_]*url\}/gi;

export function spokenWithoutUrls(source: string, locale: string): string {
  const hadUrl = URL_MARK.test(source);
  URL_MARK.lastIndex = 0;
  const stripped = source.replace(URL_MARK, ' ').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!hadUrl) return stripped;
  return `${stripped} ${voiceString(locale, 'voice.link_in_text')}`.trim();
}

/** The Art. 50 sentence already inside welcome.body. There is no separate corpus key. */
export function disclosureSpoken(locale: string): string {
  const body = text(locale, 'welcome.body');
  const paragraph = body
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => /automat|assistant|assistente|asistente|स्वचालित|خودکار|ਆਟੋ|স্বয়ংক্রিয়|آلي|مساعد/i.test(line));
  return spokenWithoutUrls(paragraph || body, locale);
}

export const DISCLOSURE_VOICE_KEY = 'welcome.disclosure';

export function composeMenuSpoken(locale: string, question: string, labels: string[]): string {
  const words = numberWords(locale);
  const options = labels.map((label, index) => {
    const word = words[index]?.[0] ?? String(index + 1);
    return `${word}, ${label}.`;
  }).join(' ');
  const questionSpoken = spokenWithoutUrls(question, locale);
  return `${questionSpoken} ${options} ${voiceString(locale, 'voice.say_number')}`.trim();
}

/** WhatsApp shows the inline player only at 512 KB or below. Clips stay under this. */
export const CLIP_MAX_BYTES = 500 * 1024;

/** Opus mono 48 kHz at 32 kb/s, the render bitrate (`-application voip`). */
export const CLIP_BITRATE_BPS = 32_000;

/** Rough speech length. The render tool warns above 60s. Size, not duration, is the hard gate. */
export function estimateSpokenSeconds(spoken: string): number {
  const chars = spoken.replace(/\s+/g, ' ').trim().length;
  return chars / 14;
}

export function estimateOpusBytes(spoken: string): number {
  return Math.ceil(estimateSpokenSeconds(spoken) * (CLIP_BITRATE_BPS / 8));
}

export function spokenLengthIssue(spoken: string): 'ok' | 'warn' {
  return estimateSpokenSeconds(spoken) > 60 ? 'warn' : 'ok';
}

/**
 * Split spoken text into consecutive parts that should each fit in 500 KB.
 * Breaks only on a sentence boundary. A single sentence that is still too
 * long is returned as its own part so the render tool can fail it.
 */
export function splitSpoken(spoken: string, maxBytes = CLIP_MAX_BYTES): string[] {
  const text = spoken.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  if (estimateOpusBytes(text) <= maxBytes) return [text];
  const sentences = text.split(/(?<=[.!?।۔])\s+/u).map((part) => part.trim()).filter(Boolean);
  if (sentences.length <= 1) return [text];
  const parts: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (current && estimateOpusBytes(next) > maxBytes) {
      parts.push(current);
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts;
}

const CUSTOMER_PARAM = /name|date|city|phone|email|text|answer|preference|free/i;

export function paramsAreVoiceable(params: Record<string, string | number> | undefined): boolean {
  if (!params) return true;
  return Object.keys(params).every((key) => key === 'n' || key === 'count' || !CUSTOMER_PARAM.test(key));
}
