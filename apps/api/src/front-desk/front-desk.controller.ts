import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';

import { Public } from '../auth/public.decorator';
import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { readDeskGrant, type DeskGrant } from '../callbacks/callbacks.desk-grant';
import { FrontDeskService } from './front-desk.service';

@Controller('desk/front-desk')
@Public()
export class FrontDeskController {
  constructor(
    private readonly frontDesk: FrontDeskService,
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
}
