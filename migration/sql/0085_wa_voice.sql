-- EC-WA-VOICE-1 — voice-note transcripts and kept call recordings.
-- Inbound audio bytes are never stored. Call recordings live in a private bucket.

ALTER TABLE wa_inbound_messages
  ADD COLUMN IF NOT EXISTS modality text,
  ADD COLUMN IF NOT EXISTS transcript text,
  ADD COLUMN IF NOT EXISTS stt_language text,
  ADD COLUMN IF NOT EXISTS duration_s integer,
  ADD COLUMN IF NOT EXISTS audio_discarded_at timestamptz,
  ADD COLUMN IF NOT EXISTS stt_failed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS audio_voice boolean,
  ADD COLUMN IF NOT EXISTS provider_media_id text;

COMMENT ON COLUMN wa_inbound_messages.transcript IS
  'Scrubbed speech-to-text. Transcribed by ElevenLabs as our processor. We delete the audio immediately after transcription. enable_logging=false is not a zero-retention guarantee.';
COMMENT ON COLUMN wa_inbound_messages.audio_discarded_at IS
  'Set when the in-memory voice-note buffer was dropped. Null if the note was not fetched.';

ALTER TABLE wa_contacts
  ADD COLUMN IF NOT EXISTS voice_disclosure_at timestamptz,
  ADD COLUMN IF NOT EXISTS voice_lang_notice_at timestamptz,
  ADD COLUMN IF NOT EXISTS voice_paused_at timestamptz;

CREATE TABLE IF NOT EXISTS wa_voice_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id text NOT NULL UNIQUE,
  wa_id text NOT NULL,
  lead_id uuid REFERENCES wa_intake_leads(id),
  started_at timestamptz NOT NULL,
  duration_s integer NOT NULL DEFAULT 0,
  language text NOT NULL DEFAULT '',
  collected jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text NOT NULL DEFAULT '',
  transcript text NOT NULL DEFAULT '',
  recording_object_key text,
  recording_retain_until timestamptz,
  recording_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wa_voice_calls_wa_idx ON wa_voice_calls (wa_id, started_at DESC);
CREATE INDEX IF NOT EXISTS wa_voice_calls_retain_idx
  ON wa_voice_calls (recording_retain_until)
  WHERE recording_object_key IS NOT NULL AND recording_deleted_at IS NULL;

COMMENT ON TABLE wa_voice_calls IS
  'ElevenLabs WhatsApp call outcomes. Recordings, when copied, are private objects. Never a public URL.';
