import type { IncomingMessage, ServerResponse } from 'node:http';

/** ElevenLabs post-call JSON transcripts exceed Nest's 100kb default. This route only. */
export const VOICE_WEBHOOK_JSON_LIMIT_BYTES = 5 * 1024 * 1024;
export const VOICE_WEBHOOK_JSON_LIMIT = '5mb';

export const VOICE_WEBHOOK_PATHS = ['/voice/callbacks/webhook', '/api/voice/callbacks/webhook'] as const;

type RawRequest = IncomingMessage & { rawBody?: Buffer; body?: unknown; _body?: boolean };

/**
 * Read the webhook body with a 5 MB cap and keep the raw bytes for HMAC.
 * Marks the request parsed so Nest's 100kb JSON parser does not run after it.
 */
export function voiceWebhookJsonParser() {
  return (req: RawRequest, res: ServerResponse, next: (err?: unknown) => void) => {
    if (req._body) {
      next();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > VOICE_WEBHOOK_JSON_LIMIT_BYTES) {
        res.statusCode = 413;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ statusCode: 413, message: 'request entity too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      const raw = Buffer.concat(chunks);
      req.rawBody = raw;
      req._body = true;
      if (!raw.length) {
        req.body = {};
        next();
        return;
      }
      try {
        req.body = JSON.parse(raw.toString('utf8'));
        next();
      } catch (err) {
        next(err);
      }
    });
    req.on('error', next);
  };
}
