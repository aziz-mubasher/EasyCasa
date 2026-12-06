import { consultantSpoken, spokenLength } from '@easycasa/shared';

import { consultantDisclosureSentence, consultantPersona } from './consultant-personas';
import { CLIP_MAX_BYTES, estimateOpusBytes, estimateSpokenSeconds, sha256, splitSpoken } from './spoken';
import type { VoiceManifest } from './manifest';
import { voiceString } from './pack';

export const CONSULTANT_VOICE_TIMEOUT_MS = 20_000;
export const CONSULTANT_VOICE_MAX_PARTS = 3;
export const PREVIEW_TTL_MS = 10 * 60 * 1000;
/** Same shape as the call-recording sweep: boot, then a timer. This one is 30s. */
export const CONSULTANT_RENDER_SWEEP_MS = 30_000;
/** A rendering row older than this is sent as text by the sweep. */
export const CONSULTANT_RENDER_LOST_AFTER_MS = 60_000;

/** Templates are never voiced. Follow-up and call-permission stay on their own endpoints. */
export const CONSULTANT_TEMPLATE_VOICE = false;

export type ConsultantFallbackReason =
  | 'locale_off'
  | 'no_voice'
  | 'window_closed'
  | 'too_long'
  | 'cap_reached'
  | 'tts_failed'
  | 'transcode_failed'
  | 'upload_failed'
  | 'render_lost'
  | 'consultant_off'
  | 'last_was_text';

export type ConsultantVoiceDecision = {
  enabled: boolean;
  eligible: boolean;
  reason: ConsultantFallbackReason | null;
  locale: string | null;
  voiceId: string | null;
  persona: string | null;
  ttsModel: string | null;
  /** The disclosure sentence is the start of the spoken note, in this same voice. */
  disclosureSpoken: boolean;
  spoken: string;
  spokenSha: string;
  sentSha: string;
  maxChars: number;
  charsThisMonth: number;
  charCap: number;
  linkSentence: string;
  disclosureDue: boolean;
  disclosureUrls: string[];
  pieces: string[];
};

export function decideConsultantVoice(input: {
  enabled: boolean;
  approvedLocales: readonly string[];
  locale: string | null;
  windowOpen: boolean;
  latestModality: string | null;
  text: string;
  maxChars: number;
  charsThisMonth: number;
  charCap: number;
  disclosureDue: boolean;
  manifest: VoiceManifest;
  /** Operator asked for a voice note. The customer's last message does not have to be voice. */
  operatorRequested?: boolean;
  /** When set, speech at or over this many seconds stays text. */
  maxSeconds?: number;
}): ConsultantVoiceDecision {
  const locale = input.locale?.trim() || null;
  const persona = consultantPersona(locale);
  const linkSentence = locale ? voiceString(locale, 'voice.link_in_text') : '';
  const spoken = consultantSpoken(input.text, linkSentence);
  const disclosureSentence = input.disclosureDue && persona ? consultantDisclosureSentence(persona.locale) : '';
  const uttered = [disclosureSentence, spoken].filter(Boolean).join(' ').trim();
  const base = {
    enabled: input.enabled,
    locale,
    voiceId: persona?.voiceId ?? null,
    persona: persona?.name ?? null,
    ttsModel: persona?.ttsModel ?? null,
    spoken,
    spokenSha: sha256(uttered),
    sentSha: sha256(input.text),
    maxChars: input.maxChars,
    charsThisMonth: input.charsThisMonth,
    charCap: input.charCap,
    linkSentence,
    disclosureDue: false,
    disclosureSpoken: false,
    disclosureUrls: [] as string[],
    pieces: [] as string[],
  };

  if (!input.enabled) {
    return { ...base, eligible: false, reason: null };
  }

  let reason: ConsultantFallbackReason | null = null;
  if (!input.windowOpen) reason = 'window_closed';
  else if (!locale) reason = 'locale_off';
  else if (!persona) reason = 'no_voice';
  else if (!input.operatorRequested && !input.approvedLocales.includes(locale)) reason = 'locale_off';
  else if (!input.operatorRequested && input.latestModality !== 'voice') reason = 'last_was_text';
  else if (input.maxSeconds != null && estimateSpokenSeconds(uttered) >= input.maxSeconds) reason = 'too_long';
  else if (spokenLength(uttered) > input.maxChars) reason = 'too_long';
  else if (input.charsThisMonth >= input.charCap) reason = 'cap_reached';

  if (reason) return { ...base, eligible: false, reason };

  const pieces = consultantVoicePieces(uttered);
  if (!pieces.ok) return { ...base, eligible: false, reason: 'too_long' };

  return {
    ...base,
    eligible: true,
    reason: null,
    disclosureDue: input.disclosureDue,
    disclosureSpoken: Boolean(disclosureSentence),
    disclosureUrls: [],
    pieces: pieces.pieces,
  };
}

