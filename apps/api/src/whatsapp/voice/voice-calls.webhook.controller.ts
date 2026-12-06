import { Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { Public } from '../../auth/public.decorator';
import { VoiceCallsService } from './voice-calls.service';

/**
 * ElevenLabs post-call webhook for WhatsApp calls.
 * Public path is `/api/webhooks/elevenlabs/post-call` (Traefik strips `/api`).
 * The callback desk keeps `POST /voice/callbacks/webhook`.
 */
@Controller('webhooks/elevenlabs')
export class VoiceCallsWebhookController {
  constructor(private readonly calls: VoiceCallsService) {}

  @Public()
  @Post('post-call')
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('elevenlabs-signature') signature?: string,
  ) {
    const raw = req.rawBody;
    const body = raw && Buffer.isBuffer(raw) ? raw.toString('utf8') : '';
    return this.calls.ingest(body, signature);
  }
}
