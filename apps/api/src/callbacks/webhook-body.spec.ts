import { createServer } from 'node:http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { signElevenLabs, verifyElevenLabsSignature } from './signature';
import { VOICE_WEBHOOK_JSON_LIMIT, voiceWebhookJsonParser } from './webhook-body';

const SECRET = 'eleven-test-secret';

function appWithLimits() {
  const parseWebhook = voiceWebhookJsonParser();
  return createServer((req, res) => {
    if (req.url === '/voice/callbacks/webhook' && req.method === 'POST') {
      parseWebhook(req, res, (err) => {
        if (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false }));
          return;
        }
        const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
        const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : '';
        const ok = verifyElevenLabsSignature(raw, req.headers['elevenlabs-signature'] as string | undefined, SECRET);
        res.statusCode = ok ? 200 : 403;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(ok ? { ok: true, bytes: raw.length } : { ok: false }));
      });
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 100_000) {
        res.statusCode = 413;
        res.end('too large');
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true }));
    });
  });
}

describe('voice webhook body limit', () => {
  it('accepts a transcript larger than 100kb on the webhook route and still checks HMAC', async () => {
    const pad = 'x'.repeat(150_000);
    const raw = JSON.stringify({ type: 'post_call_transcription', data: { conversation_id: 'c1', pad } });
    expect(raw.length).toBeGreaterThan(100_000);
    expect(raw.length).toBeLessThan(5_000_000);
    const sig = signElevenLabs(raw, SECRET, Math.floor(Date.now() / 1000));
    const ok = await request(appWithLimits())
      .post('/voice/callbacks/webhook')
      .set('Content-Type', 'application/json')
      .set('ElevenLabs-Signature', sig)
      .send(raw);
    expect(ok.status).toBe(200);
    expect(ok.body.bytes).toBe(raw.length);

    const tampered = await request(appWithLimits())
      .post('/voice/callbacks/webhook')
      .set('Content-Type', 'application/json')
      .set('ElevenLabs-Signature', sig)
      .send(`${raw} `);
    expect(tampered.status).toBe(403);
  });

  it('keeps the 100kb limit on other routes', async () => {
    const raw = JSON.stringify({ pad: 'y'.repeat(150_000) });
    const refused = await request(appWithLimits())
      .post('/other')
      .set('Content-Type', 'application/json')
      .send(raw);
    expect(refused.status).toBe(413);
    expect(VOICE_WEBHOOK_JSON_LIMIT).toBe('5mb');
  });
});
