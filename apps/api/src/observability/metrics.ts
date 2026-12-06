import { Registry, collectDefaultMetrics, Counter, Histogram, Gauge } from 'prom-client';

/**
 * Prometheus registry + app metrics — Phase 39. A single registry so /metrics
 * exposes one coherent scrape. Default process metrics (event loop, memory, GC)
 * plus HTTP request duration/count. Phase 6 shipped the Prometheus scrape config
 * and alert rules; this is the endpoint they were always meant to scrape.
 */
export const registry = new Registry();
registry.setDefaultLabels({ app: 'easycasa-api' });
collectDefaultMetrics({ register: registry });

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [registry],
});

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

/** EC-17 — WhatsApp inbound webhook. */
export const whatsappInboundReceived = new Counter({
  name: 'whatsapp_inbound_received_total',
  help: 'Inbound WhatsApp messages accepted after signature verify',
  registers: [registry],
});
export const whatsappInboundSignatureRejected = new Counter({
  name: 'whatsapp_inbound_signature_rejected_total',
  help: 'Inbound WhatsApp POSTs rejected for bad/missing signature or empty app secret',
  registers: [registry],
});
export const whatsappInboundDuplicate = new Counter({
  name: 'whatsapp_inbound_duplicate_total',
  help: 'Inbound WhatsApp messages skipped as Meta redeliveries (unique provider_message_id)',
  registers: [registry],
});
export const whatsappAutoReplySent = new Counter({
  name: 'whatsapp_auto_reply_sent_total',
  help: 'Free-form WhatsApp auto-acks sent (at most once per wa_id per 24h)',
  registers: [registry],
});
export const whatsappAutoReplySuppressed = new Counter({
  name: 'whatsapp_auto_reply_suppressed_total',
  help: 'Inbound messages where auto-reply was skipped (already replied, stop-word, or send failed)',
  labelNames: ['reason'] as const,
  registers: [registry],
});
export const whatsappInboundForwardFailed = new Counter({
  name: 'whatsapp_inbound_forward_failed_total',
  help: 'Ops email forwards that failed for inbound WhatsApp messages',
  registers: [registry],
});

/** EC-WA-VOICE-1 — counts only. No transcript or audio in the labels. */
export const waVoiceNotesIn = new Counter({
  name: 'wa_voice_notes_in_total',
  help: 'Inbound WhatsApp voice notes transcribed',
  labelNames: ['locale'] as const,
  registers: [registry],
});
export const waVoiceSttFailed = new Counter({
  name: 'wa_voice_stt_failed_total',
  help: 'Voice notes that were not transcribed',
  registers: [registry],
});
export const waVoiceNotUnderstood = new Counter({
  name: 'wa_voice_not_understood_total',
  help: 'Voice list choices that matched none or more than one option',
  registers: [registry],
});
export const waVoiceRepliesSent = new Counter({
  name: 'wa_voice_replies_sent_total',
  help: 'Outbound WhatsApp voice notes accepted by Graph',
  labelNames: ['locale'] as const,
  registers: [registry],
});
export const waVoiceTextFallback = new Counter({
  name: 'wa_voice_text_fallback_total',
  help: 'Voice reply items sent as text',
  labelNames: ['reason'] as const,
  registers: [registry],
});
export const waVoiceCallsRejectedAgent = new Counter({
  name: 'wa_voice_calls_rejected_agent_total',
  help: 'Post-call webhooks whose agent_id is outside EC_CALL_AGENT_IDS',
  labelNames: ['agent'] as const,
  registers: [registry],
});
export const waVoiceCallsReceived = new Counter({
  name: 'wa_voice_calls_received_total',
  help: 'WhatsApp calls recorded from the ElevenLabs post-call webhook',
  registers: [registry],
});
export const waVoiceCallCallbacks = new Counter({
  name: 'wa_voice_call_callbacks_total',
  help: 'Callback requests created from a WhatsApp call',
  registers: [registry],
});
export const waVoiceRecordingsStored = new Counter({
  name: 'wa_voice_recordings_stored_total',
  help: 'Call recordings copied into the private bucket',
  registers: [registry],
});
export const waVoiceRecordingsDeleted = new Counter({
  name: 'wa_voice_recordings_deleted_total',
  help: 'Call recordings deleted from the private bucket on schedule',
  registers: [registry],
});

/** EC-WA-VOICE-2. Counts only. No reply text and no audio. */
export const waConsultantVoiceSent = new Counter({
  name: 'wa_consultant_voice_sent_total',
  help: 'Consultant replies that went out as a voice note plus text',
  labelNames: ['locale'] as const,
  registers: [registry],
});
export const waConsultantVoiceFallback = new Counter({
  name: 'wa_consultant_voice_fallback_total',
  help: 'Consultant replies that stayed text',
  labelNames: ['reason'] as const,
  registers: [registry],
});
export const waConsultantVoiceRenderSeconds = new Histogram({
  name: 'wa_consultant_voice_render_seconds',
  help: 'Consultant voice render time, including the text send',
  buckets: [0.5, 1, 2, 5, 10, 20],
  registers: [registry],
});
export const waConsultantTtsChars = new Counter({
  name: 'wa_consultant_tts_chars_total',
  help: 'Spoken characters sent to TTS. The monthly cap is the database sum.',
  registers: [registry],
});
export const waConsultantVoicePreview = new Counter({
  name: 'wa_consultant_voice_preview_total',
  help: 'Consultant voice previews rendered',
  registers: [registry],
});
export const waConsultantVoicePreviewReused = new Counter({
  name: 'wa_consultant_voice_preview_reused_total',
  help: 'Sends that reused a preview still in memory',
  registers: [registry],
});

/** EC-19b — distinct inbound wa_id with no users.phone_e164 match (count only). */
export const whatsappInboundUnmatchedSenders = new Gauge({
  name: 'whatsapp_inbound_unmatched_senders',
  help: 'Distinct wa_inbound_messages.wa_id with no matching users.phone_e164 (trend signal)',
  registers: [registry],
});
