import { Global, Module } from '@nestjs/common';

import { AuthorityModule } from '../authority/authority.module';
import { EcConsultModule } from '../ec-consult/ec-consult.module';
import { UsersModule } from '../users/users.module';
import { WhatsAppCloudClient } from './whatsapp-cloud.client';
import { WhatsAppAiController } from './whatsapp-ai.controller';
import { WhatsAppAiService } from './whatsapp-ai.service';
import { WhatsAppClaudeClient } from './whatsapp-claude.client';
import { WhatsAppHubController } from './whatsapp-hub.controller';
import { WhatsAppHubService } from './whatsapp-hub.service';
import { WhatsAppInboundAdminController } from './whatsapp-inbound-admin.controller';
import { WhatsAppLeadsController } from './whatsapp-leads.controller';
import { WhatsAppInboundAdminService } from './whatsapp-inbound-admin.service';
import { WhatsAppInboundService } from './whatsapp-inbound.service';
import { WhatsAppJourneyService } from './whatsapp-journey.service';
import { WhatsAppIntakeService } from './whatsapp-intake.service';
import { WhatsAppLeadAlertService } from './whatsapp-lead-alert.service';
import { WaPresenceService } from './wa-presence';
import { WhatsAppMessagesStore } from './whatsapp-messages.store';
import { WhatsAppService } from './whatsapp.service';
import { WhatsAppUnmatchedSendersGauge } from './whatsapp-unmatched-senders.gauge';
import { WhatsAppLiveInboxController } from './whatsapp-live-inbox.controller';
import { WhatsAppLiveInboxService } from './whatsapp-live-inbox.service';
import { WhatsAppWebhookController } from './whatsapp.webhook.controller';
import { VoiceNotesService } from './voice/voice-notes.service';
import { VoiceCallsService } from './voice/voice-calls.service';
import { VoiceCallsWebhookController } from './voice/voice-calls.webhook.controller';
import { VoiceRecordingStore } from './voice/recording-store';
import { ConsultantVoiceService } from './voice/consultant-voice.service';

/** K EC 7.1 + EC-16 + EC-17 inbound + EC-19 viewer + K EC 7.4 channel / Hub + K EC 7.3 Claude assist. */
@Global()
@Module({
  imports: [AuthorityModule, UsersModule, EcConsultModule],
  controllers: [
    WhatsAppWebhookController,
    VoiceCallsWebhookController,
    WhatsAppInboundAdminController,
    WhatsAppLeadsController,
    WhatsAppAiController,
    WhatsAppHubController,
    WhatsAppLiveInboxController,
  ],
  providers: [
    WhatsAppCloudClient,
    WhatsAppClaudeClient,
    WhatsAppAiService,
    WhatsAppMessagesStore,
    WhatsAppInboundService,
    WhatsAppInboundAdminService,
    WhatsAppJourneyService,
    WhatsAppIntakeService,
    WhatsAppLeadAlertService,
    WaPresenceService,
    WhatsAppHubService,
    WhatsAppService,
    WhatsAppUnmatchedSendersGauge,
    WhatsAppLiveInboxService,
    VoiceNotesService,
    VoiceCallsService,
    VoiceRecordingStore,
    ConsultantVoiceService,
  ],
  exports: [WhatsAppService, WhatsAppMessagesStore, WhatsAppCloudClient, VoiceCallsService, VoiceRecordingStore],
})
export class WhatsAppModule {}
