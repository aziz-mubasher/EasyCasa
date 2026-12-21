import { Module } from '@nestjs/common';

import { FrontDeskController } from './front-desk.controller';
import { DeskConversationsService } from './desk-conversations.service';
import { FrontDeskService } from './front-desk.service';

@Module({
  controllers: [FrontDeskController],
  providers: [FrontDeskService, DeskConversationsService],
  exports: [FrontDeskService],
})
export class FrontDeskModule {}
