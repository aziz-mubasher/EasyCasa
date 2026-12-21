import { z } from 'zod';

const bool = (def: boolean) =>
  z.string().optional().transform((v) => (v == null ? def : v === 'true'));

const Schema = z
  .object({
    API_PORT: z.coerce.number().default(4000),
    NODE_ENV: z.string().default('production'),
    /** Baked at image build (`docs/deploy.md`). Empty → `/version` reports unknown. */
    GIT_SHA: z.string().default(''),
    BUILD_TIME: z.string().default(''),
    DATABASE_URL: z.string().url(),

    // Auth. Header bypass only via EC_TEST_AUTH under NODE_ENV=test.
    // Provider stubs use ALLOW_PROVIDER_STUBS (not an auth bypass).
    EC_TEST_AUTH: bool(false),
    ALLOW_PROVIDER_STUBS: bool(false),
    OIDC_ISSUER: z
      .string()
      .optional()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    OIDC_AUDIENCE: z
      .string()
      .optional()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    OIDC_JWKS_URL: z
      .string()
      .optional()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    OIDC_ROLES_CLAIM: z.string().default('realm_access.roles'),

    // WhatsApp Cloud API (K EC 7.1) — empty token → OTP email fallback / no sends
    WHATSAPP_TOKEN: z.string().default(''),
    WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
    WHATSAPP_OTP_TEMPLATE: z.string().default(''),
    WHATSAPP_OTP_TEMPLATE_LANG: z.string().default('it'),
    WHATSAPP_GRAPH_VERSION: z.string().default('v21.0'),
    /** Meta webhook hub.verify_token (GET challenge). */
    WHATSAPP_VERIFY_TOKEN: z.string().default(''),
    /** App secret for X-Hub-Signature-256 on POST webhook. Empty → reject (fail closed). */
    WHATSAPP_APP_SECRET: z.string().default(''),
    /** EC-17 — ops mailbox for inbound WhatsApp forwards (falls back to AGENCY_PUBLIC_EMAIL). */
    WHATSAPP_INBOUND_OPS_EMAIL: z.string().default(''),
    /** EC-17 — days before wa_inbound_messages hard-delete. COUNSEL TO CONFIRM (default 90). */
    WA_INBOUND_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
    /**
     * EC-19 — when true, ops email includes full message body (legacy ungoverned copy).
     * Default false: subject-line alert + admin link only (no bodies).
     */
    WA_INBOUND_EMAIL_FORWARD: bool(false),
    /** EC-WA-INTAKE-1. Default off: the existing journey script answers. */
    WA_INTAKE_ENABLED: bool(false),
    /** EC-WA-INTAKE-1 internal summary. Default off. Never sends WhatsApp. */
    WA_INTAKE_SUMMARY_ENABLED: bool(false),
    /** EC-WA-INTAKE-2. Intake leads and call requests older than this are deleted. */
    WA_INTAKE_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
    WA_CONSULTANT_REPLY_ENABLED: bool(false),
    WA_TRANSLATE_ASSIST_ENABLED: bool(false),
    WA_CALL_REQUESTS_ENABLED: bool(false),
    WA_LEAD_ASSIGN_ALERT_MIN: z.coerce.number().int().positive().default(120),
    WA_LEAD_WINDOW_ALERT_H: z.coerce.number().int().positive().default(20),
    /**
     * EC-WA-ALERTS-1. Default off. When on, the roster decides who is emailed.
     * An empty roster falls back to WA_LEAD_ALERT_RECIPIENTS.
     */
    WA_LEAD_ALERTS_ENABLED: bool(false),
    /** Comma-separated fallback when the roster is empty. Empty means no email. */
    WA_LEAD_ALERT_RECIPIENTS: z.string().default(''),
    /**
     * One mailbox for a full lead email, sent as soon as the lead is saved.
     * Stays on until the mailbox is cleared. WA_LEAD_DETAIL_ALERT_UNTIL, when set, stops it at that instant.
     */
    WA_LEAD_DETAIL_ALERT_EMAIL: z.string().default(''),
    WA_LEAD_DETAIL_ALERT_UNTIL: z.string().default(''),
    STAFFED_CALL_LOCALES: z.string().default('it,en,es'),
    /**
     * WhatsApp Business account used to read template approval.
     * AZM supplied 61588757714987 (node name Easycasaita) on 10 Nov 2026.
     * Not a secret. Sends still use WHATSAPP_PHONE_NUMBER_ID.
     */
    WHATSAPP_WABA_ID: z.string().default('61588757714987'),
    /**
     * EC-CALLBACKS-1. ElevenLabs post-call HMAC secret. Empty rejects every webhook.
     * Header ElevenLabs-Signature, tolerance 30 minutes.
     */
    ELEVENLABS_WEBHOOK_SECRET: z.string().default(''),
    /** EC-WA-VOICE-1. Off = today's media refusal for voice notes. */
    WA_VOICE_IN_ENABLED: bool(false),
    /** EC-WA-VOICE-1. Off = text replies only, even after a voice note. */
    WA_VOICE_REPLY_ENABLED: bool(false),
    /** Comma list of locales whose clips AZM has listened to. Empty = none. */
    WA_VOICE_REPLY_LOCALES: z
      .string()
      .default('')
      .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean)),
    /** Speech-to-text only. Not the playback key and not a text-to-speech key. */
    ELEVENLABS_STT_API_KEY: z.string().default(''),
    /** Scribe model id. Default is Scribe v2 (`scribe_v2`). */
    ELEVENLABS_STT_MODEL: z.string().default('scribe_v2'),
    /** WhatsApp audio limit. Larger voice notes are not transcribed. */
    WA_VOICE_MAX_BYTES: z.coerce.number().int().positive().default(16 * 1024 * 1024),
    /** Public base URL of pre-rendered clips. Empty until the bucket is published. */
    WA_VOICE_CLIP_BASE_URL: z.string().default(''),
    /**
     * Days a copied call recording is kept. Unset or invalid = do not copy (fail closed).
     * AZM sets this with counsel.
     */
    CALL_RECORDING_RETENTION_DAYS: z
      .string()
      .optional()
      .transform((value) => {
        if (value == null || value.trim() === '') return null;
        const days = Number(value);
        if (!Number.isInteger(days) || days <= 0) return null;
        return days;
      }),
    /**
     * Post-call webhook allowlist. Other workspace agents (Banks4All, Scuola
     * Video, SV) are acknowledged and not stored. Comma-separated. Empty rejects all.
     */
    EC_CALL_AGENT_IDS: z
      .string()
      .default('agent_4101m7mysnsyfv7v1bwh9gjp0r7b')
      .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean)),
    /**
     * EC-WA-VOICE-2. Consultant reply box. Default off.
     * Runtime TTS of the final text. The English description is never sent.
     */
    WA_CONSULTANT_VOICE_ENABLED: bool(false),
    /** Text-to-speech permission only. Not the Scribe key and not the playback key. */
    ELEVENLABS_TTS_API_KEY: z.string().default(''),
    /**
     * Runtime model. Default matches the pre-rendered clips (`eleven_v3`).
     * AZM changes this after a latency check. Not measured in this environment.
     */
    ELEVENLABS_TTS_MODEL_RUNTIME: z.string().default('eleven_v3'),
    /** Spoken characters. About three clips. Over this, the reply is text only. */
    WA_CONSULTANT_VOICE_MAX_CHARS: z.coerce.number().int().positive().default(1500),
    /** Spoken characters this calendar month. At the cap, replies are text only. */
    WA_CONSULTANT_TTS_MONTHLY_CHAR_CAP: z.coerce.number().int().positive().default(300_000),
    /** Optional. The render tool creates `ec-wa-voice`. Empty sends TTS without a dictionary. */
    ELEVENLABS_PRONUNCIATION_DICTIONARY_ID: z.string().default(''),
    ELEVENLABS_PRONUNCIATION_DICTIONARY_VERSION_ID: z.string().default(''),
    /** Desk grant HMAC. Empty rejects every desk call. Not the webhook secret. */
    DESK_TO_EASYCASA_SECRET: z.string().default(''),
    /** xi-api-key. Superadmin playback, and the live WhatsApp inbox. The bytes are not stored. */
    ELEVENLABS_API_KEY: z.string().default(''),
    ELEVENLABS_API_BASE_URL: z.string().default('https://api.elevenlabs.io'),
    /** Easy Casa Italia line on the Scuola Video WABA. Not the Nest Cloud API phone. */
    WHATSAPP_LIVE_PHONE_NUMBER_ID: z.string().default('1448737268325965'),
    WHATSAPP_LIVE_AGENT_ID: z.string().default('agent_4101m7mysnsyfv7v1bwh9gjp0r7b'),
    /**
     * EC-CONSULT-TEXT-1.B — +39 379 330 6605 Nest auto-reply (Scuola Video WABA).
     * Defaults keep the line off and dry-run on until META grant + cut-over.
     */
    EC_CONSULT_LINE_ENABLED: bool(false),
    EC_CONSULT_DRY_RUN: bool(true),
    EC_CONSULT_INBOX_SOURCE: z.enum(['elevenlabs', 'webhook']).default('elevenlabs'),
    /** WABA 1139868405295155 — present for ops docs; sending uses META_6605_TOKEN when enabled. */
    EC_CONSULT_WABA_ID: z.string().default('1139868405295155'),
    EC_CONSULT_PHONE_NUMBER_ID: z.string().default('1448737268325965'),
    META_6605_TOKEN: z.string().default(''),
    WHATSAPP_6605_APP_SECRET: z.string().default(''),
    /** Read-only ElevenLabs key with convai KB read — not the live agent key. */
    ELEVENLABS_KB_READ_KEY: z.string().default(''),
    EC_CONSULT_GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
    GOOGLE_GENERATIVE_AI_KEY: z.string().default(''),
    /** Comma-separated E.164 numbers this intake accepts. Others are logged and ignored. */
    VOICE_CALLBACK_NUMBERS: z.string().default('+393793306605,+390308995528'),
    /** Empty → session text (24h window only). A call does not open that window. */
    WHATSAPP_CALLBACK_ACK_TEMPLATE: z.string().default(''),
    WHATSAPP_CALLBACK_CONFIRM_TEMPLATE: z.string().default(''),
    WHATSAPP_CALLBACK_OWNER_TEMPLATE: z.string().default(''),
    /** EC-19 — base URL for admin SPA links in inbound alerts. */
    ADMIN_PUBLIC_URL: z.string().default('https://admin.easycasaita.com'),
    /**
     * EC-19a — HMAC secret for opaque wa_handle routing keys.
     * Required at boot (min 16). No silent fallback. Rotation breaks open UI deep-links only.
     */
    WA_HANDLE_SECRET: z.string().min(16),
    /** K EC 8.7 Phase C — utility template names (empty → skip that WhatsApp send). */
    WHATSAPP_VIEWING_REMINDER_24H_TEMPLATE: z.string().default(''),
    WHATSAPP_VIEWING_REMINDER_2H_TEMPLATE: z.string().default(''),
    WHATSAPP_VIEWING_REQUESTED_TEMPLATE: z.string().default(''),
    WHATSAPP_VIEWING_CONFIRMED_TEMPLATE: z.string().default(''),
    WHATSAPP_VIEWING_CANCELLED_TEMPLATE: z.string().default(''),
    WHATSAPP_ENQUIRY_RECEIVED_TEMPLATE: z.string().default(''),
    /** K EC 7.4 — public listing portal CTA (session). Not a Meta secret. */
    WHATSAPP_PUBLIC_SITE_URL: z.string().default('https://easycasaita.com'),
    /** Display-only E.164 for the EC number. Empty → Hub hides it. Never reuse B4A's number. */
    WHATSAPP_BUSINESS_NUMBER: z.string().default(''),
    PHONE_OTP_PEPPER: z.string().min(16).default('dev-phone-otp-pepper-change-me'),
    /**
     * K EC 7.3 — Claude operator assist on #whatsapp (draft + inbound EN translate).
     * Empty key → feature off (503). Never auto-sends. Not a Nest boot secret.
     */
    ANTHROPIC_API_KEY: z.string().default(''),
    ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
    ANTHROPIC_BASE_URL: z.string().default('https://api.anthropic.com'),

    // Billing (Stripe — hosted checkout, no card data on our servers)
    STRIPE_SECRET_KEY: z.string().default(''),
    STRIPE_WEBHOOK_SECRET: z.string().default(''),
    /** K EC 1.38 — order payments (fixed-fee catalog). Default off until counsel + SdI go-live. */
    PAYMENTS_ENABLED: bool(false),
    /**
     * EC-APP-1-API-WEBHOOK — unsigned JSON POST /payments/webhook.
     * Default off. Ignored when NODE_ENV=production (that path is 404).
     */
    PAYMENTS_DEV_WEBHOOK: bool(false),
    /** Must be true to boot with sk_live_* — explicit human ack before real charges. */
    GO_LIVE_PAYMENTS_ACK: bool(false),
    PAYMENTS_SUCCESS_URL: z
      .string()
      .default('https://easycasaita.com/it/pagamento/successo'),
    PAYMENTS_CANCEL_URL: z
      .string()
      .default('https://easycasaita.com/it/pagamento/annullato'),
    BILLING_SUCCESS_URL: z.string().default('https://easycasaita.com/it/account?billing=success'),
    BILLING_CANCEL_URL: z.string().default('https://easycasaita.com/it/account?billing=cancel'),
    CURRENCY: z.string().default('eur'),

    // Notifications (email transport; console fallback when unset)
    SMTP_URL: z.string().default(''),
    NOTIFY_FROM: z.string().default('EasyCasa <no-reply@easycasaita.com>'),

    // CORS — comma-separated origins for the public site + universal app shell
    CORS_ORIGINS: z
      .string()
      .default(
        'https://easycasaita.com,https://www.easycasaita.com,https://app.easycasaita.com,http://localhost:3000,http://localhost:8081',
      ),

    // Search (Meilisearch)
    MEILI_URL: z.string().default('http://meilisearch:7700'),
    MEILI_MASTER_KEY: z.string().default('change_me_meili_key'),

    // Object storage (MinIO / S3, or Bunny Storage Zone via MEDIA_ORIGIN=bunny)
    MEDIA_ORIGIN: z.enum(['minio', 'bunny']).default('minio'),
    S3_ENDPOINT: z.string().default('http://minio:9000'),
    S3_REGION: z.string().default('us-east-1'),
    MINIO_ROOT_USER: z.string().default('easycasa'),
    MINIO_ROOT_PASSWORD: z.string().default('change_me_minio'),
    MINIO_BUCKET: z.string().default('easycasa-media'),
    /** Listing image public URLs (CDN when on Bunny; API proxy when MinIO-only). */
    MEDIA_PUBLIC_BASE: z.string().default('http://localhost:9000/easycasa-media'),
    /**
     * Private `users/` document URLs. Empty → when MEDIA_ORIGIN=bunny, defaults to
     * the API media proxy so fascicolo docs are not exposed on the public CDN.
     */
    MEDIA_PRIVATE_BASE: z.string().default(''),
    /** Bunny Storage Zone name (S3 access key id + bucket). Required when MEDIA_ORIGIN=bunny. */
    BUNNY_STORAGE_ZONE: z.string().default(''),
    /** Bunny Storage Zone password / FTP password. Never commit. Required when MEDIA_ORIGIN=bunny. */
    BUNNY_STORAGE_PASSWORD: z.string().default(''),
    BUNNY_STORAGE_ENDPOINT: z.string().default('https://storage.bunnycdn.com'),
    /** Pull Zone custom hostname, e.g. https://cdn.easycasaita.com */
    BUNNY_CDN_BASE: z.string().default(''),
    /** Bunny S3 region hint (zone region code, e.g. de / uk). */
    BUNNY_S3_REGION: z.string().default('de'),

    // Phase 10 — e-signature (FEA/QES). Empty URL/KEY → stub envelopes in DEV.
    SIGNATURE_PROVIDER_URL: z.string().default(''),
    SIGNATURE_PROVIDER_KEY: z.string().default(''),
    SIGNATURE_WEBHOOK_SECRET: z.string().default(''),

    // Phase 12 — RLI + AML screening
    RLI_CHANNEL_URL: z.string().default(''),
    RLI_CHANNEL_CREDENTIAL: z.string().default(''),
    AML_SCREENING_URL: z.string().default(''),
    AML_SCREENING_KEY: z.string().default(''),

    // Phase 17 — PSP + SdI (fattura elettronica)
    PSP_API_URL: z.string().default(''),
    PSP_SECRET_KEY: z.string().default(''),
    SDI_CHANNEL_URL: z.string().default(''),
    SDI_CHANNEL_KEY: z.string().default(''),
    EASYCASA_PIVA: z.string().default('IT00000000000'),
    EASYCASA_DENOMINAZIONE: z.string().default('Easy Casa Ita Srl'),

    // Phase 22 / 30 — notification provider seams (fail soft when empty)
    PUSH_PROVIDER_URL: z.string().default(''),
    EMAIL_PROVIDER_URL: z.string().default(''),

    // Cache / queues (compose Redis; optional for single-node API)
    REDIS_URL: z.string().default(''),

    // Phase 38 — GDPR retention window for unconverted enquiry leads (days)
    RETENTION_LEAD_DAYS: z.coerce.number().int().positive().default(90),

    // EC-1 — Banks4All B4A-1 partner attestation (empty → fail soft, no badge)
    BANKS4ALL_ATTESTATION_BASE_URL: z.string().default(''),
    BANKS4ALL_PARTNER_TOKEN: z.string().default(''),

    /**
     * EC-15 — demo stack. When true: never send email/WhatsApp outbound; ignore
     * SMTP/EMAIL_PROVIDER/WhatsApp tokens even if set (compose also blanks them).
     */
    DEMO_MODE: bool(false),

    // Phase 39 — error tracking (empty → fail-soft noop reporter)
    SENTRY_DSN: z.string().default(''),

    /** K EC 1.26 — provisional valuation band (stub comparables; not OMI yet). */
    VALUATION_BAND_ENABLED: bool(false),

    /**
     * EC-22 — Analisi Aste analysis/upload surface. Default false (dark).
     * When false, analysis endpoints return 404.
     */
    ASTE_ANALYSIS_ENABLED: bool(false),
    /**
     * EC-36 — internal preview on production VPS while public flag stays off.
     * Routes/API work only for authenticated users on ASTE_INTERNAL_PREVIEW_EMAILS.
     */
    ASTE_INTERNAL_PREVIEW: bool(false),
    /** EC-36 — comma-separated Keycloak emails (case-insensitive). Empty ⇒ preview inert. */
    ASTE_INTERNAL_PREVIEW_EMAILS: z.string().default(''),
    /**
     * EC-22 — days before submitted/failed aste analyses (and MinIO objects) are purged.
     * Default 365 — COUNSEL PENDING (LGL-1).
     */
    ASTE_DOCS_RETENTION_DAYS: z.coerce.number().int().positive().default(365),
    /**
     * EC-23 — internal AI service base (compose network). Used by aste pipeline only.
     * Empty → pipeline fails when claiming work (flag must stay off until configured).
     */
    AI_URL: z.string().default('http://ai:8000'),
    /**
     * EC-23 — shared secret for AI `/aste/*` routes (X-EC-Internal). Empty rejects calls.
     */
    AI_INTERNAL_TOKEN: z.string().default(''),
    /** EC-23 — pipeline poll interval ms (default 10s). */
    ASTE_PIPELINE_POLL_MS: z.coerce.number().int().positive().default(10_000),
    /** EC-23 — per-document OCR HTTP timeout ms (default 10 min). */
    ASTE_OCR_TIMEOUT_MS: z.coerce.number().int().positive().default(600_000),
    /** EC-23 — extract HTTP timeout ms (default 5 min). */
    ASTE_EXTRACT_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),
    /** EC-23 — embed HTTP timeout ms (default 2 min). */
    ASTE_EMBED_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    /** EC-24 — translate HTTP timeout ms (default 2 min). */
    ASTE_TRANSLATE_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    /** EC-25 — grounded chat answer HTTP timeout ms (default 2 min). */
    ASTE_CHAT_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
    /** EC-25 — max user questions per analysis per UTC day. */
    ASTE_CHAT_Q_PER_ANALYSIS_DAY: z.coerce.number().int().positive().default(20),
    /** EC-25 — max user questions per user per UTC day. */
    ASTE_CHAT_Q_PER_USER_DAY: z.coerce.number().int().positive().default(60),
    /** EC-23 — max pipeline attempts before failed (default 2). */
    ASTE_PIPELINE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(2),
    /** EC-23 — stale processing reclaim after this many ms (default 30 min). */
    ASTE_PIPELINE_STALE_MS: z.coerce.number().int().positive().default(1_800_000),

    /**
     * EC-S-T06 — seller onboarding / seller_profile routes.
     * Default false. Enable only after signed T05 Layer 1 + version set.
     */
    SELLER_ONBOARDING_ENABLED: bool(false),
    /**
     * EC-S-T06 — informativa version id stored on acceptance.
     * Empty ⇒ API refuses seller_profile inserts (GDPR gate).
     */
    INFORMATIVA_SELLER_VERSION: z.string().default(''),
    /**
     * EC-S-T10 — Bunny CDN publish path. Keep false until T05 Bunny DPA executed.
     * When false, MEDIA_ORIGIN=bunny is also refused for new listing uploads (MinIO only).
     */
    MEDIA_CDN_ENABLED: bool(false),
    /**
     * EC-S-T12 — perceptual duplicate enforcement.
     * false = flag-only (log moderation event, allow upload); true = block DUPLICATE.
     */
    IMAGE_DUPDETECT_ENFORCE: bool(false),
    /**
     * EC-S-T19 — rate limits for unverified sellers (hard 429).
     * Soft-parse: invalid/missing → defaults (no boot-throw). Art. 6(1)(b) — not LIA-gated.
     */
    SELLER_MAX_ACTIVE_LISTINGS: z.preprocess((v) => {
      if (v === undefined || v === null || v === '') return 5;
      const n = Number(v);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return 5;
      return n;
    }, z.number().int().positive().default(5)),
    SELLER_MAX_UPLOADS_PER_DAY: z.preprocess((v) => {
      if (v === undefined || v === null || v === '') return 20;
      const n = Number(v);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return 20;
      return n;
    }, z.number().int().positive().default(20)),
    /**
     * EC-S-T14 — Verified Owner routes.
     * Default false. Enable only after T05 Layer 1 + §6.3 counsel boxes.
     */
    VERIFIED_OWNER_ENABLED: bool(false),
    /** Validity window (months) after VERIFY before system EXPIRE. Default 12 (T05 memo). */
    VERIFIED_OWNER_VALIDITY_MONTHS: z.coerce.number().int().positive().default(12),
    /**
     * EC-S-T18 — private-seller document checklist (P6).
     * Default false until T05 §6.3 counsel. Independent of fascicolo.
     */
    SELLER_CHECKLIST_ENABLED: bool(false),
    /**
     * EC-S-T20 — seller enquiry inbox.
     * Default false until G1 (onboarding) + counsel gates for seller dashboard.
     */
    SELLER_INBOX_ENABLED: bool(false),
    /**
     * EC-S-T25 — in-portal enquiry messaging (seller↔buyer thread replies).
     * Default false until T05 §6.5 answered. Routes 404 when off.
     * Inbox list exposes messagingEnabled so web needs no NEXT_PUBLIC_* for the composer.
     */
    SELLER_MESSAGING_ENABLED: bool(false),
    /**
     * EC-S-T21/T22 — seller-conducted viewings + open-house capacity.
     * Default false. Seller `/seller/...` viewing routes 404 when off.
     * Existing public/agent viewing routes are unaffected.
     */
    SELLER_VIEWINGS_ENABLED: bool(false),
    /**
     * EC-S-T23 — seller listing analytics (own-listing aggregates).
     * Default false. Routes 404 unless SELLER_ONBOARDING_ENABLED is also on.
     * T24 nudges share this flag.
     */
    SELLER_ANALYTICS_ENABLED: bool(false),
    /**
     * EC-S-T27 — premium seller tier (subscriptions → entitlements / quota raises).
     * Default false. When off, quota path ignores seller_subscription (env floor only).
     * Checkout for plan key `seller_premium` is refused while off.
     */
    SELLER_PREMIUM_ENABLED: bool(false),
    /**
     * EC-S-T26 — listing boost (flat-fee featured). Default false.
     * When off: checkout/UI hidden; existing active boosts still ranked + labelled.
     */
    LISTING_BOOST_ENABLED: bool(false),
    /** Optional Stripe Price IDs for fixed 7d/30d boost products (flat fee). */
    STRIPE_PRICE_BOOST_7D: z.string().default(''),
    STRIPE_PRICE_BOOST_30D: z.string().default(''),
    /** EC-27 — optional Stripe Price IDs for Aste credit packs (1/3/10 credits). */
    STRIPE_PRICE_ASTE_CREDITS_1: z.string().default(''),
    STRIPE_PRICE_ASTE_CREDITS_3: z.string().default(''),
    STRIPE_PRICE_ASTE_CREDITS_10: z.string().default(''),
    /**
     * EC-S-T28/T29 — neutral partner directory (notai/geometri/APE/photographers).
     * Default false. Monetised referral variants wait for G3 row 9.
     */
    PARTNER_DIRECTORY_ENABLED: bool(false),
    /** Runtime Nominatim base for T08 address resolve (reuse migration geocoder). */
    NOMINATIM_URL: z.string().default('https://nominatim.openstreetmap.org/search'),
    GEOCODER_USER_AGENT: z.string().default('EasyCasaAPI/1.0 (ops@easycasaita.com)'),

    /**
     * K EC 4.1 — internal CRM. Default false for local/CI/demo.
     * §1.6 Q2a consent applied 2026-08-02 — production may set true
     * (docs/legal/crm-controller-responsibility.md).
     */
    CRM_ENABLED: bool(false),
    /** Dormant seeker anonymisation window (months). Default confirmed with Q2a consent. */
    CRM_DORMANT_RETENTION_MONTHS: z.coerce.number().int().positive().default(24),

    /** K EC 1.29 — HMAC pepper for SmartLink daily unique-view hashes (no raw IP stored). */
    SHARE_VIEW_HMAC_SECRET: z.string().min(16).default('dev-smartlink-view-secret-change-me'),

    /**
     * EC-ANALYTICS-1 — Tier 0 collector. Default off.
     * Turn on together with NEXT_PUBLIC_WEB_ANALYTICS_ENABLED only after the
     * informativa section is live.
     */
    WEB_ANALYTICS_ENABLED: bool(false),
    /** Drop the beacon when Sec-GPC or DNT is set. Default on. */
    ANALYTICS_HONOR_GPC: bool(true),
    /**
     * EC-ANALYTICS-1 F2 — when true, listing_analytics_daily.views is replaced
     * by the rollup's listing.view counts and recordListingView() does not increment.
     * Leave false until the bot/real ratio has been read for 14 days.
     */
    LISTING_VIEWS_FROM_WEB_ANALYTICS: bool(false),
    WEB_ANALYTICS_SITE: z.string().default('easycasaita.com'),
    WEB_ANALYTICS_ORIGINS: z
      .string()
      .default('https://easycasaita.com,https://www.easycasaita.com'),

    AGENCY_PUBLIC_NAME: z.string().default('Easy Casa Italy'),
    AGENCY_PUBLIC_EMAIL: z.string().default('info@easycasaita.com'),
    AGENCY_PUBLIC_PHONE: z.string().default(''),
  })
  .superRefine((cfg, ctx) => {
    const stripeKey = cfg.STRIPE_SECRET_KEY.trim();
    if (stripeKey.startsWith('sk_live_') && !cfg.GO_LIVE_PAYMENTS_ACK) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STRIPE_SECRET_KEY'],
        message:
          'Live Stripe key (sk_live_*) refused: set GO_LIVE_PAYMENTS_ACK=true only after counsel sign-off',
      });
    }
    if (cfg.PAYMENTS_ENABLED) {
      if (!stripeKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PAYMENTS_ENABLED'],
          message: 'PAYMENTS_ENABLED requires STRIPE_SECRET_KEY (use sk_test_* in test mode)',
        });
      }
      if (!cfg.STRIPE_WEBHOOK_SECRET.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['STRIPE_WEBHOOK_SECRET'],
          message: 'PAYMENTS_ENABLED requires STRIPE_WEBHOOK_SECRET for signed webhooks',
        });
      }
    }

    // When provider stubs / test auth are off, OIDC must be fully configured.
    if (cfg.ALLOW_PROVIDER_STUBS || cfg.EC_TEST_AUTH) return;
    for (const key of ['OIDC_ISSUER', 'OIDC_AUDIENCE', 'OIDC_JWKS_URL'] as const) {
      if (!cfg[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} is required when ALLOW_PROVIDER_STUBS/EC_TEST_AUTH are not true`,
        });
      }
    }
  });

export type ApiConfig = z.infer<typeof Schema>;
/** Alias used by Phase 33 seam adapters / `@InjectConfig()`. */
export type AppConfig = ApiConfig;

let cachedProcessEnv: ApiConfig | null = null;

/** Parse API env. Memoizes when reading `process.env` (Phase 33 boot gate). */
export function loadApiConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  if (env === process.env && cachedProcessEnv) return cachedProcessEnv;
  const parsed = Schema.parse(env);
  if (env === process.env) cachedProcessEnv = parsed;
  return parsed;
}

/** Drop memoized process.env parse — used by boot-check after seeding test env. */
export function resetConfigCache(): void {
  cachedProcessEnv = null;
}

/**
 * Live config view. Proxied so `resetConfigCache()` + re-load picks up new env
 * without every call site switching to `loadApiConfig()`.
 */
export const apiConfig: ApiConfig = new Proxy({} as ApiConfig, {
  get(_target, prop) {
    const cfg = loadApiConfig();
    const value = cfg[prop as keyof ApiConfig];
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(cfg) : value;
  },
});
