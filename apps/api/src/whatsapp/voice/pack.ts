import packJson from './EC_WA_VOICE_strings_v1.json';

export const VOICE_LOCALES = ['it', 'en', 'es', 'hi', 'ur', 'pa', 'bn', 'ar'] as const;
export type VoiceLocale = (typeof VOICE_LOCALES)[number];

export const voicePack = packJson;

const STT_ALIASES: Record<string, VoiceLocale> = {
  it: 'it', ita: 'it', italian: 'it',
  en: 'en', eng: 'en', english: 'en',
  es: 'es', spa: 'es', spanish: 'es',
  hi: 'hi', hin: 'hi', hindi: 'hi',
  ur: 'ur', urd: 'ur', urdu: 'ur',
  pa: 'pa', pan: 'pa', punjabi: 'pa',
  bn: 'bn', ben: 'bn', bengali: 'bn',
  ar: 'ar', ara: 'ar', arabic: 'ar',
};

export function asVoiceLocale(code: string | null | undefined): VoiceLocale | null {
  if (!code) return null;
  return STT_ALIASES[code.trim().toLowerCase()] ?? null;
}

export function voiceString(locale: string, key: keyof typeof packJson.strings): string {
  const row = packJson.strings[key];
  const text = row[locale as VoiceLocale];
  if (typeof text !== 'string' || !text) {
    return row.en;
  }
  return text;
}

export function numberWords(locale: string): string[][] {
  const rows = packJson.number_words[locale as VoiceLocale];
  return rows ?? packJson.number_words.en;
}

export function voiceStringIsVoiceable(key: keyof typeof packJson.strings): boolean {
  return packJson.strings[key].voiceable === true;
}
