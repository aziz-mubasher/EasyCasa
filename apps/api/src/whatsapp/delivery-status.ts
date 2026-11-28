const RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
};

/** Upgrade a stored receipt. Never downgrade seen to delivered, or delivered to sent. */
export function promoteDeliveryStatus(
  current: string | null | undefined,
  incoming: string,
): 'sent' | 'delivered' | 'read' | 'failed' | null {
  const next = incoming.trim().toLowerCase();
  const prev = (current ?? 'sent').trim().toLowerCase();
  if (next === 'failed') {
    if (prev === 'delivered' || prev === 'read' || prev === 'failed') return null;
    return 'failed';
  }
  if (!(next in RANK)) return null;
  const prevRank = RANK[prev] ?? 0;
  if (RANK[next]! <= prevRank) return null;
  return next as 'sent' | 'delivered' | 'read';
}
