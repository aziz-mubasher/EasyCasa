/** Front Desk contact display. Numbers stay in the JSON body, never in a log line. */

const BLANK_LANG = new Set(['', 'other', 'unknown', 'und']);

export function usableLanguage(value: unknown): string {
  const code = String(value || '').trim().toLowerCase();
  if (!code || BLANK_LANG.has(code)) return '';
  return code.slice(0, 16);
}

export function toE164(phone: unknown): string {
  const raw = String(phone || '').trim();
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('3')) digits = `39${digits}`;
  if (digits.length < 8 || digits.length > 15) return '';
  return `+${digits}`;
}

export function formatPhone(phone: unknown): string {
  const e164 = toE164(phone);
  if (!e164) return '';
  const digits = e164.slice(1);
  if (digits.startsWith('39') && digits.length === 12) {
    const national = digits.slice(2);
    return `+39 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  }
  const ccLen = digits.startsWith('1') ? 1 : 2;
  const rest = digits.slice(ccLen);
  const groups = rest.match(/.{1,3}/g) || [];
  return `+${digits.slice(0, ccLen)} ${groups.join(' ')}`.trim();
}

export function preferredLanguage(input: {
  deskLanguage?: string | null;
  callbackLanguage?: string | null;
  callLanguage?: string | null;
}): string {
  return usableLanguage(input.deskLanguage) || usableLanguage(input.callbackLanguage) || usableLanguage(input.callLanguage);
}

export function languageLogText(code: unknown): string {
  const lang = usableLanguage(code);
  return lang ? `Lingua aggiornata: ${lang}` : 'Lingua aggiornata';
}
