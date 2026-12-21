/** Front Desk stage rules for Easy Casa. Seeker/owner/intake stages stay read-only. */

export const DESK_STAGES = [
  'new',
  'qualified',
  'owner_assigned',
  'callback_booked',
  'human_spoke',
  'next_step_agreed',
  'won',
  'lost',
  'handed_off',
] as const;

export const FRONT_DESK_STAGES = [
  'new',
  'qualified',
  'owner_assigned',
  'callback_booked',
  'human_spoke',
  'next_step_agreed',
] as const;

export const EXIT_STAGES = ['won', 'lost', 'handed_off'] as const;

export function isExitStage(stage: string): boolean {
  return (EXIT_STAGES as readonly string[]).includes(stage);
}

export function isFrontDeskStage(stage: string): boolean {
  return (FRONT_DESK_STAGES as readonly string[]).includes(stage);
}

export function frontDeskVisible(stage: string, hidden: boolean): boolean {
  return !hidden && isFrontDeskStage(stage);
}

export type DeskStage = (typeof DESK_STAGES)[number];

export const OPEN_CALLBACK = new Set(['requested', 'held', 'confirmed']);

const DAY_MS = 24 * 60 * 60 * 1000;

export function digits(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '');
}

export function suffix(value: string | null | undefined): string {
  const raw = digits(value);
  return raw.length >= 9 ? raw.slice(-9) : raw;
}

export function recentActivity(stamp: Date | string | null | undefined, now = Date.now()): boolean {
  if (!stamp) return false;
  return now - new Date(stamp).getTime() <= 90 * DAY_MS;
}

export type EasyCasaMapInput = {
  legendaReport?: boolean;
  consultBooked?: boolean;
  callbackStatuses?: string[];
  translated?: boolean;
  updatedAt?: Date | string | null;
  createdAt?: Date | string | null;
  now?: number;
};

export type EasyCasaMapped = {
  deskStage: string;
  deskWonType: string;
  deskLostReason: string;
  hidden: boolean;
  rule: number;
};

/**
 * A booked consult is an exit. Easy Casa has no consult-booking record yet:
 * callback bookings, confirmed callbacks and ec_consult.contact_state are empty,
 * and no other table stores that event. The list passes this flag so the rule
 * can fire as soon as a source exists. It does not invent one.
 */
export function consultBooked(flag: boolean | undefined): boolean {
  return flag === true;
}

/** First matching v3 rule wins. Does not write. */
export function mapEasyCasaContact(input: EasyCasaMapInput): EasyCasaMapped {
  if (input.legendaReport) {
    return { deskStage: 'won', deskWonType: 'legenda_report', deskLostReason: '', hidden: false, rule: 1 };
  }
  if (input.consultBooked) {
    return { deskStage: 'won', deskWonType: 'consult_booked', deskLostReason: '', hidden: false, rule: 2 };
  }
  const statuses = input.callbackStatuses || [];
  if (statuses.some((item) => OPEN_CALLBACK.has(String(item || '')))) {
    return { deskStage: 'callback_booked', deskWonType: '', deskLostReason: '', hidden: false, rule: 3 };
  }
  if (statuses.some((item) => String(item || '') === 'done') || input.translated) {
    return { deskStage: 'human_spoke', deskWonType: '', deskLostReason: '', hidden: false, rule: 4 };
  }
  if (recentActivity(input.updatedAt || input.createdAt, input.now)) {
    return { deskStage: 'new', deskWonType: '', deskLostReason: '', hidden: false, rule: 5 };
  }
  return { deskStage: '', deskWonType: '', deskLostReason: '', hidden: true, rule: 6 };
}

export function isDeskStage(value: string): value is DeskStage {
  return (DESK_STAGES as readonly string[]).includes(value);
}
