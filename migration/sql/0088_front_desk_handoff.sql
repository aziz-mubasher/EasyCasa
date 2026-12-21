-- AYNI-FRONT-DESK-1 Phase B. Adds handed_off and the hand-off fields.
-- Does not rename seeker stage, owner stage, or owner_admin_id.
-- Apply in production only on AZM's go at deploy. This file writes no contact rows.

ALTER TABLE crm.contacts
  ADD COLUMN IF NOT EXISTS desk_handed_off_at timestamptz,
  ADD COLUMN IF NOT EXISTS desk_handed_off_by text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_handed_to text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_handoff_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_stage_before_handoff text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_owner_admin_before_handoff text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_handoff_returned_at timestamptz,
  ADD COLUMN IF NOT EXISTS desk_handoff_returned_by text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_handoff_returned_reason text NOT NULL DEFAULT '';

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_stage_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_stage_chk CHECK (
  desk_stage IN (
    '', 'new', 'qualified', 'owner_assigned', 'callback_booked',
    'human_spoke', 'next_step_agreed', 'won', 'lost', 'handed_off'
  )
);
