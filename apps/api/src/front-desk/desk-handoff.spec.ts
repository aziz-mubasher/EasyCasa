import { describe, expect, it } from 'vitest';

import { automaticStageLocked, missingHandoff, noteProblem } from './desk-handoff';

describe('Easy Casa hand-off rules', () => {
  it('lists missing items and refuses a new lead', () => {
    expect(missingHandoff({ deskStage: 'new' }, { note: '' })).toEqual([
      'stage',
      'language',
      'topic',
      'owner',
      'note-required',
    ]);
  });

  it('accepts a complete hand-off', () => {
    expect(missingHandoff(
      { deskStage: 'qualified', deskLanguage: 'it', deskTopic: 'consult' },
      { handed_to: 'admin-1', note: 'Wants the consult checklist.' },
    )).toEqual([]);
  });

  it('rejects a buyer and seller link in the note', () => {
    expect(noteProblem('buyer asked the seller for keys')).toBe('note-links-buyer-seller');
  });

  it('locks automatic changes on exits', () => {
    expect(automaticStageLocked('handed_off')).toBe(true);
    expect(automaticStageLocked('won')).toBe(true);
    expect(automaticStageLocked('lost')).toBe(true);
  });
});
