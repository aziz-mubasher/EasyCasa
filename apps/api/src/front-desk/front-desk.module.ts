import { Module } from '@nestjs/common';

import { FrontDeskController } from './front-desk.controller';
import { DeskConversationsService } from './desk-conversations.service';
import { DeskLiveService } from './desk-live.service';
import { FrontDeskService } from './front-desk.service';

@Module({
  controllers: [FrontDeskController],
  providers: [FrontDeskService, DeskConversationsService, DeskLiveService],
  exports: [FrontDeskService],
})
export class FrontDeskModule {}
