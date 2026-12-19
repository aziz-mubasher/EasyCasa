import { toWaId } from '../whatsapp/phone';

export type DeskPhone = { e164: string; waId: string; digits: string };

/**
 * Front Desk identity at the Easy Casa boundary.
 * Sportello / desk speak E.164 (`+39…`). WhatsApp stores `wa_id` digits with no `+`.
 * A bare `39…` string is treated as wa_id, not as a local number for `toWaId`.
 */
export function deskPhone(input: string | null | undefined): DeskPhone | null {
  if (input == null) return null;
  const trimmed = String(input).trim();
  if (!trimmed) return null;
  const digitsOnly = trimmed.replace(/\D/g, '');
  let waId: string | null = null;
  if (!trimmed.startsWith('+') && !trimmed.startsWith('00') && /^39\d{7,13}$/.test(digitsOnly)) {
    waId = digitsOnly;
  } else {
    waId = toWaId(trimmed);
  }
  if (!waId) return null;
  return { e164: `+${waId}`, waId, digits: waId };
}

export function maskDeskPhone(e164: string | null | undefined): string {
  const digits = String(e164 || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  const last4 = digits.slice(-4);
  if (digits.startsWith('39') && digits.length >= 6) {
    return `+39 ••• ••• ${last4}`;
  }
  return `••• ${last4}`;
}

export function crmLocaleForDesk(language: string | null | undefined): 'it' | 'en' | 'es' {
  if (language === 'en' || language === 'es' || language === 'it') return language;
  return 'it';
}
