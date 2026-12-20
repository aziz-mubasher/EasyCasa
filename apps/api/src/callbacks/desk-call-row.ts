import { EASY_CASA_VOICE_E164 } from './ids';

export const EASY_CASA_PHONE_E164 = '+390308995528';

const DESK_NUMBERS = new Set([digits(EASY_CASA_VOICE_E164), digits(EASY_CASA_PHONE_E164)]);

function digits(value: string): string {
  return String(value || '').replace(/\D/g, '');
}

export function e164(value: string): string {
  const only = digits(value);
  return only ? `+${only}` : '';
}

/** Channel comes from the number that was called, never from the caller. */
export function callChannel(calledNumber: string): 'whatsapp' | 'phone' | 'unknown' {
  const only = digits(calledNumber);
  if (only === digits(EASY_CASA_PHONE_E164)) return 'phone';
  if (only === digits(EASY_CASA_VOICE_E164)) return 'whatsapp';
  return 'unknown';
}

export function deskCallRow(item: {
  id: string;
  startedAt: string;
  language: string;
  durationSeconds: number;
  outcome: string;
  calledNumber: string;
  summaryTitle?: string;
  persona?: string;
}) {
  const numberCalled = e164(item.calledNumber);
  const ours = DESK_NUMBERS.has(digits(numberCalled));
  return {
    id: item.id,
    startedAt: item.startedAt,
    language: item.language,
    durationSeconds: item.durationSeconds,
    outcome: item.outcome,
    recordingStatus: 'none',
    kind: 'ai',
    channel: ours ? callChannel(numberCalled) : 'unknown',
    numberCalled: ours ? numberCalled : '',
    summaryTitle: String(item.summaryTitle || ''),
    persona: String(item.persona || ''),
  };
}
