import { describe, expect, it } from 'vitest';

import { formatPhone, languageLogText, preferredLanguage, toE164 } from './desk-contact';

describe('Easy Casa front desk contact', () => {
  it('formats an Italian mobile with spaces', () => {
    expect(toE164('393330000001')).toBe('+393330000001');
    expect(formatPhone('3330000001')).toBe('+39 333 000 0001');
  });

  it('prefers the desk edit, then callback language, then the call', () => {
    expect(preferredLanguage({ deskLanguage: 'ur', callbackLanguage: 'hi', callLanguage: 'it' })).toBe('ur');
    expect(preferredLanguage({ deskLanguage: '', callbackLanguage: 'ur', callLanguage: 'it' })).toBe('ur');
    expect(preferredLanguage({ deskLanguage: '', callbackLanguage: '', callLanguage: 'pa' })).toBe('pa');
    expect(preferredLanguage({ deskLanguage: '', callbackLanguage: '', callLanguage: '' })).toBe('');
  });

  it('logs a language edit without a number', () => {
    const line = languageLogText('ur');
    expect(line).toBe('Lingua aggiornata: ur');
    expect(/\d{6,}/.test(line)).toBe(false);
  });
});
