import type { Outbound } from '../intake/machine';
import { lookupClip, type VoiceManifest } from './manifest';
import { voiceString, voiceStringIsVoiceable } from './pack';
import {
  composeMenuSpoken,
  disclosureSpoken,
  DISCLOSURE_VOICE_KEY,
  paramsAreVoiceable,
  spokenWithoutUrls,
} from './spoken';

export type FallbackReason = 'locale_off' | 'no_clip' | 'stale_clip' | 'not_voiceable' | 'send_failed';

export type PlannedSend =
  | { kind: 'audio'; url: string; key: string }
  | { kind: 'text'; body: string }
  | { kind: 'buttons'; body: string; buttons: { id: string; title: string }[] }
  | { kind: 'list'; body: string; button: string; rows: { id: string; title: string; description?: string }[] };

export type ReplyPlan = {
  sends: PlannedSend[];
  fallbacks: FallbackReason[];
  disclosureSent: boolean;
  langNoticeSent: boolean;
};

export type PlanInput = {
  messages: Outbound[];
  locale: string | null;
  inboundModality: 'text' | 'voice' | 'other';
  replyEnabled: boolean;
  approvedLocales: readonly string[];
  manifest: VoiceManifest;
  disclosureDue: boolean;
  langNoticeDue: boolean;
};

export function spokenFor(message: Outbound, locale: string): { key: string; spoken: string; voiceable: boolean } | null {
  const hint = message.voice;
  if (!hint) return null;
  if (hint.customerData || !paramsAreVoiceable(hint.params)) {
    return { key: hint.key, spoken: '', voiceable: false };
  }
  if (hint.menuId) {
    const labels = message.type === 'list'
      ? message.rows.map((row) => row.title)
      : message.type === 'buttons'
        ? message.buttons.map((button) => button.title)
        : [];
    return {
      key: `menu:${hint.menuId}`,
      spoken: composeMenuSpoken(locale, message.body, labels),
      voiceable: true,
    };
  }
  if (hint.key.startsWith('voice.') && hint.key in { 'voice.not_understood': 1, 'voice.link_in_text': 1, 'voice.say_number': 1, 'voice.lang_text_only': 1 }) {
    const key = hint.key as 'voice.not_understood' | 'voice.link_in_text' | 'voice.say_number' | 'voice.lang_text_only';
    if (!voiceStringIsVoiceable(key)) return { key: hint.key, spoken: '', voiceable: false };
    return { key: hint.key, spoken: voiceString(locale, key), voiceable: true };
  }
  const withCount = hint.params?.n != null ? message.body : message.body;
  return { key: hint.key, spoken: spokenWithoutUrls(withCount, locale), voiceable: true };
}

export function planVoiceReply(input: PlanInput): ReplyPlan {
  const locale = input.locale;
  const voiceReply = Boolean(
    input.replyEnabled
    && locale
    && input.approvedLocales.includes(locale)
    && input.inboundModality === 'voice',
  );
  const sends: PlannedSend[] = [];
  const fallbacks: FallbackReason[] = [];
  let disclosureSent = false;
  let langNoticeSent = false;

  if (!voiceReply && input.replyEnabled && input.inboundModality === 'voice' && locale && input.langNoticeDue) {
    sends.push({ kind: 'text', body: voiceString(locale, 'voice.lang_text_only') });
    fallbacks.push('locale_off');
    langNoticeSent = true;
  }

  const audios: PlannedSend[] = [];
  if (voiceReply && locale) {
    if (input.disclosureDue) {
      const spoken = disclosureSpoken(locale);
      const clip = lookupClip(input.manifest, DISCLOSURE_VOICE_KEY, locale, spoken);
      if (clip.ok) {
        for (const url of clip.urls) audios.push({ kind: 'audio', url, key: DISCLOSURE_VOICE_KEY });
        disclosureSent = true;
      } else {
        fallbacks.push(clip.reason);
        sends.push({ kind: 'text', body: spoken });
        disclosureSent = true;
      }
    }
    for (const message of input.messages) {
      const spec = spokenFor(message, locale);
      if (!spec || !spec.voiceable) {
        if (message.voice) fallbacks.push('not_voiceable');
        continue;
      }
      const clip = lookupClip(input.manifest, spec.key, locale, spec.spoken);
      if (!clip.ok) {
        fallbacks.push(clip.reason);
        continue;
      }
      for (const url of clip.urls) audios.push({ kind: 'audio', url, key: spec.key });
    }
  }

  const texts: PlannedSend[] = [];
  const interactives: PlannedSend[] = [];
  for (const message of input.messages) {
    if (message.type === 'text') texts.push({ kind: 'text', body: message.body });
    else if (message.type === 'buttons') interactives.push({ kind: 'buttons', body: message.body, buttons: message.buttons });
    else interactives.push({ kind: 'list', body: message.body, button: message.button, rows: message.rows });
  }

  return {
    sends: [...audios, ...sends, ...texts, ...interactives],
    fallbacks,
    disclosureSent,
    langNoticeSent,
  };
}

export function countAudio(plan: ReplyPlan): number {
  return plan.sends.filter((item) => item.kind === 'audio').length;
}

type SendResult = { ok: boolean; reason?: string; messageId?: string | null };

/**
 * Send the plan in order. A failed voice note does not stop the text.
 */
export async function deliverVoicePlan(
  plan: ReplyPlan,
  send: {
    audio: (url: string) => Promise<SendResult>;
    text: (body: string) => Promise<SendResult>;
    buttons: (body: string, buttons: { id: string; title: string }[]) => Promise<SendResult>;
    list: (body: string, button: string, rows: { id: string; title: string; description?: string }[]) => Promise<SendResult>;
  },
  hooks: { audioFailed: () => void; audioSent: () => void },
): Promise<{ ok: boolean; reason?: string; messageId: string | null }> {
  let messageId: string | null = null;
  for (const item of plan.sends) {
    if (item.kind === 'audio') {
      const sent = await send.audio(item.url);
      if (!sent.ok) {
        hooks.audioFailed();
        continue;
      }
      hooks.audioSent();
      messageId = sent.messageId ?? messageId;
      continue;
    }
    const sent = item.kind === 'text'
      ? await send.text(item.body)
      : item.kind === 'buttons'
        ? await send.buttons(item.body, item.buttons)
        : await send.list(item.body, item.button, item.rows);
    if (!sent.ok) return { ok: false, reason: sent.reason, messageId };
    messageId = sent.messageId ?? messageId;
  }
  return { ok: true, messageId };
}
