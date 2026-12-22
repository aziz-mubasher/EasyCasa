/** Read-only ElevenLabs WhatsApp chats for the Easy Casa agent. Numbers stay in memory. */

import type { ApiConfig } from '../config';
import { conversationPhone, digits } from './desk-conversation-rules';
import { chatLastAt } from './desk-live-rules';

const LIST_TTL_MS = 60 * 1000;

type ChatSummary = {
  conversation_id: string;
  phone: string;
  at: string;
  message_count: number;
  language: string;
  summary: string;
};

let listCache: { at: number; rows: ChatSummary[] } | null = null;

export function clearChatCache() {
  listCache = null;
}

function agentId(config: ApiConfig): string {
  return String(config.WHATSAPP_LIVE_AGENT_ID || 'agent_4101m7mysnsyfv7v1bwh9gjp0r7b').trim();
}

async function elevenGet(config: ApiConfig, path: string): Promise<Record<string, unknown> | null> {
  const key = String(config.ELEVENLABS_API_KEY || '').trim();
  const base = String(config.ELEVENLABS_API_BASE_URL || 'https://api.elevenlabs.io').replace(/\/$/, '');
  if (!key) return null;
  const res = await fetch(`${base}${path}`, { headers: { 'xi-api-key': key } });
  if (!res.ok) return null;
  return res.json().catch(() => null) as Promise<Record<string, unknown> | null>;
}

export async function listWhatsappChats(config: ApiConfig, now = Date.now()): Promise<ChatSummary[]> {
  if (listCache && now - listCache.at < LIST_TTL_MS) return listCache.rows;
  const agent = agentId(config);
  if (!agent) return [];
  const query = new URLSearchParams({
    agent_id: agent,
    conversation_initiation_source: 'whatsapp',
    text_only: 'true',
    page_size: '100',
    summary_mode: 'exclude',
  });
  const data = await elevenGet(config, `/v1/convai/conversations?${query.toString()}`);
  const raw = Array.isArray(data?.conversations) ? data!.conversations as Array<Record<string, unknown>> : [];
  const rows = raw.map((row) => {
    const start = Number(row.start_time_unix_secs || 0);
    const duration = Number(row.call_duration_secs || 0);
    return {
      conversation_id: String(row.conversation_id || ''),
      phone: conversationPhone(row),
      at: chatLastAt(start, duration),
      message_count: Number(row.message_count || 0),
      language: String(row.main_language || ''),
      summary: String(row.call_summary_title || 'WhatsApp'),
    };
  }).filter((row) => row.conversation_id && row.phone);
  listCache = { at: now, rows };
  return rows;
}

export async function chatsForPhone(config: ApiConfig, phone: string): Promise<ChatSummary[]> {
  const wanted = digits(phone);
  const suffix = wanted.length >= 9 ? wanted.slice(-9) : wanted;
  if (!suffix) return [];
  const rows = await listWhatsappChats(config);
  return rows.filter((row) => row.phone.endsWith(suffix));
}

export async function chatTurns(config: ApiConfig, conversationId: string): Promise<Array<Record<string, unknown>>> {
  const id = String(conversationId || '').trim();
  if (!id.startsWith('conv_')) return [];
  const detail = await elevenGet(config, `/v1/convai/conversations/${encodeURIComponent(id)}`);
  if (!detail) return [];
  const start = Number((detail.metadata as { start_time_unix_secs?: number } | undefined)?.start_time_unix_secs || 0);
  const transcript = Array.isArray(detail.transcript) ? detail.transcript as Array<Record<string, unknown>> : [];
  return transcript.map((turn, index) => {
    const role = String(turn.role || '');
    const offset = Number(turn.time_in_call_secs || 0);
    const at = start ? new Date((start + offset) * 1000).toISOString() : '';
    return {
      id: `${id}:${index}`,
      conversation_id: id,
      direction: role === 'user' ? 'in' : 'out',
      role,
      speaker: role === 'user' ? 'Cliente' : 'AI · agent',
      body: String(turn.message || turn.text || ''),
      at,
    };
  }).filter((row) => String(row.body || '').trim());
}

export function phoneMatches(leadPhone: string, chatPhone: string): boolean {
  const lead = digits(leadPhone);
  const chat = digits(chatPhone);
  if (lead.length < 9 || chat.length < 9) return false;
  return lead.slice(-9) === chat.slice(-9);
}
