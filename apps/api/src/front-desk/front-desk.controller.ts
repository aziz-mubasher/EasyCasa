import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';

import { Public } from '../auth/public.decorator';
import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { readDeskGrant, type DeskGrant } from '../callbacks/callbacks.desk-grant';
import { DeskConversationsService } from './desk-conversations.service';
import { DeskLiveService } from './desk-live.service';
import { FrontDeskService } from './front-desk.service';

@Controller('desk/front-desk')
@Public()
export class FrontDeskController {
  constructor(
    private readonly frontDesk: FrontDeskService,
    private readonly conversations: DeskConversationsService,
    private readonly live: DeskLiveService,
    @InjectConfig() private readonly config: ApiConfig,
  ) {}

  private grant(header?: string): DeskGrant {
    const token = String(header || '').startsWith('Bearer ') ? header!.slice(7).trim() : '';
    const grant = readDeskGrant(token, this.config.DESK_TO_EASYCASA_SECRET);
    if (!grant || grant.role === 'none') throw new UnauthorizedException('desk-auth');
    return grant;
  }

  private send(result: { status: number; body: Record<string, unknown> }) {
    if (result.status >= 400) throw new HttpException(result.body, result.status);
    return result.body;
  }

  @Get('leads')
  async list(
    @Headers('authorization') header: string | undefined,
    @Query('translated') translated?: string,
  ) {
    return this.send(await this.frontDesk.list(this.grant(header), { translated }));
  }

  @Post('leads/search')
  async search(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.frontDesk.list(this.grant(header), {
      q: String(body?.q || ''),
      translated: String(body?.translated || ''),
    }));
  }

  @Patch('leads/:id')
  async patch(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.frontDesk.patch(this.grant(header), id, body || {}));
  }

  @Post('leads')
  async create(@Headers('authorization') header: string | undefined, @Body() body: Record<string, unknown>) {
    return this.send(await this.frontDesk.create(this.grant(header), body || {}));
  }

  @Post('human-spoke')
  async humanSpoke(@Headers('authorization') header: string | undefined, @Body() body: Record<string, unknown>) {
    return this.send(await this.frontDesk.humanSpoke(this.grant(header), body || {}));
  }

  @Get('handoff-owners')
  async handoffOwners(@Headers('authorization') header: string | undefined) {
    return this.send(await this.frontDesk.handoffOwners(this.grant(header)));
  }

  @Post('leads/:id/handoff')
  async handoff(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.frontDesk.handoff(this.grant(header), id, body || {}));
  }

  @Post('leads/:id/return')
  async returnLead(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const grant = this.grant(header);
    return this.send(await this.frontDesk.returnToDesk(id, body?.reason, {
      deskAdmin: grant.role === 'admin',
      deskId: grant.id,
    }));
  }

  @Post('contact-check')
  @HttpCode(200)
  async contactCheck(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.frontDesk.contactCheck(this.grant(header), String(body?.lead_id || '')));
  }

  @Post('live')
  @HttpCode(200)
  async liveList(@Headers('authorization') header: string | undefined) {
    return this.send(await this.live.list(this.grant(header)));
  }

  @Post('live-action')
  @HttpCode(200)
  async liveAction(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.live.action(this.grant(header), body || {}));
  }

  @Post('conversations')
  async conversationsList(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.conversations.list(this.grant(header), String(body?.lead_id || '')));
  }

  @Post('transcript')
  async transcript(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.conversations.transcript(this.grant(header), body || {}));
  }

  @Post('call-log')
  async callLog(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    return this.send(await this.conversations.callLog(this.grant(header), body || {}));
  }

  @Post('audio')
  async audio(
    @Headers('authorization') header: string | undefined,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const result = await this.conversations.audio(this.grant(header), String(body?.conversation_id || ''));
    if (result.audio) {
      res.status(200);
      res.setHeader('Content-Type', result.contentType || 'audio/mpeg');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(result.audio);
      return;
    }
    res.status(result.status).json(result.body);
  }
}
