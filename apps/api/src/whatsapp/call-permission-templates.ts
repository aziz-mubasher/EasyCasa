/**
 * Easy Casa Italia call-permission utility templates.
 * Same Meta shape as Banks4All `b4a_call_permission_*`: UTILITY body plus
 * CALL_PERMISSION_REQUEST. Meta draws Allow / Don't allow. No body variables.
 * Shahmukhi has no WhatsApp template language and is not included.
 */
import pack from './ec-call-permission.json';

export const EC_CALL_PERMISSION_WABA = '1139868405295155';

export const CALL_PERMISSION_BODIES: Readonly<Record<string, string>> = Object.freeze(pack.bodies);

export function callPermissionName(): string {
  return pack.name;
}

export function callPermissionTemplate(locale: string): {
  locale: string;
  name: string;
  language: string;
  body: string;
} | null {
  const code = locale.trim().toLowerCase();
  const body = CALL_PERMISSION_BODIES[code];
  if (!body) return null;
  return { locale: code, name: callPermissionName(), language: code, body };
}

export function callPermissionCatalog() {
  return Object.keys(CALL_PERMISSION_BODIES).map((locale) => {
    const row = callPermissionTemplate(locale);
    if (!row) throw new Error(`missing call permission locale ${locale}`);
    return row;
  });
}

/** Payload Meta accepts on POST /{waba}/message_templates. */
export function callPermissionCreatePayload(locale: string): {
  name: string;
  language: string;
  category: 'UTILITY';
  components: Array<Record<string, unknown>>;
} | null {
  const row = callPermissionTemplate(locale);
  if (!row) return null;
  return {
    name: row.name,
    language: row.language,
    category: 'UTILITY',
    components: [
      { type: 'BODY', text: row.body },
      { type: 'CALL_PERMISSION_REQUEST' },
    ],
  };
}

export const CALL_PERMISSION_ALREADY_ALLOWED =
  'This number already allows WhatsApp calls. No new Allow card is needed.';

export const CALL_PERMISSION_RATE_LIMITED =
  'WhatsApp will not send another Allow card to this number for 24 hours. A connected call resets that limit.';

export type CallPermissionLive = {
  permission?: { status?: string };
  actions?: Array<{ action_name?: string; can_perform_action?: boolean }>;
};

/** Skip a second Allow card when the person can already be called, or Meta's daily cap is used. */
export function callPermissionSendDecision(
  live: CallPermissionLive | null | undefined,
): 'send' | 'already-allowed' | 'rate-limited' {
  if (!live) return 'send';
  const status = String(live.permission?.status || '').toLowerCase();
  const start = (live.actions || []).find((action) => action.action_name === 'start_call');
  if ((status === 'permanent' || status === 'temporary') && start?.can_perform_action !== false) {
    return 'already-allowed';
  }
  const ask = (live.actions || []).find((action) => action.action_name === 'send_call_permission_request');
  if (ask?.can_perform_action === false) return 'rate-limited';
  return 'send';
}

export function callPermissionFailureMessage(graphMessage: string | undefined, reason: string): string {
  const text = graphMessage || reason;
  if (/138009|limit reached for call permission/i.test(text)) return CALL_PERMISSION_RATE_LIMITED;
  return `whatsapp template failed (${text})`;
}

/**
 * Graph /messages body. Allow / Don't allow are already on the approved
 * template. A send-time `call_permission_request` component is rejected.
 */
export function callPermissionMessageBody(input: {
  phoneE164: string;
  templateName: string;
  languageCode: string;
}): {
  messaging_product: 'whatsapp';
  to: string;
  type: 'template';
  template: { name: string; language: { code: string } };
} {
  return {
    messaging_product: 'whatsapp',
    to: input.phoneE164.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: input.templateName,
      language: { code: input.languageCode },
    },
  };
}