export function consultantVoicePieces(
  spoken: string,
  maxBytes = CLIP_MAX_BYTES,
): { ok: true; pieces: string[] } | { ok: false } {
  const pieces = splitSpoken(spoken, maxBytes);
  if (pieces.length === 0 || pieces.length > CONSULTANT_VOICE_MAX_PARTS) return { ok: false };
  if (pieces.some((piece) => estimateOpusBytes(piece) > maxBytes)) return { ok: false };
  return { ok: true, pieces };
}

export type VoiceRenderDeps = {
  tts: (piece: string) => Promise<Buffer>;
  encode: (pcm: Buffer) => Promise<Buffer>;
  upload: (ogg: Buffer) => Promise<{ ok: true; mediaId: string } | { ok: false }>;
  sendLink: (url: string) => Promise<{ ok: boolean }>;
  sendId: (mediaId: string) => Promise<{ ok: boolean }>;
  sendText: (body: string) => Promise<{ ok: boolean; messageId?: string | null }>;
  cacheGet: (sha: string) => Buffer[] | null;
  cacheSet: (sha: string, parts: Buffer[]) => void;
  /**
   * Claim one part while the row is still rendering.
   * False means a sweep or an earlier send already owns it, so this call must not send.
   */
  claim?: (part: string) => Promise<boolean>;
};

export type VoiceRenderResult = {
  voiced: boolean;
  reason: ConsultantFallbackReason | null;
  reused: boolean;
  textSent: boolean;
  messageId: string | null;
  audioParts: number;
  audioBytes: number;
  audioDurationS: number;
  ttsChars: number;
  /** Characters sent to TTS in this call. Zero when a preview was reused. */
  freshChars: number;
  order: string[];
};

/**
 * Render, upload to Meta, then send disclosure, voice parts, and the text.
 * A failure sends the text and stops. There is no retry.
 * Buffers stay in the preview cache or in this call. They are not written out.
 */
