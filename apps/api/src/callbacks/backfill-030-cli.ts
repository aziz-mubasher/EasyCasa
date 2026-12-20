/**
 * Dry run by default. Prints counts only. --apply inserts, and only after AZM's go.
 * Never prints a caller number, a key, or a conversation id.
 */
import { apiConfig } from '../config';
import { getDb } from '../db/drizzle';
import { DrizzleCallbacksStore } from './callbacks.drizzle';
import {
  BACKFILL_FROM_UNIX,
  BACKFILL_PHONE_ID,
  BACKFILL_UNTIL_UNIX,
  backfillPhoneCalls,
} from './backfill-030';

const apply = process.argv.includes('--apply');

function apiKey(): string {
  return String(apiConfig.ELEVENLABS_API_KEY || '').trim();
}

async function eleven(path: string): Promise<unknown> {
  const key = apiKey();
  if (!key) throw new Error('ELEVENLABS_API_KEY is empty');
  const base = String(apiConfig.ELEVENLABS_API_BASE_URL || 'https://api.elevenlabs.io').replace(/\/$/, '');
  const res = await fetch(`${base}${path}`, { headers: { 'xi-api-key': key } });
  if (!res.ok) throw new Error(`elevenlabs ${res.status}`);
  return res.json();
}

async function listIds(): Promise<string[]> {
  const ids: string[] = [];
  let cursor = '';
  for (let page = 0; page < 20; page += 1) {
    const query = new URLSearchParams({
      page_size: '100',
      call_start_after_unix: String(BACKFILL_FROM_UNIX),
      call_start_before_unix: String(BACKFILL_UNTIL_UNIX),
    });
    if (cursor) query.set('cursor', cursor);
    const json = await eleven(`/v1/convai/conversations?${query.toString()}`) as {
      conversations?: Array<{ conversation_id?: string; phone_number_id?: string; agent_number?: string }>;
      next_cursor?: string;
      has_more?: boolean;
    };
    for (const row of json.conversations || []) {
      const phoneId = String(row.phone_number_id || '');
      const agent = String(row.agent_number || '').replace(/\D/g, '');
      if (phoneId && phoneId !== BACKFILL_PHONE_ID && agent !== '390308995528') continue;
      if (!phoneId && agent && agent !== '390308995528') continue;
      if (row.conversation_id) ids.push(row.conversation_id);
    }
    if (!json.has_more || !json.next_cursor) break;
    cursor = json.next_cursor;
  }
  return ids;
}

async function main(): Promise<void> {
  const store = new DrizzleCallbacksStore(getDb());
  const counts = await backfillPhoneCalls({
    apply,
    listIds,
    fetchConversation: (id) => eleven(`/v1/convai/conversations/${encodeURIComponent(id)}`),
    store,
  });
  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run',
    total: counts.total,
    longEnough: counts.longEnough,
    callbackRequested: counts.callbackRequested,
    inserted: counts.inserted,
    alreadyStored: counts.alreadyStored,
    callbacksCreated: counts.callbacksCreated,
  }));
  if (!apply) console.log('Dry run only. Stop for AZM go before --apply.');
}

main().catch((err) => {
  console.error(String(err && err.message ? err.message : err));
  process.exit(1);
});
