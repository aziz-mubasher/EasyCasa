import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  WA_AI_LOCALES,
  WA_CALL_AI_BRAND_LINE,
  WA_CALL_AI_CANNED,
  WA_CALL_AI_NON_LATIN_LOCALES,
  WA_CANNED_LOCALES,
  WA_REPLY_DOCK_LOCALES,
  waCallAiLink,
  waCannedTextDirection,
  waReplyDockTextDirection,
} from '@easycasa/shared';

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const SQL = readFileSync(path.join(repoDir, 'migration/sql/0084_ec_call_ai_canned.sql'), 'utf8');
const DOCK = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'WhatsAppOperatorDock.tsx'),
  'utf8',
);
const CHANNEL = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'WhatsAppChannel.tsx'),
  'utf8',
);

const AGENT_NAMES = [
  'Giulia',
  'Blessing',
  'María',
  'Aminata',
  'Aima',
  'Priya',
  'Noor',
  'Fatima',
  'Nusrat',
  'Elena',
  'Oksana',
];

describe('EC call-AI canned replies', () => {
  it('has one four-line message per language, with the call link on its own line', () => {
    expect(WA_CALL_AI_CANNED.map((row) => row.locale)).toEqual([...WA_CANNED_LOCALES]);
    for (const row of WA_CALL_AI_CANNED) {
      const lines = row.body.split('\n');
      expect(lines).toHaveLength(4);
      expect(lines[0]?.startsWith('📞 ')).toBe(true);
      expect(row.body.match(/📞/g)).toEqual(['📞']);
      expect(lines[1]).toBe(waCallAiLink(row.locale));
      expect(lines[1]).toBe(`https://wa.me/call/393793306605?biz_payload=ec_call_${row.locale}`);
      expect(lines[3]).toBe(WA_CALL_AI_BRAND_LINE);
      expect(row.title).toBe(`/call-ai — ${row.title.split(' — ')[1]}`);
      expect(row.title.length).toBeLessThanOrEqual(80);
      expect(row.body).not.toMatch(/sanabilit|proposta|caparra|provvigione|Giulia|\bTeam\b/i);
      expect(SQL).toContain(row.title);
      expect(SQL).toContain(row.body);
    }
    expect(SQL).not.toMatch(/DELETE FROM wa_canned_replies/i);
    expect(SQL).not.toMatch(/UPDATE wa_canned_replies/i);
  });

  it('keeps Latin words out of non-Latin sentences', () => {
    for (const locale of WA_CALL_AI_NON_LATIN_LOCALES) {
      const row = WA_CALL_AI_CANNED.find((item) => item.locale === locale);
      expect(row).toBeTruthy();
      const [intro, , note] = row!.body.split('\n');
      expect(intro).not.toMatch(/[A-Za-z]/);
      expect(note).not.toMatch(/[A-Za-z]/);
    }
  });

  it('names no person on the Italian front desk', () => {
    const it = WA_CALL_AI_CANNED.find((row) => row.locale === 'it');
    expect(it?.body).toContain('assistente virtuale AI');
    for (const name of AGENT_NAMES) expect(it?.body).not.toContain(name);
  });

  it('marks Urdu, Arabic, and Shahmukhi as right-to-left', () => {
    expect(waCannedTextDirection('ur')).toBe('rtl');
    expect(waCannedTextDirection('ar')).toBe('rtl');
    expect(waCannedTextDirection('pnb')).toBe('rtl');
    expect(waCannedTextDirection('pa')).toBe('ltr');
    expect(waReplyDockTextDirection('pnb')).toBe('rtl');
    expect(waReplyDockTextDirection('de')).toBe('ltr');
  });

  it('shows a saved chip by exact locale, including languages outside the five desk chips', () => {
    for (const locale of WA_AI_LOCALES) {
      expect(WA_REPLY_DOCK_LOCALES).toContain(locale);
    }
    for (const locale of WA_CANNED_LOCALES) {
      expect(WA_REPLY_DOCK_LOCALES).toContain(locale);
    }
    expect(DOCK).toContain('c.locale === locale');
    expect(DOCK).not.toContain('parseWaOperatorLocale');
    expect(CHANNEL).toContain('ecwa-hub__canned-body');
    expect(CHANNEL).toContain('waCannedTextDirection');
    expect(CHANNEL).toContain('WA_CANNED_LOCALES.map');
  });
});
