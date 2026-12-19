import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { VOICE_WEBHOOK_PATHS, voiceWebhookJsonParser } from './callbacks/webhook-body';
import { apiConfig } from './config';

async function bootstrap(): Promise<void> {
  // Phase 39 — init Sentry before Nest when DSN is set (ERROR_REPORTER binds the adapter).
  if (apiConfig.SENTRY_DSN) {
    const Sentry = await import('@sentry/node');
    Sentry.init({
      dsn: apiConfig.SENTRY_DSN,
      environment: apiConfig.NODE_ENV,
    });
  }

  // rawBody required for Stripe webhook signature verification
  const app = await NestFactory.create(AppModule, { rawBody: true });
  // Route-only 5 MB JSON limit. Nest's default parser stays 100kb everywhere else.
  // Registered before listen() so this parser runs first and keeps the raw body for HMAC.
  const webhookParser = voiceWebhookJsonParser();
  for (const path of VOICE_WEBHOOK_PATHS) {
    app.use(path, webhookParser as never);
  }
  const origins = apiConfig.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: origins,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
  );

  const swagger = new DocumentBuilder()
    .setTitle('EasyCasa API')
    .setDescription('Core API — listings, search, billing, messaging, partners')
    .setVersion('0.40.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger));

  await app.listen(apiConfig.API_PORT, '0.0.0.0');
  console.log(`API listening on :${apiConfig.API_PORT} (docs at /docs)`);
}

void bootstrap();
