import { toWaId } from '../phone';
import { scrubTranscript } from './scrub-transcript';

const COLLECTED_KEYS = [
  'callback_requested',
  'callback_phone',
  'preferred_callback_time',
  'caller_name',
  'caller_role',
  'language',
  'topic',
  'callback_owner',
] as const;

export type CollectedKey = (typeof COLLECTED_KEYS)[number];

export type ParsedPostCall = {
  conversationId: string;
  waId: string | null;
  callerField: 'metadata.phone_call.external_number' | 'conversation_initiation_client_data.dynamic_variables.system__caller_id';
  startedAt: Date;
  durationS: number;
  language: string;
  collected: Record<CollectedKey, string>;
  callbackRequested: boolean;
  summary: string;
  transcript: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function collectedValue(data: Record<string, unknown>, key: string): string {
  const analysis = asRecord(data.analysis);
  const bag = asRecord(analysis?.data_collection_results);
  const row = asRecord(bag?.[key]);
  const value = row?.value ?? bag?.[key];
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function truthy(raw: string): boolean {
  const value = raw.trim().toLowerCase();
  return value === 'true' || value === 'yes' || value === 'si' || value === 'sì' || value === '1';
}

function transcriptOf(data: Record<string, unknown>, senderWaId: string | null): string {
  const rows = Array.isArray(data.transcript) ? data.transcript : [];
  const lines: string[] = [];
  for (const row of rows) {
    const item = asRecord(row);
    const message = typeof item?.message === 'string' ? item.message.trim() : '';
    if (!message) continue;
    const role = typeof item?.role === 'string' ? item.role : 'speaker';
    lines.push(`${role}: ${message}`);
  }
  return scrubTranscript(lines.join('\n'), 8000, senderWaId);
}

/**
 * Read an ElevenLabs post-call transcription webhook.
 * Audio bytes in the payload are ignored. The caller id is
 * `metadata.phone_call.external_number`, then `system__caller_id`.
 */
export function parsePostCall(body: unknown, now = new Date()): ParsedPostCall | { ignore: string } {
  const event = asRecord(body);
  if (!event) return { ignore: 'not-json' };
  const type = typeof event.type === 'string' ? event.type : '';
  if (type === 'post_call_audio') return { ignore: 'audio-fetched-separately' };
  if (type !== 'post_call_transcription') return { ignore: `type:${type || 'missing'}` };
  const data = asRecord(event.data);
  if (!data) return { ignore: 'no-data' };
  const conversationId = typeof data.conversation_id === 'string' ? data.conversation_id.trim() : '';
  if (!conversationId) return { ignore: 'no-conversation' };

  const meta = asRecord(data.metadata);
  const phone = asRecord(meta?.phone_call);
  const external = typeof phone?.external_number === 'string' ? phone.external_number : '';
  const dyn = asRecord(asRecord(data.conversation_initiation_client_data)?.dynamic_variables);
  const systemCaller = typeof dyn?.system__caller_id === 'string' ? dyn.system__caller_id : '';
  const fromExternal = toWaId(external);
  const fromSystem = toWaId(systemCaller);
  const waId = fromExternal ?? fromSystem;
  const callerField = fromExternal
    ? 'metadata.phone_call.external_number' as const
    : 'conversation_initiation_client_data.dynamic_variables.system__caller_id' as const;

  const durationS = typeof meta?.call_duration_secs === 'number' ? Math.max(0, Math.round(meta.call_duration_secs)) : 0;
  const startUnix = typeof meta?.start_time_unix_secs === 'number' ? meta.start_time_unix_secs : null;
  const startedAt = startUnix ? new Date(startUnix * 1000) : new Date(now.getTime() - durationS * 1000);

  const collected = {} as Record<CollectedKey, string>;
  for (const key of COLLECTED_KEYS) {
    collected[key] = scrubTranscript(collectedValue(data, key), 500, waId);
  }
  const analysis = asRecord(data.analysis);
  const summary = scrubTranscript(
    typeof analysis?.transcript_summary === 'string' ? analysis.transcript_summary : '',
    4000,
    waId,
  );
  const language = collected.language || (typeof data.language === 'string' ? data.language : '');
  return {
    conversationId,
    waId,
    callerField,
    startedAt,
    durationS,
    language,
    collected,
    callbackRequested: truthy(collected.callback_requested),
    summary,
    transcript: transcriptOf(data, waId),
  };
}

/** `data.agent_id`, then the envelope, then metadata. Empty when the payload names nobody. */
export function agentIdOf(body: unknown): string {
  const event = asRecord(body);
  const data = asRecord(event?.data);
  const meta = asRecord(data?.metadata);
  const raw = data?.agent_id ?? event?.agent_id ?? meta?.agent_id;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function recordingRetainUntil(startedAt: Date, retentionDays: number | null): Date | null {
  if (retentionDays == null) return null;
  return new Date(startedAt.getTime() + retentionDays * 24 * 60 * 60 * 1000);
}
