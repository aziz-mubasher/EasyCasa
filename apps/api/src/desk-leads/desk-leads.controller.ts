import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';

import { Public } from '../auth/public.decorator';
import { readDeskGrant, type DeskGrant } from '../callbacks/callbacks.desk-grant';
import type { ApiConfig } from '../config';
import { InjectConfig } from '../config/inject-config.decorator';
import { DeskLeadsService } from './desk-leads.service';

@Controller('desk/leads')
@Public()
export class DeskLeadsController {
  constructor(
    private readonly leads: DeskLeadsService,
    @InjectConfig() private readonly config: ApiConfig,
  ) {}

  private grant(header?: string): DeskGrant {
    const token = String(header || '').startsWith('Bearer ') ? header!.slice(7).trim() : '';
    const grant = readDeskGrant(token, this.config.DESK_TO_EASYCASA_SECRET);
    if (!grant || grant.role === 'none') throw new UnauthorizedException('desk-auth');
    return grant;
  }

  private admin(header?: string): DeskGrant {
    const grant = this.grant(header);
    if (grant.role !== 'admin') throw new ForbiddenException('no-access');
    return grant;
  }

  @Get()
  async list(
    @Headers('authorization') header: string | undefined,
    @Query('q') q?: string,
    @Query('stage') stage?: string,
    @Query('language') language?: string,
    @Query('ownerId') ownerId?: string,
    @Query('flag') flag?: string,
  ) {
    this.grant(header);
    const leads = await this.leads.list({ q, stage, language, ownerId, flag });
    return { ok: true, leads };
  }

  @Get('kpis')
  async kpis(@Headers('authorization') header?: string) {
    this.grant(header);
    return { ok: true, kpis: await this.leads.kpis() };
  }

  @Get('migration-dry-run')
  async dryRun(@Headers('authorization') header?: string) {
    this.admin(header);
    return { ok: true, dryRun: await this.leads.migrationDryRun() };
  }

  @Post()
  async create(
    @Headers('authorization') header: string | undefined,
    @Body() body: { name?: string; phone?: string; language?: string; topic?: string },
  ) {
    const grant = this.grant(header);
    return { ok: true, lead: await this.leads.create(grant, body) };
  }

  @Get(':id')
  async one(@Headers('authorization') header: string | undefined, @Param('id') id: string) {
    this.grant(header);
    return { ok: true, lead: await this.leads.get(id) };
  }

  @Patch(':id')
  async patch(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      language?: string;
      topic?: string;
      nextAction?: string | null;
      nextActionDueAt?: string | null;
      notes?: string;
      labels?: string[];
      flags?: string[];
    },
  ) {
    const grant = this.grant(header);
    return { ok: true, lead: await this.leads.patch(grant, id, body) };
  }

  @Post(':id/stage')
  async stage(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: { stage?: string },
  ) {
    const grant = this.grant(header);
    return { ok: true, lead: await this.leads.setStage(grant, id, String(body.stage || '')) };
  }

  @Post(':id/won')
  async won(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: { wonType?: string },
  ) {
    const grant = this.grant(header);
    return { ok: true, lead: await this.leads.markWon(grant, id, String(body.wonType || '')) };
  }

  @Post(':id/lost')
  async lost(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: { lostReason?: string },
  ) {
    const grant = this.grant(header);
    return { ok: true, lead: await this.leads.markLost(grant, id, String(body.lostReason || '')) };
  }

  @Post(':id/assign')
  async assign(
    @Headers('authorization') header: string | undefined,
    @Param('id') id: string,
    @Body() body: { ownerId?: string | null; ownerName?: string | null },
  ) {
    const grant = this.admin(header);
    return { ok: true, lead: await this.leads.assign(grant, id, body) };
  }
}
