import { scrubAnswer } from '../intake/scrub';

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const RGE = /\bR\.?\s*G\.?\s*E\.?\s*\d{1,6}\s*\/\s*\d{2,4}\b/gi;
const LOTTO = /\b(?:lotto|lot)\s+\d{1,4}[A-Z]?\b/gi;
const COURT = /\b(?:Tribunale|Corte d['’]?\s*Appello|Giudice dell['’]?\s*esecuzione)\s+di\s+[\p{L}'’.\- ]{2,40}/giu;
const STREET = /\b(?:via|viale|piazza|corso|largo|vicolo|street|road|calle|avenue)\s+[\p{L}\d'’.\- ]{2,48}/giu;
const PHONE = /(?:\+|00)?\d[\d\s().-]{6,}\d/g;

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

function scrubPhones(input: string, senderWaId: string | null): string {
  return input.replace(PHONE, (raw) => {
    const found = digits(raw);
    if (found.length < 8) return raw;
    if (senderWaId && (found === senderWaId || found.endsWith(senderWaId) || senderWaId.endsWith(found))) {
      return raw;
    }
    return '[removed]';
  });
}

/** Scrub a transcript before it is written. Reuses scrubAnswer for tax codes, IBANs, cards and ID shapes. */
export function scrubTranscript(input: string, maxChars: number, senderWaId: string | null = null): string {
  const extra = scrubPhones(input, senderWaId)
    .replace(EMAIL, '[removed]')
    .replace(RGE, '[removed]')
    .replace(LOTTO, '[removed]')
    .replace(COURT, '[removed]')
    .replace(STREET, '[removed]');
  return scrubAnswer(extra, maxChars);
}

const DOCUMENT_MARK = /perizia|ordinanza|avviso di vendita|tribunale|fascicolo|estratto conto|bank statement|carta d['’]identit|passaporto|\bpassport\b|codice fiscale|identity card|esecuzione forzata|\biban\b/i;

/** A voice note that reads a file out loud is a document in another form. A short mention is not. */
export function looksLikeReadDocument(raw: string): boolean {
  const text = raw.trim();
  if (text.length < 180) return false;
  if (!DOCUMENT_MARK.test(text)) return false;
  const scrubbed = scrubTranscript(text, 8000, null);
  return scrubbed.includes('[removed]') || text.length > 400;
}
