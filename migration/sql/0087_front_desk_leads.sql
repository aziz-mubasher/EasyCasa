-- AYNI-FRONT-DESK-1 Phase 1. Front Desk fields on crm.contacts.
-- Stage is stored here. wa_id stays an alias at the adapter boundary.
-- This migration does not backfill stages and does not merge duplicate phones.
-- Auto lost/unreachable stays off until AZM confirms that rule.

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_source_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_source_chk CHECK (
  source IN (
    'enquiry', 'manual', 'import', 'b4a_referral', 'partner_intake',
    'whatsapp', 'aste', 'call_request', 'whatsapp_voice', 'whatsapp_text',
    'front_desk'
  )
);

ALTER TABLE crm.contacts
  ADD COLUMN IF NOT EXISTS desk_e164 text,
  ADD COLUMN IF NOT EXISTS desk_stage text,
  ADD COLUMN IF NOT EXISTS desk_stage_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS desk_owner_id text,
  ADD COLUMN IF NOT EXISTS desk_owner_name text,
  ADD COLUMN IF NOT EXISTS desk_next_action text,
  ADD COLUMN IF NOT EXISTS desk_next_action_due_at timestamptz,
  ADD COLUMN IF NOT EXISTS desk_notes text,
  ADD COLUMN IF NOT EXISTS desk_labels text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS desk_flags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS desk_lost_reason text,
  ADD COLUMN IF NOT EXISTS desk_won_type text,
  ADD COLUMN IF NOT EXISTS desk_language text,
  ADD COLUMN IF NOT EXISTS desk_topic text;

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_stage_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_stage_chk CHECK (
  desk_stage IS NULL OR desk_stage IN (
    'new', 'qualified', 'owner_assigned', 'callback_booked',
    'human_spoke', 'next_step_agreed', 'won', 'lost'
  )
);

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_notes_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_notes_chk CHECK (
  desk_notes IS NULL OR char_length(desk_notes) <= 1000
);

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_lost_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_lost_chk CHECK (
  desk_lost_reason IS NULL OR desk_lost_reason IN (
    'unreachable', 'not_interested', 'not_a_lead', 'not_our_service', 'duplicate', 'other'
  )
);

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_won_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_won_chk CHECK (
  desk_won_type IS NULL OR desk_won_type IN (
    'enquiry_handled', 'callback_completed', 'transferred_to_silvi', 'other'
  )
);

ALTER TABLE crm.contacts DROP CONSTRAINT IF EXISTS crm_contacts_desk_flags_chk;
ALTER TABLE crm.contacts ADD CONSTRAINT crm_contacts_desk_flags_chk CHECK (
  desk_flags <@ ARRAY['recovery', 'waiting_for_client']::text[]
);

-- Canonical E.164 for desk lookup. Not unique: the 19 Dec duplicate group stays unmerged.
UPDATE crm.contacts
SET desk_e164 = CASE
  WHEN phone LIKE '+%' THEN '+' || regexp_replace(phone, '\D', '', 'g')
  WHEN regexp_replace(coalesce(phone, ''), '\D', '', 'g') LIKE '39%'
    THEN '+' || regexp_replace(phone, '\D', '', 'g')
  ELSE desk_e164
END
WHERE deleted_at IS NULL
  AND phone IS NOT NULL
  AND desk_e164 IS NULL
  AND regexp_replace(phone, '\D', '', 'g') <> '';

CREATE INDEX IF NOT EXISTS crm_contacts_desk_stage_idx
  ON crm.contacts (desk_stage)
  WHERE deleted_at IS NULL AND desk_stage IS NOT NULL;

CREATE INDEX IF NOT EXISTS crm_contacts_desk_e164_idx
  ON crm.contacts (desk_e164)
  WHERE deleted_at IS NULL AND desk_e164 IS NOT NULL;

CREATE INDEX IF NOT EXISTS crm_contacts_desk_owner_idx
  ON crm.contacts (desk_owner_id)
  WHERE deleted_at IS NULL AND desk_owner_id IS NOT NULL;

COMMENT ON COLUMN crm.contacts.desk_stage IS
  'Ayni Front Desk stage. Null means hidden until a stored or suggested stage exists. Not the seeker pipeline.';
COMMENT ON COLUMN crm.contacts.desk_e164 IS
  'E.164 phone for the Front Desk. Adapter converts wa_id (digits, no +) at the boundary.';
