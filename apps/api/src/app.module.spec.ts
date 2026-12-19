import { MODULE_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';

import { AppModule } from './app.module';
import { AuthModule } from './auth/auth.module';
import { AlertsModule } from './alerts/alerts.module';
import { AmlModule } from './aml/aml.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { AsteModule } from './aste/aste.module';
import { AvmModule } from './avm/avm.module';
import { BillingModule } from './billing/billing.module';
import { ConfigModule } from './config/config.module';
import { SeamsModule } from './config/adapters/seams.module';
import { DbModule } from './db/db.module';
import { EmailModule } from './email/email.module';
import { EnquiriesModule } from './enquiries/enquiries.module';
import { FascicoloModule } from './fascicolo/fascicolo.module';
import { FeaturedModule } from './featured/featured.module';
import { ListingBoostModule } from './listing-boost/listing-boost.module';
import { InvoicingModule } from './invoicing/invoicing.module';
import { ListingsModule } from './listings/listings.module';
import { ImportsModule } from './imports/imports.module';
import { MandateModule } from './mandate/mandate.module';
import { MediaModule } from './media/media.module';
import { MessagingModule } from './messaging/messaging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrdersModule } from './orders/orders.module';
import { PartnersModule } from './partners/partners.module';
import { PartnerDirectoryModule } from './partner-directory/partner-directory.module';
import { PaymentsModule } from './payments/payments.module';
import { ProfessionalMeModule } from './professional-me/professional-me.module';
import { ProfessionalsModule } from './professionals/professionals.module';
import { PropertiesModule } from './properties/properties.module';
import { RentalsModule } from './rentals/rentals.module';
import { SavedSearchesModule } from './saved-searches/saved-searches.module';
import { SearchModule } from './search/search.module';
import { ServiceCatalogModule } from './service-catalog/service-catalog.module';
import { TaxonomyModule } from './taxonomy/taxonomy.module';
import { UsersModule } from './users/users.module';
import { ViewingsModule } from './viewings/viewings.module';
import { ShareLinksModule } from './share-links/share-links.module';
import { AdminModule } from './admin/admin.module';
import { AuthorityModule } from './authority/authority.module';
import { PilotModule } from './pilot/pilot.module';
import { PrivacyModule } from './privacy/privacy.module';
import { ObservabilityModule } from './observability/observability.module';
import { PhoneVerifyModule } from './phone-verify/phone-verify.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { DemoModule } from './demo/demo.module';
import { CallRequestsModule } from './call-requests/call-requests.module';
import { CrmModule } from './crm/crm.module';
import { ListingDraftsModule } from './listing-drafts/listing-drafts.module';
import { OmiModule } from './omi/omi.module';
import { SellerModule } from './seller/seller.module';
import { VerifiedOwnerModule } from './verified-owner/verified-owner.module';
import { SellerChecklistModule } from './seller-checklist/seller-checklist.module';
import { SellerInboxModule } from './seller-inbox/seller-inbox.module';
import { EnquiryMessagingModule } from './enquiry-messaging/enquiry-messaging.module';
import { SellerAnalyticsModule } from './seller-analytics/seller-analytics.module';
import { CallbacksModule } from './callbacks/callbacks.module';
import { FrontDeskModule } from './front-desk/front-desk.module';
import { EcConsultModule } from './ec-consult/ec-consult.module';
import { WebAnalyticsModule } from './web-analytics/web-analytics.module';
import { SellerNudgesModule } from './nudges/seller-nudges.module';

/** Static module imports (Privacy is DynamicModule via forRootProduction). */
const REQUIRED_STATIC = [
  ConfigModule,
  SeamsModule,
  DbModule,
  AuthModule,
  AuthorityModule,
  EmailModule,
  ObservabilityModule,
  UsersModule,
  ListingsModule,
  ImportsModule,
  TaxonomyModule,
  MediaModule,
  AdminModule,
  SearchModule,
  NotificationsModule,
  PartnersModule,
  PartnerDirectoryModule,
  MessagingModule,
  BillingModule,
  FeaturedModule,
  ListingBoostModule,
  ServiceCatalogModule,
  PropertiesModule,
  FascicoloModule,
  OrdersModule,
  MandateModule,
  ProfessionalsModule,
  AssignmentsModule,
  ProfessionalMeModule,
  RentalsModule,
  AmlModule,
  PaymentsModule,
  InvoicingModule,
  SavedSearchesModule,
  AlertsModule,
  EnquiriesModule,
  AsteModule,
  AvmModule,
  ViewingsModule,
  ShareLinksModule,
  WhatsAppModule,
  EcConsultModule,
  CallbacksModule,
  FrontDeskModule,
  PhoneVerifyModule,
  ListingDraftsModule,
  OmiModule,
  SellerModule,
  VerifiedOwnerModule,
  SellerChecklistModule,
  SellerInboxModule,
  EnquiryMessagingModule,
  SellerAnalyticsModule,
  WebAnalyticsModule,
  SellerNudgesModule,
  PilotModule,
  DemoModule,
  CallRequestsModule,
  CrmModule,
] as const;

function isPrivacyForRoot(entry: unknown): boolean {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    'module' in entry &&
    (entry as { module: unknown }).module === PrivacyModule
  );
}

describe('AppModule composition root (Phase 32/39.1)', () => {
  it('imports every feature module (no orphaned phases)', () => {
    const imported = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) as unknown[];
    expect(imported).toEqual(expect.arrayContaining([...REQUIRED_STATIC]));
    expect(imported.some(isPrivacyForRoot)).toBe(true);
    expect(imported).toHaveLength(REQUIRED_STATIC.length + 1); // + PrivacyModule.forRootProduction() only
  });

  it('keeps Jwt/Roles APP_GUARD registration on AuthModule only (no double auth guards)', () => {
    const appProviders =
      (Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AppModule) as unknown[] | undefined) ?? [];
    // Readiness health indicators live on AppModule (39.1); no APP_GUARD here.
    expect(appProviders.length).toBeGreaterThanOrEqual(4);

    const authProviders = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AuthModule) as unknown[];
    expect(authProviders?.length).toBeGreaterThanOrEqual(2);

    const appGuardEntries = authProviders.filter(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        'provide' in p &&
        (p as { provide: unknown }).provide?.toString().includes('APP_GUARD'),
    );
    expect(appGuardEntries).toHaveLength(3);
    for (const entry of appGuardEntries) {
      expect((entry as { useExisting?: unknown }).useExisting).toBeDefined();
      expect((entry as { useClass?: unknown }).useClass).toBeUndefined();
    }
  });

  it('OrdersModule exports OrdersService for the enquiry bridge', async () => {
    const { OrdersService } = await import('./orders/orders.service');
    const exported = Reflect.getMetadata(MODULE_METADATA.EXPORTS, OrdersModule) as unknown[];
    expect(exported).toEqual(expect.arrayContaining([OrdersService]));
  });
});
