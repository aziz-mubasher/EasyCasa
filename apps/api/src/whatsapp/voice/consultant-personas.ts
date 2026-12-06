import { voicePack } from './pack';

/**
 * The WhatsApp call agents Banks4All already uses for each community.
 * The voice id is the person. A model is set only where that agent's model
 * was read and this account can synthesize pcm_24000 with it.
 * Pre-rendered menu clips stay on VOICE_BY_LOCALE.
 */
export type ConsultantPersona = {
  locale: string;
  name: string;
  voiceId: string;
  ttsModel: string | null;
};

const PERSONA = (
  locale: string,
  name: string,
  voiceId: string,
  ttsModel: string | null = null,
): ConsultantPersona => ({ locale, name, voiceId, ttsModel });

export const CONSULTANT_PERSONAS: Record<string, ConsultantPersona> = {
  it: PERSONA('it', 'Giulia', 'yqYUuLveKQAg3xn3wYbI', 'eleven_v4_turbo'),
  en: PERSONA('en', 'Blessing', 'C0KiHtVXjYRdjHRQE461'),
  es: PERSONA('es', 'María', '8scxkBsQgIroh1vPI4mA'),
  fr: PERSONA('fr', 'Aminata', 'Vza9yt3uSx3rXnRx6YfI'),
  ro: PERSONA('ro', 'Elena', 'LaWod9iLpfv2vkBMEI4N'),
  ru: PERSONA('ru', 'Oksana', 'Vt0E1AMTZdoht6B8DhXP'),
  ur: PERSONA('ur', 'Aima', 'pzcyKOReoWeslII1eYsm', 'eleven_v3_conversational'),
  hi: PERSONA('hi', 'Priya', 'jUjRbhZWoMK4aDciW36V'),
  pa: PERSONA('pa', 'Noor', '2XSBLu7rnpd4JxpaawPV', 'eleven_v3_conversational'),
  pnb: PERSONA('pnb', 'Noor', '2XSBLu7rnpd4JxpaawPV', 'eleven_v3_conversational'),
  bn: PERSONA('bn', 'Nusrat', '8e81Dm4CldjBZSlArGoT'),
  ar: PERSONA('ar', 'Fatima', 'ugVysa6SU3kBjf7zmeSV'),
};

const DISCLOSURE_LOCALE: Record<string, string> = { pnb: 'pa', pk: 'pa' };

export function consultantPersona(locale: string | null | undefined): ConsultantPersona | null {
  const code = locale?.trim().toLowerCase() ?? '';
  if (!code) return null;
  if (CONSULTANT_PERSONAS[code]) return CONSULTANT_PERSONAS[code];
  const alias = DISCLOSURE_LOCALE[code];
  return alias ? CONSULTANT_PERSONAS[alias] ?? null : null;
}

export function consultantVoiceRoster(): { locale: string; name: string }[] {
  return Object.values(CONSULTANT_PERSONAS).map((row) => ({ locale: row.locale, name: row.name }));
}

/** Native disclosure only. Missing languages are not filled with the English line. */
export function consultantDisclosureSentence(locale: string): string {
  const code = DISCLOSURE_LOCALE[locale] ?? locale;
  const row = voicePack.strings['voice.consultant_disclosure'];
  const text = row[code as keyof typeof row];
  return typeof text === 'string' ? text : '';
}
