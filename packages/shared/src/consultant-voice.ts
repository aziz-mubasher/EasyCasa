/**
 * EC-WA-VOICE-2. Spoken form of a consultant reply.
 * The speech is the final text with URLs, emoji and WhatsApp formatting removed.
 * Customer names, numbers and dates stay. The English draft prompt is never an input.
 */

const URL_MARK = /https?:\/\/\S+/gi;
const FENCE = /```/g;
const FORMAT = /[*_~`]/g;
const EMOJI = /\p{Extended_Pictographic}|\uFE0F|\u200D/gu;

export function spokenLength(value: string): number {
  return [...value].length;
}

/** Operator voice notes stay under this. Same gate as a short inbound note. */
export const CONSULTANT_VOICE_NOTE_MAX_SECONDS = 30;

/** Rough speech length. 14 characters is about one second. */
export function estimateConsultantSeconds(spoken: string): number {
  const chars = spoken.replace(/\s+/g, ' ').trim().length;
  return chars / 14;
}

/** `linkSentence` is `voice.link_in_text` for the lead's locale. Empty leaves the URL out with no extra sentence. */
export function consultantSpoken(text: string, linkSentence: string): string {
  URL_MARK.lastIndex = 0;
  const hadUrl = URL_MARK.test(text);
  URL_MARK.lastIndex = 0;
  const stripped = text
    .replace(URL_MARK, ' ')
    .replace(FENCE, ' ')
    .replace(FORMAT, '')
    .replace(EMOJI, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  URL_MARK.lastIndex = 0;
  if (!hadUrl) return stripped;
  const link = linkSentence.trim();
  return link ? `${stripped} ${link}`.trim() : stripped;
}

/** Admin copy. English only. Keys match the brief. */
export const CONSULTANT_VOICE_ADMIN = {
  'toggle.on_hint': 'Listen before sending. Nothing is sent until you press send.',
  'reason.locale_off': "Voice replies aren't approved for this language yet — text only.",
  'reason.no_voice_lang': 'No voice for this language yet.',
  'reason.no_voice': 'No voice chosen for this language yet — text only.',
  'reason.window_closed': 'Outside the 24 h window — templates are text only.',
  'reason.too_long': 'Too long for a voice note — text only. Shorten it to use voice.',
  'reason.cap_reached': 'Monthly voice limit reached — text only.',
  'reason.last_was_text': 'Customer wrote by text — reply goes as text.',
  'chip.rendering': '🎤 Preparing voice note…',
  'chip.failed': 'Voice failed — sent as text.',
} as const;

export type ConsultantVoiceAdminKey = keyof typeof CONSULTANT_VOICE_ADMIN;
