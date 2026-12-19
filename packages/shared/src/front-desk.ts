/**
 * AYNI-FRONT-DESK-1 Phase 1 — Easy Casa Front Desk vocabulary.
 * Stage lives on crm.contacts. WhatsApp wa_id is an alias, not a second lead.
 * T04 rows 10–12 stay prohibited. No credit, band, or buyer-to-professional fields.
 */

export const FRONT_DESK_STAGES = [
  'new',
  'qualified',
  'owner_assigned',
  'callback_booked',
  'human_spoke',
  'next_step_agreed',
  'won',
  'lost',
] as const;

export type FrontDeskStage = (typeof FRONT_DESK_STAGES)[number];

export const FRONT_DESK_FLAGS = ['recovery', 'waiting_for_client'] as const;
export type FrontDeskFlag = (typeof FRONT_DESK_FLAGS)[number];

/** Required when stage becomes lost. Auto lost/unreachable stays off until AZM confirms. */
export const FRONT_DESK_LOST_REASONS = [
  'unreachable',
  'not_interested',
  'not_a_lead',
  'not_our_service',
  'duplicate',
  'other',
] as const;
export type FrontDeskLostReason = (typeof FRONT_DESK_LOST_REASONS)[number];

/**
 * Required when stage becomes won.
 * These are contact-handling outcomes. They are not a sale, offer, or provvigione.
 */
export const FRONT_DESK_WON_TYPES = [
  'enquiry_handled',
  'callback_completed',
  'transferred_to_silvi',
  'other',
] as const;
export type FrontDeskWonType = (typeof FRONT_DESK_WON_TYPES)[number];

export const FRONT_DESK_NOTES_MAX = 1000;

export const FRONT_DESK_SILVI_NOTE = 'Transferred to Silvi';

export function isFrontDeskStage(value: string): value is FrontDeskStage {
  return (FRONT_DESK_STAGES as readonly string[]).includes(value);
}

export function isFrontDeskFlag(value: string): value is FrontDeskFlag {
  return (FRONT_DESK_FLAGS as readonly string[]).includes(value);
}

export function isFrontDeskLostReason(value: string): value is FrontDeskLostReason {
  return (FRONT_DESK_LOST_REASONS as readonly string[]).includes(value);
}

export function isFrontDeskWonType(value: string): value is FrontDeskWonType {
  return (FRONT_DESK_WON_TYPES as readonly string[]).includes(value);
}
