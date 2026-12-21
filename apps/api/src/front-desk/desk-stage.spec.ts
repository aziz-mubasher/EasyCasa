import { describe, expect, it } from 'vitest';

import { frontDeskVisible, isExitStage, isFrontDeskStage, mapEasyCasaContact } from './desk-stage';

describe('Easy Casa Front Desk mapping', () => {
  it('maps a Legenda report to won', () => {
    expect(mapEasyCasaContact({ legendaReport: true, consultBooked: true }).deskWonType).toBe('legenda_report');
  });

  it('maps a booked consult to won when the flag is passed', async () => {
    const { consultBooked } = await import('./desk-stage');
    expect(consultBooked(true)).toBe(true);
    expect(consultBooked(false)).toBe(false);
    expect(mapEasyCasaContact({ consultBooked: consultBooked(true) }).deskWonType).toBe('consult_booked');
  });

  it('maps an open callback to callback_booked', () => {
    expect(mapEasyCasaContact({ callbackStatuses: ['requested'] }).deskStage).toBe('callback_booked');
  });

  it('maps a completed callback to human_spoke', () => {
    expect(mapEasyCasaContact({ callbackStatuses: ['done'] }).deskStage).toBe('human_spoke');
  });

  it('maps recent activity to new', () => {
    expect(mapEasyCasaContact({ updatedAt: new Date() }).deskStage).toBe('new');
  });

  it('hides a contact with no activity for more than 90 days', () => {
    const old = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const mapped = mapEasyCasaContact({ updatedAt: old, createdAt: old });
    expect(mapped.hidden).toBe(true);
    expect(mapped.deskStage).toBe('');
  });

  it('treats won, lost and handed_off as exits', () => {
    expect(isExitStage('handed_off')).toBe(true);
    expect(isFrontDeskStage('qualified')).toBe(true);
    expect(isFrontDeskStage('handed_off')).toBe(false);
    expect(frontDeskVisible('qualified', false)).toBe(true);
    expect(frontDeskVisible('won', false)).toBe(false);
    expect(frontDeskVisible('lost', false)).toBe(false);
    expect(frontDeskVisible('handed_off', false)).toBe(false);
    expect(frontDeskVisible('', true)).toBe(false);
  });
});
