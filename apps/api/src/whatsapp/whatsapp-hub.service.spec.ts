import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { parseWaOperatorLocale } from '@easycasa/shared';

import { WhatsAppHubService } from './whatsapp-hub.service';

describe('WhatsAppHubService.templatesCatalog', () => {
  it('lists auth + utility names without secrets', () => {
    const hub = new WhatsAppHubService(
      { select: vi.fn() } as never,
      { configured: true } as never,
      { configured: false, model: 'claude-sonnet-4-5' } as never,
      { measurementSummary: vi.fn() } as never,
      {
        WHATSAPP_OTP_TEMPLATE: 'easycasa_otp',
        WHATSAPP_OTP_TEMPLATE_LANG: 'it',
        WHATSAPP_VIEWING_REMINDER_24H_TEMPLATE: 'easycasa_viewing_reminder_24h',
        WHATSAPP_VIEWING_REMINDER_2H_TEMPLATE: '',
        WHATSAPP_VIEWING_REQUESTED_TEMPLATE: 'easycasa_viewing_requested',
        WHATSAPP_VIEWING_CONFIRMED_TEMPLATE: '',
        WHATSAPP_VIEWING_CANCELLED_TEMPLATE: '',
        WHATSAPP_ENQUIRY_RECEIVED_TEMPLATE: '',
      } as never,
    );
    const catalog = hub.templatesCatalog();
    expect(catalog.marketingTemplates).toBe(false);
    expect(catalog.items.find((i) => i.key === 'otp')?.kind).toBe('authentication');
    expect(catalog.items.find((i) => i.key === 'viewing_reminder_24h')?.configured).toBe(true);
    expect(catalog.items.find((i) => i.key === 'viewing_reminder_2h')?.configured).toBe(false);
    expect(JSON.stringify(catalog)).not.toMatch(/WHATSAPP_TOKEN|app-secret|sk_/);
  });
});

describe('WhatsAppHubService.createCanned locales', () => {
  function hubWith(inserted: Array<{ title: string; body: string; locale: string }>) {
    return new WhatsAppHubService(
      {
        insert: () => ({
          values: (row: { title: string; body: string; locale: string }) => {
            inserted.push(row);
            return {
              returning: async () => [
                {
                  id: '1',
                  title: row.title,
                  body: row.body,
                  locale: row.locale,
                  createdAt: new Date('2026-09-04T00:00:00Z'),
                  updatedAt: new Date('2026-09-04T00:00:00Z'),
                },
              ],
            };
          },
        }),
      } as never,
      { configured: true } as never,
      { configured: false, model: 'claude-sonnet-4-5' } as never,
      { measurementSummary: vi.fn() } as never,
      {} as never,
    );
  }

  it('keeps ur and hi (does not collapse them to it)', async () => {
    const inserted: Array<{ title: string; body: string; locale: string }> = [];
    const hub = hubWith(inserted);
    await hub.createCanned({ title: 'Hours', body: '…', locale: 'ur' });
    await hub.createCanned({ title: 'Hours', body: '…', locale: 'hi' });
    expect(inserted.map((r) => r.locale)).toEqual(['ur', 'hi']);
    expect(parseWaOperatorLocale('ur')).toBe('ur');
    expect(parseWaOperatorLocale('hi')).toBe('hi');
  });

  it('keeps the twelve call-ai locales and internal line breaks', async () => {
    const inserted: Array<{ title: string; body: string; locale: string }> = [];
    const hub = hubWith(inserted);
    const body = 'line one\nhttps://wa.me/call/393793306605?biz_payload=ec_call_fr\nline three\nEasy Casa Italia · Easy Legenda';
    await hub.createCanned({ title: '/call-ai — Français', body: `\n${body}\n`, locale: 'fr' });
    await hub.createCanned({ title: '/call-ai — Punjabi (Pak)', body, locale: 'pnb' });
    await hub.createCanned({ title: '/call-ai — Russian', body, locale: 'ru' });
    expect(inserted.map((r) => r.locale)).toEqual(['fr', 'pnb', 'ru']);
    expect(inserted[0]?.body).toBe(body);
    await expect(hub.createCanned({ title: 'x', body: 'y', locale: 'de' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
