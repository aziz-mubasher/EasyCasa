import { Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { callPermissionMessageBody, type CallPermissionLive } from './call-permission-templates';

export type WhatsAppSendResult =
  | { ok: true; messageId: string }
  | { ok: false; reason: 'not_configured' | 'not_on_whatsapp' | 'api_error'; message?: string };

export type WhatsAppTemplateSendInput = {
  phoneE164: string;
  templateName: string;
  languageCode?: string;
  /** Body text parameters in order. */
  bodyParams?: string[];
  /** Optional URL-button copy-code / dynamic suffix (OTP auth templates). */
  buttonUrlParam?: string;
};

/**
 * Meta WhatsApp Cloud API client — single send path for OTP + future utility templates.
 * Credentials from env; DEMO_MODE forces not configured.
 */
@Injectable()
export class WhatsAppCloudClient {
  private readonly log = new Logger(WhatsAppCloudClient.name);

  constructor(@InjectConfig() private readonly config: ApiConfig) {}

  get configured(): boolean {
    if (this.config.DEMO_MODE) return false;
    return Boolean(this.config.WHATSAPP_TOKEN && this.config.WHATSAPP_PHONE_NUMBER_ID);
  }

  get otpConfigured(): boolean {
    return this.configured && Boolean(this.config.WHATSAPP_OTP_TEMPLATE);
  }

  async sendAuthenticationOtp(phoneE164: string, code: string): Promise<WhatsAppSendResult> {
    if (!this.otpConfigured) return { ok: false, reason: 'not_configured' };
    return this.sendTemplate({
      phoneE164,
      templateName: this.config.WHATSAPP_OTP_TEMPLATE,
      languageCode: this.config.WHATSAPP_OTP_TEMPLATE_LANG,
      bodyParams: [code],
      buttonUrlParam: code,
    });
  }

  async sendTemplate(input: WhatsAppTemplateSendInput): Promise<WhatsAppSendResult> {
    if (!this.configured) return { ok: false, reason: 'not_configured' };
    if (!input.templateName.trim()) return { ok: false, reason: 'not_configured' };

    const to = input.phoneE164.replace(/^\+/, '');
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${this.config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const components: Record<string, unknown>[] = [];
    if (input.bodyParams?.length) {
      components.push({
        type: 'body',
        parameters: input.bodyParams.map((text) => ({ type: 'text', text })),
      });
    }
    if (input.buttonUrlParam != null) {
      components.push({
        type: 'button',
        sub_type: 'url',
        index: '0',
        parameters: [{ type: 'text', text: input.buttonUrlParam }],
      });
    }

    const body = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: input.templateName,
        language: { code: input.languageCode ?? 'it' },
        ...(components.length ? { components } : {}),
      },
    };

    return this.postMessages(url, body);
  }

  /**
   * Call-permission utility template on the live Easy Casa number.
   * ElevenLabs outbound cannot send this: the server key has no convai_write,
   * and the template lives on phone id 1448737268325965, not the Nest sender.
   */
  async sendCallPermissionTemplate(input: {
    phoneE164: string;
    templateName: string;
    languageCode: string;
  }): Promise<WhatsAppSendResult> {
    if (this.config.DEMO_MODE || !this.config.WHATSAPP_TOKEN.trim()) {
      return { ok: false, reason: 'not_configured' };
    }
    const phoneNumberId = this.config.WHATSAPP_LIVE_PHONE_NUMBER_ID.trim();
    if (!phoneNumberId || !input.templateName.trim()) return { ok: false, reason: 'not_configured' };
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${phoneNumberId}/messages`;
    return this.postMessages(url, callPermissionMessageBody(input));
  }

  /** Current Allow state for one WhatsApp user on the live Easy Casa number. Null if Meta cannot be read. */
  async readCallPermissions(phoneE164: string): Promise<CallPermissionLive | null> {
    if (this.config.DEMO_MODE || !this.config.WHATSAPP_TOKEN.trim()) return null;
    const phoneNumberId = this.config.WHATSAPP_LIVE_PHONE_NUMBER_ID.trim();
    const user = phoneE164.replace(/^\+/, '');
    if (!phoneNumberId || !user) return null;
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${phoneNumberId}/call_permissions?user_wa_id=${encodeURIComponent(user)}`;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this.config.WHATSAPP_TOKEN}` } });
      if (!res.ok) return null;
      return (await res.json()) as CallPermissionLive;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.warn(`WhatsApp call permission read failed: ${message}`);
      return null;
    }
  }

  /**
   * Voice note by link. Graph v21.0 audio messages accept `voice: true`
   * (https://developers.facebook.com/docs/whatsapp/cloud-api/messages/audio-messages).
   * OGG/Opus mono is what WhatsApp shows inline. Media ids are not cached.
   */
  async sendVoiceNote(phoneE164: string, link: string): Promise<WhatsAppSendResult> {
    if (!this.configured || !link.trim()) return { ok: false, reason: 'not_configured' };
    return this.postMessages(this.messagesUrl(), {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'audio',
      audio: { link, voice: true },
    });
  }

  /**
   * Upload one OGG voice note. Graph v21.0 `POST /{phone-number-id}/media`.
   * The buffer is not stored. Media ids are not cached.
   * https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media#upload-media
   */
  async uploadVoiceMedia(
    phoneNumberId: string,
    ogg: Buffer,
  ): Promise<{ ok: true; mediaId: string } | { ok: false; reason: string }> {
    const from = phoneNumberId.trim();
    if (this.config.DEMO_MODE || !this.config.WHATSAPP_TOKEN.trim() || !from || ogg.length === 0) {
      return { ok: false, reason: 'not_configured' };
    }
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', 'audio/ogg');
    form.set('file', new Blob([new Uint8Array(ogg)], { type: 'audio/ogg' }), 'reply.ogg');
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${from}/media`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.WHATSAPP_TOKEN}` },
        body: form,
      });
      const json = (await res.json().catch(() => null)) as { id?: string } | null;
      if (!res.ok || !json?.id) return { ok: false, reason: 'upload_failed' };
      return { ok: true, mediaId: json.id };
    } catch {
      return { ok: false, reason: 'upload_failed' };
    }
  }

  /** Send an uploaded voice note by media id. `voice: true` is the inline play icon. */
  async sendVoiceNoteById(phoneNumberId: string, phoneE164: string, mediaId: string): Promise<WhatsAppSendResult> {
    const from = phoneNumberId.trim();
    if (!from || !mediaId.trim()) return { ok: false, reason: 'not_configured' };
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${from}/messages`;
    return this.postMessages(url, {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'audio',
      audio: { id: mediaId, voice: true },
    });
  }

  async sendVoiceNoteFrom(phoneNumberId: string, phoneE164: string, link: string): Promise<WhatsAppSendResult> {
    const from = phoneNumberId.trim();
    if (!from || !link.trim()) return { ok: false, reason: 'not_configured' };
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${from}/messages`;
    return this.postMessages(url, {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'audio',
      audio: { link, voice: true },
    });
  }

  /** Free-form text inside an open customer-service window (EC-17). No template. */
  async sendText(phoneE164: string, text: string): Promise<WhatsAppSendResult> {
    return this.sendTextFrom(this.config.WHATSAPP_PHONE_NUMBER_ID, phoneE164, text);
  }

  /** Same as sendText, but from an explicit phone number id (the live 6605 line). */
  async sendTextFrom(phoneNumberId: string, phoneE164: string, text: string): Promise<WhatsAppSendResult> {
    const from = phoneNumberId.trim();
    if (this.config.DEMO_MODE || !this.config.WHATSAPP_TOKEN.trim() || !from) {
      return { ok: false, reason: 'not_configured' };
    }
    const bodyText = text.trim();
    if (!bodyText) return { ok: false, reason: 'not_configured' };

    const to = phoneE164.replace(/^\+/, '');
    const url = `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${from}/messages`;
    return this.postMessages(url, {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: bodyText },
    });
  }

  /** Interactive reply buttons (max 3). Session window only. */
  async sendInteractiveButtons(
    phoneE164: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
  ): Promise<WhatsAppSendResult> {
    if (!this.configured) return { ok: false, reason: 'not_configured' };
    const text = bodyText.trim();
    if (!text || buttons.length === 0) return { ok: false, reason: 'not_configured' };
    return this.postMessages(this.messagesUrl(), {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text },
        action: {
          buttons: buttons.slice(0, 3).map((b) => ({
            type: 'reply',
            reply: { id: b.id, title: b.title.slice(0, 20) },
          })),
        },
      },
    });
  }

  /** Interactive list (language picker). Session window only. */
  async sendInteractiveList(
    phoneE164: string,
    bodyText: string,
    buttonLabel: string,
    rows: Array<{ id: string; title: string; description?: string }>,
  ): Promise<WhatsAppSendResult> {
    if (!this.configured) return { ok: false, reason: 'not_configured' };
    const text = bodyText.trim();
    if (!text || rows.length === 0) return { ok: false, reason: 'not_configured' };
    return this.postMessages(this.messagesUrl(), {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text },
        action: {
          button: buttonLabel.slice(0, 20),
          sections: [
            {
              title: buttonLabel.slice(0, 24),
              rows: rows.slice(0, 10).map((r) => ({
                id: r.id,
                title: r.title.slice(0, 24),
                ...(r.description ? { description: r.description.slice(0, 72) } : {}),
              })),
            },
          ],
        },
      },
    });
  }

  /** CTA URL button (session). Used for "open listings" — not a template. */
  async sendCtaUrl(
    phoneE164: string,
    bodyText: string,
    displayText: string,
    url: string,
  ): Promise<WhatsAppSendResult> {
    if (!this.configured) return { ok: false, reason: 'not_configured' };
    const text = bodyText.trim();
    if (!text || !url.trim()) return { ok: false, reason: 'not_configured' };
    return this.postMessages(this.messagesUrl(), {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        body: { text },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: displayText.slice(0, 20),
            url: url.trim(),
          },
        },
      },
    });
  }

  private templateCache: {
    at: number;
    byName: Map<string, { language: string; status: string }[]>;
  } | null = null;

  /**
   * Language rows for one template name.
   * Reads WHATSAPP_WABA_ID first. If that node rejects message_templates,
   * reads the WABA attached to the phone number that actually sends.
   * Null means the list could not be read.
   */
  async templateLanguageStatuses(name: string): Promise<{ language: string; status: string }[] | null> {
    if (this.config.DEMO_MODE || !this.config.WHATSAPP_TOKEN) return null;
    const fresh = this.templateCache && Date.now() - this.templateCache.at < 5 * 60 * 1000;
    if (fresh && this.templateCache) return this.templateCache.byName.get(name) ?? [];
    const accountIds = await this.templateAccountIds();
    const byName = new Map<string, { language: string; status: string }[]>();
    let read = false;
    for (const accountId of accountIds) {
      const rows = await this.listMessageTemplates(accountId);
      if (!rows) continue;
      read = true;
      for (const row of rows) {
        const list = byName.get(row.name) ?? [];
        list.push({ language: row.language, status: row.status });
        byName.set(row.name, list);
      }
    }
    if (!read) return null;
    this.templateCache = { at: Date.now(), byName };
    return byName.get(name) ?? [];
  }

  private graph(path: string): string {
    return `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${path}`;
  }

  private async templateAccountIds(): Promise<string[]> {
    const configured = this.config.WHATSAPP_WABA_ID.trim();
    const ids = configured ? [configured] : [];
    if (!configured) return ids;
    const probe = await this.graphGet(`${configured}/message_templates?limit=1&fields=name`);
    const code = probe && typeof probe === 'object' && 'error' in probe
      ? (probe.error as { code?: number } | undefined)?.code
      : undefined;
    if (code !== 100) return ids;
    const phoneId = this.config.WHATSAPP_PHONE_NUMBER_ID;
    if (!phoneId) return ids;
    const health = await this.graphGet(`${phoneId}?fields=health_status`);
    const entities = (health as { health_status?: { entities?: { entity_type?: string; id?: string }[] } } | null)
      ?.health_status?.entities ?? [];
    const waba = entities.find((entity) => entity.entity_type === 'WABA' && entity.id);
    if (waba?.id && waba.id !== configured) {
      this.log.warn('configured WhatsApp account rejected message_templates; reading the phone account');
      ids.push(waba.id);
    }
    return ids;
  }

  private async listMessageTemplates(
    accountId: string,
  ): Promise<{ name: string; language: string; status: string }[] | null> {
    const rows: { name: string; language: string; status: string }[] = [];
    let path: string | null = `${accountId}/message_templates?limit=100&fields=name,status,language`;
    while (path) {
      const json = await this.graphGet(path);
      if (!json || typeof json !== 'object' || 'error' in json) return rows.length ? rows : null;
      const page = json as {
        data?: { name?: string; status?: string; language?: string }[];
        paging?: { next?: string };
      };
      for (const row of page.data ?? []) {
        if (row.name && row.language && row.status) {
          rows.push({ name: row.name, language: row.language, status: row.status });
        }
      }
      path = page.paging?.next ?? null;
    }
    return rows;
  }

  private async graphGet(path: string): Promise<unknown> {
    try {
      const url = path.startsWith('http') ? path : this.graph(path);
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this.config.WHATSAPP_TOKEN}` } });
      return await res.json().catch(() => null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.warn(`WhatsApp template status failed: ${message}`);
      return null;
    }
  }

  private messagesUrl(): string {
    return `https://graph.facebook.com/${this.config.WHATSAPP_GRAPH_VERSION}/${this.config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  }

  private async postMessages(
    url: string,
    body: Record<string, unknown>,
  ): Promise<WhatsAppSendResult> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as {
        messages?: { id: string }[];
        error?: { message?: string; code?: number };
      } | null;
      if (!res.ok) {
        const msg = json?.error?.message ?? `HTTP ${res.status}`;
        this.log.warn(`WhatsApp send failed: ${msg}`);
        if (json?.error?.code === 131026) {
          return { ok: false, reason: 'not_on_whatsapp', message: msg };
        }
        return { ok: false, reason: 'api_error', message: msg };
      }
      const messageId = json?.messages?.[0]?.id ?? 'unknown';
      return { ok: true, messageId };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.warn(`WhatsApp network error: ${message}`);
      return { ok: false, reason: 'api_error', message };
    }
  }

  /** Meta webhook X-Hub-Signature-256 check (sha256=hex). Empty secret → reject. */
  verifySignature(rawBody: Buffer, signatureHeader: string | undefined): boolean {
    const secret = this.config.WHATSAPP_APP_SECRET;
    if (!secret || !signatureHeader?.startsWith('sha256=')) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const got = signatureHeader.slice('sha256='.length);
    try {
      const a = Buffer.from(expected, 'hex');
      const b = Buffer.from(got, 'hex');
      return a.length === b.length && timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }
}
