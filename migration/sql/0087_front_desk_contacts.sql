-- AYNI-FRONT-DESK-1. Front Desk stage lives on crm.contacts.
-- Seeker, owner, and wa_intake_leads stay their own records and never own the stage.
-- Existing seeker/owner stage columns are unchanged.

ALTER TABLE crm.contacts
  ADD COLUMN IF NOT EXISTS desk_stage text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_stage_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS desk_stage_changed_by text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_owner text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_next_action text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_next_action_due timestamptz,
  ADD COLUMN IF NOT EXISTS desk_flags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS desk_lost_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_won_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_sources text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS desk_language text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_topic text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_last_agent text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS desk_labels text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS desk_migrated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS desk_notes text NOT NULL DEFAULT '';

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_stage_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_stage_chk CHECK (
  desk_stage IN (
    '', 'new', 'qualified', 'owner_assigned', 'callback_booked',
    'human_spoke', 'next_step_agreed', 'won', 'lost'
  )
);

CREATE INDEX IF NOT EXISTS crm_contacts_desk_stage_idx ON crm.contacts (desk_stage);
