import { FRONT_DESK_STAGES, isExitStage } from './desk-stage';

export const EASY_TOPICS = ['Legenda report', 'consult', 'buyer', 'seller'] as const;

export function stageAtLeastQualified(stage: string): boolean {
  return (FRONT_DESK_STAGES as readonly string[]).indexOf(stage) >= FRONT_DESK_STAGES.indexOf('qualified');
}

export function noteProblem(note: string): string {
  const text = String(note || '').trim();
  if (!text) return 'note-required';
  if (text.length > 500) return 'note-too-long';
  if (/\d{6,}/.test(text)) return 'note-has-number';
  if (/band_max|credit score|crif/i.test(text)) return 'note-has-credit';
  const lower = text.toLowerCase();
  if ((lower.includes('buyer') || lower.includes('acquirente')) && (lower.includes('seller') || lower.includes('venditore'))) {
    return 'note-links-buyer-seller';
  }
  return '';
}

export function missingHandoff(
  contact: { deskStage?: string | null; deskLanguage?: string | null; deskTopic?: string | null },
  body: { handed_to?: unknown; note?: unknown; desk_language?: unknown; desk_topic?: unknown },
): string[] {
  const missing: string[] = [];
  if (!stageAtLeastQualified(String(contact.deskStage || ''))) missing.push('stage');
  if (!String(contact.deskLanguage || body.desk_language || '').trim()) missing.push('language');
  const topic = String(contact.deskTopic || body.desk_topic || '').trim();
  if (!topic || !(EASY_TOPICS as readonly string[]).includes(topic)) missing.push('topic');
  if (!String(body.handed_to || '').trim()) missing.push('owner');
  const noteIssue = noteProblem(String(body.note || ''));
  if (noteIssue) missing.push(noteIssue);
  return missing;
}

export function handoffNoteText(note: string, topic: string, language: string): string {
  return [note.trim(), 'Line: Easy Casa', `Topic: ${topic}`, `Language: ${language}`].join('\n');
}

export function automaticStageLocked(stage: string): boolean {
  return isExitStage(stage);
}
