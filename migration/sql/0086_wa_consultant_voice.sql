-- EC-WA-VOICE-2. Consultant replies can go out as a voice note plus the same text.
-- The audio is not stored. ElevenLabs converts the final text as our processor.
-- enable_logging=false is sent and is not a zero-retention guarantee.
-- Nothing customer-facing may say the provider never stores the audio.

ALTER TABLE wa_thread_outbound
  ADD COLUMN IF NOT EXISTS modality text,
  ADD COLUMN IF NOT EXISTS voice_status text,
  ADD COLUMN IF NOT EXISTS tts_chars integer,
  ADD COLUMN IF NOT EXISTS tts_voice_id text,
  ADD COLUMN IF NOT EXISTS tts_model text,
  ADD COLUMN IF NOT EXISTS audio_parts integer,
  ADD COLUMN IF NOT EXISTS audio_duration_s integer,
  ADD COLUMN IF NOT EXISTS audio_bytes integer,
  ADD COLUMN IF NOT EXISTS voice_fallback_reason text,
  ADD COLUMN IF NOT EXISTS spoken_text_sha text,
  ADD COLUMN IF NOT EXISTS sent_text_sha text;

ALTER TABLE wa_thread_outbound
  DROP CONSTRAINT IF EXISTS wa_thread_outbound_voice_status_check;

ALTER TABLE wa_thread_outbound
  ADD CONSTRAINT wa_thread_outbound_voice_status_check
  CHECK (voice_status IS NULL OR voice_status IN ('rendering', 'sent', 'text'));

ALTER TABLE wa_thread_outbound
  DROP CONSTRAINT IF EXISTS wa_thread_outbound_voice_fallback_reason_check;

ALTER TABLE wa_thread_outbound
  ADD CONSTRAINT wa_thread_outbound_voice_fallback_reason_check
  CHECK (
    voice_fallback_reason IS NULL
    OR voice_fallback_reason IN (
      'locale_off',
      'no_voice',
      'window_closed',
      'too_long',
      'cap_reached',
      'tts_failed',
      'upload_failed',
      'consultant_off',
      'last_was_text'
    )
  );

COMMENT ON COLUMN wa_thread_outbound.modality IS
  'text, or voice+text when a consultant reply was eligible for a voice note. Audio bytes are not stored.';

COMMENT ON COLUMN wa_thread_outbound.voice_status IS
  'rendering while TTS runs, sent when the voice note went out, text when the reply is writing only.';

COMMENT ON COLUMN wa_thread_outbound.spoken_text_sha IS
  'sha256 of the spoken form. The audio itself is not stored.';

COMMENT ON COLUMN wa_thread_outbound.sent_text_sha IS
  'sha256 of the final text that was sent. Speech is derived from this text.';
