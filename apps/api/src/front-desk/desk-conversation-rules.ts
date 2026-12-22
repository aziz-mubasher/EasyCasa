/** Front Desk conversation rules. Numbers stay in JSON bodies, never in a log line. */

export const EASY_LINE_SUFFIXES = ['6605', '5528'] as const;
export const HIDDEN_SUFFIXES = ['1369', '5545'] as const;
export const SILVI_LABEL = 'Trasferito a Silvi';
export const SILVI_AUDIO_LABEL = 'Trasferito a Silvi · audio non disponibile';
export const AUDIO_MISSING = 'Audio non disponibile';

const SILVI_TEXT = /trasferito a silvi|transferred to silvi|transfer(?:red)? to silvi/i;

export function digits(value: unknown): string {
  return String(value || '').replace(/\D/g, '');
}

export function lineOwnsCalled(number: unknown, line = 'easycasa'): boolean {
  const raw = digits(number);
  if (!raw) return false;
  if (HIDDEN_SUFFIXES.some((end) => raw.endsWith(end))) return false;
  if (line === 'easycasa') return EASY_LINE_SUFFIXES.some((end) => raw.endsWith(end));
  return false;
}

export function calledChip(number: unknown): string {
  const raw = digits(number);
  if (raw.endsWith('6605')) return 'WhatsApp 6605';
  if (raw.endsWith('5528')) return 'Locale 030 899 5528';
  return '';
}

export const CHANNEL_ORDER = ['whatsapp_chat', 'whatsapp_call', 'local_030', 'translated', 'form_other'] as const;
export type DeskChannel = (typeof CHANNEL_ORDER)[number];

export function channelFromCalled(number: unknown): DeskChannel | '' {
  const raw = digits(number);
  if (raw.endsWith('5528')) return 'local_030';
  if (raw.endsWith('6605')) return 'whatsapp_call';
  return '';
}

export function channelsForLead(input: {
  calledNumbers?: unknown[];
  hasChat?: boolean;
  hasWhatsappCall?: boolean;
  translated?: boolean;
} = {}): DeskChannel[] {
  const found = new Set<DeskChannel>();
  if (input.hasChat) found.add('whatsapp_chat');
  if (input.hasWhatsappCall) found.add('whatsapp_call');
  for (const number of input.calledNumbers || []) {
    const channel = channelFromCalled(number);
    if (channel) found.add(channel);
  }
  if (input.translated) found.add('translated');
  if (!found.size) found.add('form_other');
  return CHANNEL_ORDER.filter((key) => found.has(key));
}

export function isSilviTransfer(call: Record<string, unknown> = {}): boolean {
  const called = digits(call.calledNumber || call.numberCalled || call.called_number);
  if (called.endsWith('5545')) return true;
  const persona = String(call.persona || call.agent || '');
  if (/\bsilvi\b/i.test(persona)) return true;
  const text = `${call.summary || ''} ${call.topic || ''} ${call.title || ''}`;
  return SILVI_TEXT.test(text);
}

export function callFlags(row: Record<string, unknown> = {}): string[] {
  const duration = Number(row.durationSecs ?? row.duration_seconds ?? row.durationS ?? 0);
  const flags: string[] = [];
  if (duration > 0 && duration < 30) flags.push('short');
  if (!duration || row.missed) flags.push('missed');
  if (row.callbackRequested || row.callback_requested) flags.push('callback');
  if (duration >= 600 || row.maxDuration || row.max_duration) flags.push('max_duration');
  return flags;
}

export function dedupeMessages<T extends Record<string, unknown>>(messages: T[] = []): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const msg of messages) {
    const conversation = String(msg.conversation_id || msg.conversationId || '');
    const provider = String(msg.provider_message_id || msg.providerMessageId || '');
    const key = conversation && provider ? `${conversation}:${provider}` : (provider || String(msg.id || ''));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(msg);
  }
  return out;
}

export function sortNewest<T extends { at?: unknown }>(entries: T[] = []): T[] {
  return [...entries].sort((a, b) => stamp(b.at) - stamp(a.at));
}

function stamp(value: unknown): number {
  const time = value ? new Date(String(value)).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

export function stripSilviTurns(turns: Array<Record<string, unknown>> = []) {
  const kept: Array<Record<string, unknown>> = [];
  let transferred = false;
  for (const turn of turns) {
    const who = `${turn.agent || ''} ${turn.persona || ''} ${turn.role || ''} ${turn.name || ''}`;
    const text = String(turn.text || turn.message || '');
    if (/\bsilvi\b/i.test(who) || SILVI_TEXT.test(text)) {
      transferred = true;
      continue;
    }
    if (transferred && String(turn.role || '').toLowerCase() !== 'user') continue;
    kept.push(turn);
  }
  return { turns: kept, transferred };
}

export function filterCallLog(rows: Array<Record<string, unknown>>, filters: Record<string, unknown> = {}) {
  const number = String(filters.number || filters.called || '').trim();
  const agent = String(filters.agent || '').trim().toLowerCase();
  const flag = String(filters.flag || '').trim();
  const duration = String(filters.duration || '').trim();
  const date = String(filters.date || '').trim();
  return rows.filter((row) => {
    if (number && row.chip !== number && digits(row.number_called) !== digits(number) && !String(row.chip || '').includes(number)) {
      return false;
    }
    if (agent && !String(row.agent || '').toLowerCase().includes(agent)) return false;
    if (flag && !((row.flags as string[]) || []).includes(flag)) return false;
    if (duration === 'short' && !((row.flags as string[]) || []).includes('short')) return false;
    if (duration === 'missed' && !((row.flags as string[]) || []).includes('missed')) return false;
    if (date) {
      const day = row.at ? new Date(String(row.at)).toISOString().slice(0, 10) : '';
      if (day !== date) return false;
    }
    return true;
  });
}

export function normalizeChatText(value: unknown): string {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Inbox copy wins. An ElevenLabs turn with the same direction and text is dropped. */
export function mergeWhatsappThread(
  inbox: Array<Record<string, unknown>> = [],
  agent: Array<Record<string, unknown>> = [],
): Array<Record<string, unknown>> {
  const kept = inbox.filter((row) => String(row.body || row.text || '').trim());
  const seen = new Set(kept.map((row) => `${row.direction === 'out' || row.role === 'agent' ? 'out' : 'in'}|${normalizeChatText(row.body || row.text)}`));
  for (const row of agent) {
    const text = String(row.body || row.text || '').trim();
    if (!text) continue;
    const direction = row.direction === 'out' || row.role === 'agent' ? 'out' : 'in';
    const key = `${direction}|${normalizeChatText(text)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ ...row, direction, body: text });
  }
  return kept.sort((a, b) => new Date(String(a.at || 0)).getTime() - new Date(String(b.at || 0)).getTime());
}

export function conversationPhone(row: Record<string, unknown> = {}): string {
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata as Record<string, unknown> : {};
  const wa = meta.whatsapp && typeof meta.whatsapp === 'object' ? meta.whatsapp as Record<string, unknown> : {};
  return digits(row.user_phone_number || wa.customer_phone_number || row.user_id || '');
}

export function grantOk(grant: { line?: string; role?: string } | null): boolean {
  return Boolean(grant && grant.line === 'easycasa' && (grant.role === 'admin' || grant.role === 'agent'));
}

export function adminGrant(grant: { line?: string; role?: string } | null): boolean {
  return Boolean(grant && grant.line === 'easycasa' && grant.role === 'admin');
}
