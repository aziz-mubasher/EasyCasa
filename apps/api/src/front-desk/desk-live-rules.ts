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

export function liveStatus(input: { lastInboundAt?: number; lastOutboundAt?: number; lastOutboundSource?: string }): string {
  const inbound = Number(input.lastInboundAt || 0);
  const outbound = Number(input.lastOutboundAt || 0);
  if (inbound && inbound >= outbound) return 'needs_human';
  const source = String(input.lastOutboundSource || '');
  if (source === 'operator' || source === 'desk' || source === 'human') return 'human';
  return 'ai';
}

export function phoneKey(value: string | null | undefined): string {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}
