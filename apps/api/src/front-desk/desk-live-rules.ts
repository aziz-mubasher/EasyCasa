/** Live screen rules for Easy Casa. Desk operations only. */

export const LIVE_WINDOW_MS = 30 * 60 * 1000;

export function liveSince(now = Date.now()): Date {
  return new Date(now - LIVE_WINDOW_MS);
}

export function windowOpen(expiresAt: Date | string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return false;
  const stamp = new Date(expiresAt).getTime();
  return Number.isFinite(stamp) && stamp > now;
}

export const UNANSWERED_MS = 2 * 60 * 1000;

export function liveStatus(input: {
  lastInboundAt?: number;
  lastOutboundAt?: number;
  lastOutboundSource?: string;
  askedForPerson?: boolean;
  now?: number;
}): string {
  const inbound = Number(input.lastInboundAt || 0);
  const outbound = Number(input.lastOutboundAt || 0);
  const now = Number(input.now || Date.now());
  const unanswered = Boolean(inbound && inbound > outbound);
  if (input.askedForPerson) return 'needs_human';
  if (unanswered && now - inbound >= UNANSWERED_MS) return 'needs_human';
  const source = String(input.lastOutboundSource || '');
  if (source === 'operator' || source === 'desk' || source === 'human') return 'human';
  return 'ai';
}

/** List rows carry the start. The last message is start plus the stored duration. */
export function chatLastAt(startUnix: number, durationSecs: number): string {
  const start = Number(startUnix || 0);
  if (!start) return '';
  const duration = Math.max(0, Number(durationSecs || 0));
  return new Date((start + duration) * 1000).toISOString();
}

export function phoneKey(value: string | null | undefined): string {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}