export async function renderConsultantVoice(input: {
  finalText: string;
  spokenSha: string;
  pieces: string[];
  disclosureUrls: string[];
  /** Used only when the pre-rendered clip is missing. The consultant text is not changed. */
  disclosureText: string | null;
  timeoutMs: number;
  /** Voice-only sends skip the text bubble. A failed render still sends the text. */
  includeText?: boolean;
}, deps: VoiceRenderDeps): Promise<VoiceRenderResult> {
  const order: string[] = [];
  let reused = false;
  let charged = 0;
  let cancelled = false;
  const durationS = Math.round(input.pieces.reduce((sum, piece) => sum + estimateSpokenSeconds(piece), 0));
  const spokenChars = spokenLength(input.pieces.join(''));
  const claim = (part: string) => (deps.claim ? deps.claim(part) : Promise.resolve(true));
  let finalSend: Promise<{ ok: boolean; messageId: string | null; skipped: boolean }> | null = null;
  const sendFinal = () => {
    finalSend ??= (async () => {
      if (!(await claim('text'))) return { ok: false, messageId: null, skipped: true };
      const text = await deps.sendText(input.finalText);
      order.push('text');
      return { ok: text.ok, messageId: text.messageId ?? null, skipped: false };
    })();
    return finalSend;
  };

  const lost = (): VoiceRenderResult => ({
    voiced: false,
    reason: 'render_lost',
    reused,
    textSent: false,
    messageId: null,
    audioParts: 0,
    audioBytes: 0,
    audioDurationS: 0,
    ttsChars: charged,
    freshChars: charged,
    order,
  });

  const textOnly = async (reason: ConsultantFallbackReason): Promise<VoiceRenderResult> => {
    const text = await sendFinal();
    if (text.skipped) return lost();
    return {
      voiced: false,
      reason,
      reused,
      textSent: text.ok,
      messageId: text.messageId,
      audioParts: 0,
      audioBytes: 0,
      audioDurationS: 0,
      ttsChars: charged,
      freshChars: charged,
      order,
    };
  };

  const attempt = async (): Promise<VoiceRenderResult | 'cancelled'> => {
    try {
      let parts = deps.cacheGet(input.spokenSha);
      if (parts && parts.length === input.pieces.length) {
        reused = true;
      } else {
        parts = [];
        for (const piece of input.pieces) {
          const pcm = await deps.tts(piece);
          if (cancelled) return 'cancelled';
          const ogg = await deps.encode(pcm);
          if (cancelled) return 'cancelled';
          if (ogg.length > CLIP_MAX_BYTES) throw new Error('too_long');
          parts.push(ogg);
        }
        charged = spokenChars;
        deps.cacheSet(input.spokenSha, parts);
      }
      const mediaIds: string[] = [];
      for (const ogg of parts) {
        if (cancelled) return 'cancelled';
        const uploaded = await deps.upload(ogg);
        if (cancelled) return 'cancelled';
        if (!uploaded.ok) throw new Error('upload');
        mediaIds.push(uploaded.mediaId);
      }
      if (input.disclosureUrls.length > 0) {
        for (const url of input.disclosureUrls) {
          if (cancelled) return 'cancelled';
          if (!(await claim('disclosure'))) return lost();
          const sent = await deps.sendLink(url);
          if (cancelled) return 'cancelled';
          if (!sent.ok) throw new Error('upload');
          order.push(`disclosure:${url}`);
        }
      } else if (input.disclosureText) {
        if (cancelled) return 'cancelled';
        if (!(await claim('disclosure'))) return lost();
        const sent = await deps.sendText(input.disclosureText);
        if (cancelled) return 'cancelled';
        if (!sent.ok) throw new Error('upload');
        order.push('disclosure-text');
      }
      for (let index = 0; index < mediaIds.length; index += 1) {
        const mediaId = mediaIds[index]!;
        if (cancelled) return 'cancelled';
        if (!(await claim(`audio:${index}`))) return lost();
        const sent = await deps.sendId(mediaId);
        if (cancelled) return 'cancelled';
        if (!sent.ok) throw new Error('upload');
        order.push(`audio:${mediaId}`);
      }
      if (cancelled) return 'cancelled';
      if (input.includeText === false) {
        const bytes = parts.reduce((sum, part) => sum + part.length, 0);
        return {
          voiced: true,
          reason: null,
          reused,
          textSent: false,
          messageId: null,
          audioParts: parts.length,
          audioBytes: bytes,
          audioDurationS: durationS,
          ttsChars: reused ? spokenChars : charged,
          freshChars: charged,
          order,
        };
      }
      const text = await sendFinal();
      if (text.skipped) return lost();
      const bytes = parts.reduce((sum, part) => sum + part.length, 0);
      return {
        voiced: text.ok,
        reason: text.ok ? null : 'tts_failed',
        reused,
        textSent: text.ok,
        messageId: text.messageId,
        audioParts: parts.length,
        audioBytes: bytes,
        audioDurationS: durationS,
        ttsChars: reused ? spokenChars : charged,
        freshChars: charged,
        order,
      };
    } catch (err) {
      if (cancelled) return 'cancelled';
      return textOnly(consultantFallbackFromError(err));
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'cancelled'>((resolve) => {
    timer = setTimeout(() => {
      cancelled = true;
      resolve('cancelled');
    }, input.timeoutMs);
  });
  try {
    const winner = await Promise.race([attempt(), deadline]);
    if (winner === 'cancelled') return textOnly('tts_failed');
    return winner;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class ConsultantPreviewCache {
  private readonly rows = new Map<string, { parts: Buffer[]; at: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  get(sha: string): Buffer[] | null {
    const row = this.rows.get(sha);
    if (!row) return null;
    if (this.now() - row.at > PREVIEW_TTL_MS) {
      this.rows.delete(sha);
      return null;
    }
    return row.parts;
  }

  set(sha: string, parts: Buffer[]): void {
    this.rows.set(sha, { parts, at: this.now() });
  }

  clear(): void {
    this.rows.clear();
  }
}

export type DisclosureMode = 'clip' | 'text' | 'none';

/** Clip when the manifest matches. Text only while that clip is absent. Never both. */
export function consultantDisclosureMode(input: {
  disclosureDue: boolean;
  disclosureUrls: readonly string[];
  disclosureSpoken?: boolean;
  locale: string | null;
}): DisclosureMode {
  if (!input.disclosureDue) return 'none';
  if (input.disclosureUrls.length > 0 || input.disclosureSpoken) return 'clip';
  return input.locale ? 'text' : 'none';
}

export function consultantRenderIsLost(
  renderStartedAt: Date | null,
  now: Date,
  lostAfterMs = CONSULTANT_RENDER_LOST_AFTER_MS,
): boolean {
  if (!renderStartedAt) return false;
  return now.getTime() - renderStartedAt.getTime() > lostAfterMs;
}

export function consultantFallbackFromError(err: unknown): ConsultantFallbackReason {
  const message = err instanceof Error ? err.message : '';
  if (message === 'too_long') return 'too_long';
  if (message === 'upload') return 'upload_failed';
  if (message.includes('ffmpeg')) return 'transcode_failed';
  return 'tts_failed';
}

export type LostRenderRow = { id: string; body: string; waId: string };

/**
 * Sends the stored text once for each rendering row the caller already decided is stale.
 * A claim that loses does not send. The caller marks the row after the send.
 */
export async function sweepLostConsultantRenders(deps: {
  loadDue: () => Promise<LostRenderRow[]>;
  claimText: (id: string) => Promise<boolean>;
  sendText: (row: LostRenderRow) => Promise<{ ok: boolean; messageId: string | null }>;
  markLost: (id: string, messageId: string | null) => Promise<void>;
}): Promise<number> {
  const due = await deps.loadDue();
  let sent = 0;
  for (const row of due) {
    const claimed = await deps.claimText(row.id);
    if (!claimed) continue;
    const result = await deps.sendText(row);
    await deps.markLost(row.id, result.ok ? result.messageId : null);
    sent += 1;
  }
  return sent;
}
