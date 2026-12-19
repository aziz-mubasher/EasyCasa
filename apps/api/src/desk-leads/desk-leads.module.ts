import { Module } from '@nestjs/common';

import { DeskLeadsController } from './desk-leads.controller';
import { DrizzleDeskLeadsStore } from './desk-leads.drizzle';
import { DeskLeadsService } from './desk-leads.service';
import { DESK_LEADS_STORE } from './desk-leads.types';

@Module({
  controllers: [DeskLeadsController],
  providers: [
    DeskLeadsService,
    DrizzleDeskLeadsStore,
    { provide: DESK_LEADS_STORE, useExisting: DrizzleDeskLeadsStore },
  ],
})
export class DeskLeadsModule {}
