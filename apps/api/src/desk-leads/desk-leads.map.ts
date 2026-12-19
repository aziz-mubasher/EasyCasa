import type { FrontDeskStage } from '@easycasa/shared';

export type StageHint = {
  callbackStatus: string | null;
  lastConversationAt: Date | null;
  now?: Date;
};

/**
 * Suggested Front Desk stage when crm.contacts.desk_stage is still null.
 * Does not write. Does not reuse Sportello 1a Italian labels.
 * Unconfirmed / no-answer / cancelled callbacks are not treated as booked.
 * Auto lost/unreachable is not applied.
 */
export function suggestDeskStage(hint: StageHint): FrontDeskStage | null {
  const status = String(hint.callbackStatus || '');
  if (status === 'confirmed') return 'callback_booked';
  if (status === 'done') return 'human_spoke';
  const last = hint.lastConversationAt;
  if (!last) return null;
  const now = hint.now ?? new Date();
  const ageMs = now.getTime() - last.getTime();
  if (ageMs <= 30 * 24 * 60 * 60 * 1000) return 'new';
  return null;
}

export function visibleStage(
  stored: string | null | undefined,
  suggested: FrontDeskStage | null,
): { stage: FrontDeskStage | null; stageSource: 'stored' | 'suggested' | 'none' } {
  if (stored && isStage(stored)) return { stage: stored, stageSource: 'stored' };
  if (suggested) return { stage: suggested, stageSource: 'suggested' };
  return { stage: null, stageSource: 'none' };
}

function isStage(value: string): value is FrontDeskStage {
  return (
    value === 'new' ||
    value === 'qualified' ||
    value === 'owner_assigned' ||
    value === 'callback_booked' ||
    value === 'human_spoke' ||
    value === 'next_step_agreed' ||
    value === 'won' ||
    value === 'lost'
  );
}
