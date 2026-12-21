# Environment Variables

Copy `.env.example` to `.env` and fill in real values. `.env` is git-ignored.
Whenever you add a variable in code, add it here and to `.env.example`.

| Variable | Used by | Notes |
|---|---|---|
| STAGING_DOMAIN | Caddy / Traefik | Public hostname, e.g. `easycasaita.com`. Use `localhost` for local dev with Caddy. |
| POSTGRES_USER / _PASSWORD / _DB | db, api | Database credentials. |
| DATABASE_URL | api, migration | Full Postgres connection string. |
| REDIS_URL | api | Cache / queues. |
| MEILI_MASTER_KEY / MEILI_URL | api, meilisearch | Search engine. |
| MINIO_ROOT_USER / _PASSWORD / MINIO_BUCKET / S3_ENDPOINT | api, minio | Object storage (local / fallback). |
| MEDIA_ORIGIN | api | `minio` (default) or `bunny` — listing image write target. |
| BUNNY_STORAGE_ZONE / BUNNY_STORAGE_PASSWORD | api | Bunny Storage Zone name + access key. Required when `MEDIA_ORIGIN=bunny`. Never commit password. |
| BUNNY_STORAGE_ENDPOINT / BUNNY_S3_REGION | api | Bunny S3 endpoint — use regional host e.g. `https://de-s3.storage.bunnycdn.com` (global `storage.bunnycdn.com` is rewritten from region). |
| BUNNY_CDN_BASE | api | Pull Zone base, e.g. `https://cdn.easycasaita.com`. |
| BUNNY_STREAM_LIBRARY_ID | web | Bunny Stream library id for marketing intro embeds. Public (appears in the iframe URL). |
| BUNNY_STREAM_API_KEY | web | Stream library API key. Server-only (`/home-intro.json`, `/sell-privately-intro.json`, `/for-buyers-intro.json` on `web`). Collections: home `5c2223c8-…`, sell-privately `910c1b99-…`, for-buyers `ca446c67-…` (en/it/es/ur/pa/hi/bn/ar). Never `NEXT_PUBLIC`. |
| MEDIA_PRIVATE_BASE | api | Private `users/` doc URLs. Empty + bunny → API media proxy (not the public CDN). |
| API_PORT / WEB_PORT / AI_PORT | apps | Internal ports. |
| NODE_ENV | apps | `production` on the VPS. |
| RESTIC_REPOSITORY / RESTIC_PASSWORD | backup.sh | Optional offsite backups. |

## Phase 1 — migration variables
| Variable | Used by | Notes |
|---|---|---|
| WP_DB_HOST / _PORT / _USER / _PASSWORD / _NAME | migration | WordPress MySQL (read-only). |
| WP_TABLE_PREFIX | migration | Usually `wp_`. |
| WP_LISTING_POST_TYPE | migration | Custom post type of listings (from wp-audit). |
| WP_PERMALINK_BASE | migration | Old permalink base for redirect map. |
| WP_UPLOADS_BASE_URL | migration | Base URL of WP media. |
| GEOCODER / NOMINATIM_URL / GEOCODER_USER_AGENT | migration | Geocoding provider + polite UA. |
| MEDIA_PUBLIC_BASE | api, migration | Public base for **listing** media URLs. MinIO: `https://easycasaita.com/api/media/file`. Bunny: `https://cdn.easycasaita.com` (or set `BUNNY_CDN_BASE`). See `docs/media-hosting.md`. |
| S3_REGION | migration / api | MinIO region (any value; path-style). |

## Phase 2 — auth
| Variable | Used by | Notes |
|---|---|---|
| EC_TEST_AUTH | api | `true` only with `NODE_ENV=test` — trusts `x-dev-*` headers in vitest. **Never** on VPS. |
| ALLOW_PROVIDER_STUBS | api | Allows empty PSP/SdI/AML/RLI seams and optional OIDC at boot (local/CI). **Off** in pilot/production. |
| OIDC_ISSUER / OIDC_AUDIENCE / OIDC_JWKS_URL | api | Real Keycloak settings. **Required** when stubs/test-auth are off. |
| WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_OTP_TEMPLATE | api | Meta Cloud API. OTP template default name `easycasa_otp` (auth; separate from utility). Empty → OTP email fallback / no sends. |
| WHATSAPP_OTP_TEMPLATE_LANG / WHATSAPP_GRAPH_VERSION | api | Defaults `it` / `v21.0`. Also used as language for Phase C utility templates. |
| WHATSAPP_VERIFY_TOKEN | api | Meta webhook `hub.verify_token` for `GET /whatsapp/webhook`. |
| WHATSAPP_APP_SECRET | api | `X-Hub-Signature-256` on `POST /whatsapp/webhook`. Empty → **403 fail closed** (EC-17). |
| WHATSAPP_INBOUND_OPS_EMAIL | api | EC-17/19 ops alert target. Empty → `AGENCY_PUBLIC_EMAIL`. |
| WA_INBOUND_RETENTION_DAYS | api | EC-17 hard-delete window for `wa_inbound_messages` (default `90`). **COUNSEL TO CONFIRM.** |
| WA_INBOUND_EMAIL_FORWARD | api | EC-19. `true` → legacy body-bearing ops email. Default `false` → subject-line alert + admin link only (no bodies). |
| WA_INTAKE_ENABLED | api | EC-WA-INTAKE-1 scripted intake. Default `false` — the existing journey answers. |
| WA_INTAKE_SUMMARY_ENABLED | api | EC-WA-INTAKE-1 internal consultant summary (Anthropic, already used by the desk). Default `false`. The summary module cannot send WhatsApp. |
| WA_CONSULTANT_REPLY_ENABLED | api | EC-WA-INTAKE-2. Default `false`. When on, the first consultant message silences the bot (language keyword and media refusal still run) and moves the lead to `contacted`. |
| WA_TRANSLATE_ASSIST_ENABLED | api | EC-WA-INTAKE-2 translate assist. Default `false`. The translate module cannot import the sender. |
| WA_CALL_REQUESTS_ENABLED | api | EC-WA-INTAKE-2 `wa_call_requests`. Default `false`. The public booking form is unchanged. |
| WA_INTAKE_RETENTION_DAYS | api | Hard-delete `wa_intake_leads` and their `wa_call_requests` after this many days. Default `30` (AZM, 10 Nov 2026). Inbound messages stay on `WA_INBOUND_RETENTION_DAYS`. |
| WA_LEAD_ASSIGN_ALERT_MIN | api | Working minutes (Europe/Rome) a lead may stay `new` before an ops alert. Default `120`. |
| WA_LEAD_WINDOW_ALERT_H | api | Clock hours after assign with no outbound before an ops alert. Default `20`. |
| WA_LEAD_ALERTS_ENABLED | api | Default off. On: roster emails, in-admin alerts, 06:00–22:00 Europe/Rome. |
| WA_LEAD_ALERT_RECIPIENTS | api | Fallback only when the alert roster is empty. Empty means no email. |
| WA_LEAD_DETAIL_ALERT_EMAIL | api | One mailbox. Receives the lead’s details as soon as the lead is saved. Empty means off. Stays on until this value is cleared. |
| WA_LEAD_DETAIL_ALERT_UNTIL | api | Optional ISO time. When set, the detail email stops at this instant. Empty means no deadline. |
| STAFFED_CALL_LOCALES | api | Call languages the desk can confirm. Default `it,en,es`. The other intake locales show the call-language note. |
| ADMIN_PUBLIC_URL | api | EC-19 base URL for inbound alert links (default `https://admin.easycasaita.com`). |
| WA_HANDLE_SECRET | api | EC-19a HMAC secret for opaque `wa_handle` routing (min 16). **Required at boot** — no silent fallback. Rotation breaks open `#whatsapp/<handle>` deep-links only — re-open from the list (do not blame the viewer). **Log every rotation** in the table below. |
| WHATSAPP_VIEWING_*_TEMPLATE / WHATSAPP_ENQUIRY_RECEIVED_TEMPLATE | api | K EC 8.7 Phase C utility templates. Empty name → skip that WhatsApp channel (email/in-app still run). |
| WHATSAPP_PUBLIC_SITE_URL | api | K EC 7.4 session CTA for leftover `open_listings` taps (default `https://easycasaita.com`). Easy Legenda uses `https://legenda.easycasaita.com`. Not a secret. |
| WHATSAPP_BUSINESS_NUMBER | api | Optional E.164 display on the Hub Connection tab. Empty hides it. **Never** the Banks4All number. |
| ELEVENLABS_WEBHOOK_SECRET | api | EC-CALLBACKS-1 HMAC for `POST /voice/callbacks/webhook`. Empty rejects every delivery. Header `ElevenLabs-Signature`, 30-minute tolerance. |
| DESK_TO_EASYCASA_SECRET | api | HMAC for `Authorization: Bearer` on `/api/desk/voice-callbacks`. Empty rejects every desk call. A different value from any other line. |
| ELEVENLABS_API_KEY | api | ElevenLabs `xi-api-key`. Superadmin Listen streams the recording and does not store it. The same key loads `#whatsapp/live` and sends the follow-up template on the live number. Empty disables both. |
| ELEVENLABS_API_BASE_URL | api | Default `https://api.elevenlabs.io`. |
| WA_VOICE_IN_ENABLED | api | Transcribe inbound WhatsApp voice notes (`audio.voice`) shorter than 30 seconds. Longer notes stay media and are not sent to ElevenLabs. Default `false`. |
| WA_VOICE_REPLY_ENABLED | api | Allow pre-rendered voice replies. Default `false`. |
| WA_VOICE_REPLY_LOCALES | api | Comma list of locales whose clips AZM has listened to. Default empty. |
| ELEVENLABS_STT_API_KEY | api | Speech-to-text scoped key for Scribe. Not the playback key. Empty disables transcription. Zero-retention mode is not requested, because this account rejects it. Customer copy: transcribed by ElevenLabs as our processor; we delete the audio immediately after transcription. Do not say the provider never stores it. |
| ELEVENLABS_STT_MODEL | api | Default `scribe_v2`. |
| WA_VOICE_MAX_BYTES | api | Default 16777216 (16 MB). Larger voice notes are not transcribed. |
| WA_VOICE_CLIP_BASE_URL | api | Public HTTPS base for non-personal clip files. Meta fetches the link. |
| CALL_RECORDING_RETENTION_DAYS | api | No default. Unset or invalid means call recordings are not copied. Set with counsel. |
| EC_CALL_AGENT_IDS | api | Comma-separated ElevenLabs agent ids whose post-call webhooks may be stored. Default `agent_4101m7mysnsyfv7v1bwh9gjp0r7b`. Any other agent is counted and discarded. |
| WA_CONSULTANT_VOICE_ENABLED | api | Speak a consultant reply when the customer's latest message is a voice note. Default `false`. |
| ELEVENLABS_TTS_API_KEY | api | Text-to-speech scoped key for consultant replies and the offline render tool. Not the Scribe key. Empty disables runtime speech. `enable_logging=false` is sent and is not a zero-retention guarantee. The audio is not stored. |
| ELEVENLABS_TTS_MODEL_RUNTIME | api | Default `eleven_v3`, the same model as the pre-rendered clips. AZM changes it after a latency check. |
| WA_CONSULTANT_VOICE_MAX_CHARS | api | Spoken characters. Default 1500. Over this, the reply is text only. |
| WA_CONSULTANT_TTS_MONTHLY_CHAR_CAP | api | Default 300000. At the cap, replies are text only. |
| ELEVENLABS_PRONUNCIATION_DICTIONARY_ID | api | Optional. Empty sends consultant speech without the pronunciation dictionary. |
| ELEVENLABS_PRONUNCIATION_DICTIONARY_VERSION_ID | api | Optional version id paired with the dictionary. |
| WHATSAPP_LIVE_PHONE_NUMBER_ID | api | Easy Casa Italia WhatsApp phone number id. Default `1448737268325965`. Not a secret. |
| WHATSAPP_LIVE_AGENT_ID | api | ElevenLabs front-desk agent for that number. Default `agent_4101m7mysnsyfv7v1bwh9gjp0r7b`. |
| EC_CONSULT_LINE_ENABLED | api | **6605 text auto-reply.** Default `false`. Must stay off until Meta grant + cut-over. |
| EC_CONSULT_DRY_RUN | api | Default `true`. When on, plans/log replies; never calls Graph send. |
| EC_CONSULT_INBOX_SOURCE | api | `elevenlabs` (default) or `webhook` for `#whatsapp/live` primary list. |
| EC_CONSULT_WABA_ID | api | Scuola Video WABA for 6605. Default `1139868405295155` (disabled until subscribed). |
| EC_CONSULT_PHONE_NUMBER_ID | api | 6605 phone id. Default `1448737268325965`. |
| META_6605_TOKEN | api | Graph token for WABA `1139868405295155`. Empty → KB sync + send no-op. |
| WHATSAPP_6605_APP_SECRET | api | Webhook HMAC for 6605 line (Easy Casa Italy app). Empty → 6605 POSTs rejected unless Easycasaita secret matches. |
| ELEVENLABS_KB_READ_KEY | api | Read-only ConvAI key for KB docs `u3uED8EeEjWCpdXZK05z` + `Rjd2JDRoArsWMHvcQn4T`. |
| GOOGLE_GENERATIVE_AI_KEY | api | Gemini API for EC Consult text model (when dry-run off). |
| EC_CONSULT_GEMINI_MODEL | api | Default `gemini-2.0-flash` (align with voice stack at go-live). |
| VOICE_CALLBACK_NUMBERS | api | Comma-separated E.164 numbers the intake accepts. Default `+393793306605,+390308995528` (WhatsApp 6605 and DIDWW 030 899 5528). Any other called number is logged and ignored. |
| WHATSAPP_CALLBACK_ACK_TEMPLATE / WHATSAPP_CALLBACK_CONFIRM_TEMPLATE / WHATSAPP_CALLBACK_OWNER_TEMPLATE | api | Utility template names. Empty → caller gets one session-text attempt (Meta’s 24h window opens on an inbound message, not on a call); owner alert falls back to email. |
| PHONE_OTP_PEPPER | api | SHA-256 pepper for OTP hashes (min 16 chars). |
| ANTHROPIC_API_KEY | api | K EC 7.3 — Claude Messages API for `#whatsapp` drafts + inbound simple-English translate. Empty → feature off (503). **Never auto-sends.** Not a Nest boot secret. |
| ANTHROPIC_MODEL | api | Default `claude-sonnet-5-5`. `claude-sonnet-4-5` was retired on the Claude API on 30 November 2026. |
| ANTHROPIC_BASE_URL | api | Default `https://api.anthropic.com`. |

### WhatsApp Nest secrets (ops preflight — six)

These six are the Nest-loaded secrets. `WHATSAPP_WABA_ID` is an account id, not a secret. Default `61588757714987` (Easycasaita, AZM 10 Nov 2026). The API reads template approval from it. If that node rejects `message_templates`, the API reads the account attached to `WHATSAPP_PHONE_NUMBER_ID`. Sends still use the phone number id.

| # | Variable | Role |
|---|---|---|
| 1 | `WHATSAPP_TOKEN` | Cloud API permanent token |
| 2 | `WHATSAPP_PHONE_NUMBER_ID` | Phone number ID (same app as token) |
| 3 | `WHATSAPP_VERIFY_TOKEN` | Webhook `hub.verify_token` |
| 4 | `WHATSAPP_APP_SECRET` | `X-Hub-Signature-256` |
| 5 | Template name(s) | OTP + utility template **names** (language is a send param, not extra secrets) |
| 6 | `WA_HANDLE_SECRET` | EC-19a opaque list/detail routing HMAC |

**No secret dumps.** `docker compose config`, `env`, and `printenv` render the **full** resolved environment for that service — treat any one of them as having exposed every secret above (and siblings), not just the key you meant to inspect. That is what forced a prior rotation. Length-check inside the container only: `docker compose exec api sh -c 'echo ${#WHATSAPP_TOKEN}'` — never echo the value.

Full gate checklist: `docs/runbooks/whatsapp-cloud-ops-preflight.md`. Live inbound smoke (phone → auto-reply → forge → DSAR): `docs/runbooks/whatsapp-inbound-smoke.md`.

#### `WA_HANDLE_SECRET` rotation log

Record the date whenever this secret changes. A 404 on a bookmarked `#whatsapp/<handle>` after a rotation is expected — re-open from the inbound list.

| Rotated (UTC date) | Operator | Notes |
|---|---|---|
| 2026-07-31 | — | Initial production set (EC-19a ship). Fill operator after live inbound smoke. |

| Variable | Used by | Notes |
|---|---|---|
| KEYCLOAK_HOSTNAME | keycloak (VPS) | Public hostname (default `auth.easycasaita.com`). |
| KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD | keycloak (VPS) | Bootstrap admin — set on VPS only; never commit. |
| KEYCLOAK_DB | keycloak (VPS) | Postgres database name (default `keycloak`; created by `infra/postgres/init/02-keycloak-db.sql`). |
| NEXT_PUBLIC_OIDC_ISSUER / NEXT_PUBLIC_OIDC_CLIENT_ID | web (build) | PKCE client for seeker sign-in (`easycasa-web`). Baked at image build. |
| NEXT_PUBLIC_MAP_STYLE | web (build) | MapLibre basemap style JSON URL (default: OpenFreeMap Liberty — keyless, OSM data). **Rebuild web** after changing. |
| NEXT_PUBLIC_VALUATION_BAND_ENABLED | web (build) | Show the provisional market valuation band on listing detail and add-listing price step. Must match API `VALUATION_BAND_ENABLED`. Rebuild web after changing. |
| VALUATION_BAND_ENABLED | api | Serve `GET /listings/:slug/valuation-band` and `POST /avm/band`. Uses OMI cache when populated, else stub comparables. Default `false`. |
| NEXT_PUBLIC_ASTE_ANALYSIS_ENABLED | web (build) | EC-22 — show dark `/[locale]/aste/analisi` upload UI. Must match API `ASTE_ANALYSIS_ENABLED`. Default `false` (redirects to `/aste`). **Docker build ARG** (`apps/web/Dockerfile` + `infra/docker-compose.yml`). |
| NEXT_PUBLIC_ASTE_INTERNAL_PREVIEW | web (build) | EC-36 — mount analisi routes for internal preview while public flag stays off. Requires server allowlist (`ASTE_INTERNAL_PREVIEW_EMAILS` on web runtime). Default `false`. **Docker build ARG**. |
| ASTE_ANALYSIS_ENABLED | api | EC-22 — authenticated `/aste/analyses*` endpoints. Default `false` → **404**. EC-26 admin `/admin/aste*` is **not** gated by this flag. |
| ASTE_INTERNAL_PREVIEW | api + web (runtime) | EC-36 — allowlist-gated internal preview on prod while public flag stays off. Default `false`. |
| ASTE_INTERNAL_PREVIEW_EMAILS | api + web (runtime) | EC-36 — comma-separated Keycloak emails (case-insensitive). Empty ⇒ preview inert. |
| ASTE_DOCS_RETENTION_DAYS | api | EC-22 — purge aged submitted/failed analyses + MinIO objects (default `365`). **COUNSEL PENDING (LGL-1)**. |
| AI_INTERNAL_TOKEN | api + ai | EC-23 — shared secret for AI `/aste/*` (`X-EC-Internal`). Empty → Nest cannot call; AI rejects. |
| ASTE_PIPELINE_POLL_MS | api | EC-23 — worker poll interval (default `10000`). |
| ASTE_OCR_TIMEOUT_MS | api | EC-23 — per-doc OCR HTTP timeout (default `600000` = 10 min). |
| ASTE_EXTRACT_TIMEOUT_MS | api | EC-23 — extract HTTP timeout (default `300000`). |
| ASTE_EMBED_TIMEOUT_MS | api | EC-23 — embed HTTP timeout (default `120000`). |
| ASTE_TRANSLATE_TIMEOUT_MS | api | EC-24 — translate HTTP timeout (default `120000`). |
| ASTE_CHAT_TIMEOUT_MS | api | EC-25 — chat answer HTTP timeout (default `120000`). |
| ASTE_CHAT_Q_PER_ANALYSIS_DAY | api | EC-25 — max user questions per analysis per UTC day (default `20`). |
| ASTE_CHAT_Q_PER_USER_DAY | api | EC-25 — max user questions per user per UTC day (default `60`). |
| ASTE_PIPELINE_MAX_ATTEMPTS | api | EC-23 — max claim attempts before `failed` (default `2`). |
| ASTE_PIPELINE_STALE_MS | api | EC-23 — reclaim `processing` older than this (default `1800000` = 30 min). |
| SHARE_VIEW_HMAC_SECRET | api | Pepper for SmartLink daily unique-view SHA-256 hashes (min 16 chars). **No raw IP or visitor id stored** — see `docs/smartlink-view-tracking.md`. |
| AGENCY_PUBLIC_NAME / AGENCY_PUBLIC_EMAIL / AGENCY_PUBLIC_PHONE | api | Public agency block on SmartLink pages. |
| VITE_OIDC_ISSUER / VITE_OIDC_CLIENT_ID | admin (build) | Admin SPA PKCE (`easycasa-admin`). Required — there is no client-side auth bypass. |
| EXPO_PUBLIC_OIDC_ISSUER / EXPO_PUBLIC_OIDC_CLIENT_ID | mobile | PKCE client for Expo (`easycasa-app`). |
| OIDC_ROLES_CLAIM | api | Dot path to roles in JWT (default `realm_access.roles`). |

## Phase 3 — web / search
| Variable | Used by | Notes |
|---|---|---|
| API_URL | web (server) | Internal API base for server components (e.g. `http://api:4000`). |
| NEXT_PUBLIC_API_URL | web (browser) | Public API base behind Traefik/Caddy (e.g. `https://easycasaita.com/api`). |
| MEILI_URL / MEILI_MASTER_KEY | api | Meilisearch host + key (Phase 0 compose). |

## Phase 4 — AI
| Variable | Used by | Notes |
|---|---|---|
| EMBEDDING_PROVIDER | ai | `hashing` (offline default), `openai`, or `local`. |
| EMBEDDING_MODEL / EMBEDDING_DIM | ai | Model + vector dim (1536 matches `listings.embedding`). |
| CHAT_PROVIDER / CHAT_MODEL | ai | `none` = grounded templated fallback; `openai` calls an LLM. |
| USE_LLM_NLQ | ai | Use LLM to parse NL queries instead of heuristics. |
| OPENAI_BASE_URL / OPENAI_API_KEY | ai | OpenAI-compatible endpoint (OpenAI, Ollama, TEI, LiteLLM). |
| AI_RATE_LIMIT_PER_MIN | ai | Per-client cap on assistant calls. |
| ASTE_EXTRACT_HTTP_TIMEOUT | ai | EC-23 — LLM extract HTTP timeout seconds (default `180`). |
| VALORE_STIMA_MIN_PREZZO_BASE_RATIO | ai | EC-33 — reject `valore_stima` below this fraction of `prezzo_base` when both known (default `0.01` = 1%). |
| ASTE_STIMA_MICROCHUNK_ENABLED | ai | EC-34 — when `true` (default), run one focused perizia micro-chunk LLM pass if main extract leaves `economics.valore_stima` not found and a perizia doc exists. |
| AI_URL | web (server) | Internal AI base (e.g. `http://ai:8000`). |
| NEXT_PUBLIC_AI_URL | web (browser) | Public AI base (e.g. `https://easycasaita.com/ai`). |

## Phase 5 — billing / notifications
| Variable | Used by | Notes |
|---|---|---|
| STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET | api | Stripe server key + webhook signing secret. Empty = billing disabled safely. **Live keys (`sk_live_*`) refuse boot unless `GO_LIVE_PAYMENTS_ACK=true`.** |
| PAYMENTS_ENABLED | api | `true` enables fixed-fee catalog checkout + Stripe PaymentIntents (test mode first). Requires `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`. Default `false`. |
| PAYMENTS_DEV_WEBHOOK | api | `true` allows unsigned JSON `POST /payments/webhook` outside production only. Default `false`. Ignored when `NODE_ENV=production` (unsigned POST is 404). |
| GO_LIVE_PAYMENTS_ACK | api | Explicit human ack before accepting `sk_live_*`. Default `false`. |
| PAYMENTS_SUCCESS_URL / PAYMENTS_CANCEL_URL | api | Redirect targets for embedded checkout return (web success/cancel pages). |
| NEXT_PUBLIC_PAYMENTS_ENABLED | web (build) | Shows pay path on `/pricing`. Must match API `PAYMENTS_ENABLED`. Rebuild web after changing. |
| WEB_ANALYTICS_ENABLED | api | Tier 0 collector. Default `false`. Stores nothing and still answers 204 while off. Turn on with the web flag only after privacy section 10 is live. See `docs/runbooks/web-analytics.md`. |
| NEXT_PUBLIC_WEB_ANALYTICS_ENABLED | web (build) | Default `false`. Baked into the client. Rebuild the web image to change it. |
| CONTACT_ACTIONS_ENABLED | web (build) | EC-CONTACT-1. Default `false`. Off renders nothing. Passed as a `web` build arg with `NEXT_PUBLIC_EC_WA_NUMBER`. Rebuild `web` to change either. |
| NEXT_PUBLIC_EC_WA_NUMBER | web (build) | Digits only, no `+`. Easy Casa Italia / Easy Legenda WABA. The repo’s display number is `393793306605` (`WHATSAPP_BUSINESS_NUMBER`, voice callbacks, Contatti). Empty or invalid hides the button. No fallback. The Banks4All line `393792749294` is refused. |
| CONTACT_WA_CALL_ENABLED | web (build) | Default `false`. When `true` and the WhatsApp number is set, adds “Chiama su WhatsApp” (`https://wa.me/call/<digits>`). Meta: desktop clients do not open this link. |
| NEXT_PUBLIC_EC_PHONE | web (build) | Optional future staffed landline, digits only. Empty hides the `tel:` link. Do not put the WhatsApp number here. |
| ANALYTICS_HONOR_GPC | api | Default `true`. `Sec-GPC: 1` or `DNT: 1` stores nothing. |
| LISTING_VIEWS_FROM_WEB_ANALYTICS | api | Default `false`. Do not flip until the bot/real ratio is reported. |
| WEB_ANALYTICS_SITE | api | Site label inside the daily hash. Default `easycasaita.com`. |
| WEB_ANALYTICS_ORIGINS | api | Comma-separated Origins accepted by the collector. |
| STRIPE_PRICE_ASTE_CREDITS_1 / _3 / _10 | api | EC-27 — optional Stripe Price IDs for Aste credit packs (1/3/10 full-report unlocks). Empty → test-mode `price_data` fallback. Requires **payments on** and analysis access (public **or** EC-36 preview allowlist). Live `sk_live_*` checkout refused while `ASTE_ANALYSIS_ENABLED=false`. |
| NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY | web (build) | Stripe `pk_test_*` / `pk_live_*` for Payment Element. Never commit real keys. |
| BILLING_SUCCESS_URL / BILLING_CANCEL_URL | api | Checkout redirect targets. |
| CURRENCY | api | Default charge currency (e.g. `eur`). |
| SMTP_URL / NOTIFY_FROM | api | Email transport (console fallback when unset). |
| CORS_ORIGINS | api | Comma-separated browser origins (public site + `app.` shell). |

## Phase 6 — cutover / observability
| Variable | Used by | Notes |
|---|---|---|
| NEXT_PUBLIC_SITE_URL | web | Canonical site URL for sitemap/robots/JSON-LD (e.g. `https://easycasaita.com`). |
| ACME_EMAIL | caddy (local profile) | Let's Encrypt contact for the Phase 6 Caddy build. |
| GRAFANA_ADMIN_PASSWORD / PG_EXPORTER_DSN | observability overlay | Optional Prometheus/Grafana stack. |

## Phase 7 — universal app (Expo)
| Variable | Used by | Notes |
|---|---|---|
| EXPO_PUBLIC_API_BASE_URL | mobile | API base (e.g. `https://easycasaita.com/api`). |
| EXPO_PUBLIC_OIDC_ISSUER | mobile | Keycloak issuer for PKCE (`easycasa-app` public client). |
| EXPO_PUBLIC_OIDC_CLIENT_ID | mobile | Defaults to `easycasa-app`. |
| EXPO_PUBLIC_WEB_APP_URL | mobile | Hosted Expo web shell (`https://easycasaita.com/app`). |
| EXPO_TOKEN | CI / EAS | Optional — Expo access token for cloud native builds. |

## Phase 10 — orders + mandate (incarico)
| Variable | Used by | Notes |
|---|---|---|
| SIGNATURE_PROVIDER_URL / SIGNATURE_PROVIDER_KEY | api | Hosted FEA/QES provider. Empty → stub signing URLs (dev only). |
| SIGNATURE_WEBHOOK_SECRET | api | HMAC-SHA256 secret for `x-signature` on `POST /webhooks/signature`. Required when provider stubs are off. |

## Phase 12 — rentals (RLI) + AML/KYC
| Variable | Used by | Notes |
|---|---|---|
| RLI_CHANNEL_URL / RLI_CHANNEL_CREDENTIAL | api | Entratel/RLI-web telematic seam. Empty + `ALLOW_PROVIDER_STUBS` → stub protocollo; production must configure. |
| AML_SCREENING_URL / AML_SCREENING_KEY | api | PEP/sanctions screening. Empty + `ALLOW_PROVIDER_STUBS` → clean screen; otherwise fails safe (errors). |
| PSP_API_URL / PSP_SECRET_KEY | api | Phase 17 order PaymentIntents seam. Empty + `ALLOW_PROVIDER_STUBS` → stub client secret. |
| SDI_CHANNEL_URL / SDI_CHANNEL_KEY | api | Phase 17 SdI fattura transmission. Empty + `ALLOW_PROVIDER_STUBS` → stub protocollo. |
| EASYCASA_PIVA / EASYCASA_DENOMINAZIONE | api | Cedente on fattura elettronica (defaults to Easy Casa Ita). **Not** the published controller identity — auth theme / live footer use Mundida S.r.l. · IT04531990986 (`docs/runbooks/keycloak.md`). |

## Phase 22 / 30 — notification seams + ops
| Variable | Used by | Notes |
|---|---|---|
| PUSH_PROVIDER_URL | api | Optional push HTTP seam (alerts, enquiries, viewings). Empty → console transport. |
| EMAIL_PROVIDER_URL | api | Optional email HTTP seam alongside `SMTP_URL`. Empty → console / SMTP fallback. |
| KEYCLOAK_ADMIN / KEYCLOAK_ADMIN_PASSWORD | keycloak overlay | Only for `make keycloak` local OIDC — not used on Traefik VPS. |

## Phase 38 — GDPR retention
| Variable | Used by | Notes |
|---|---|---|
| RETENTION_LEAD_DAYS | api | Days before unconverted enquiry leads are anonymized (default `90`). |

## EC-1 — Banks4All attestation
| Variable | Used by | Notes |
|---|---|---|
| BANKS4ALL_ATTESTATION_BASE_URL | api | Origin for B4A-1 `GET /v1/attestations/:token` (e.g. `https://portal.banks4all.eu`). Empty → fail soft. |
| BANKS4ALL_PARTNER_TOKEN | api | Bearer token matching Banks4All `B4A_PARTNER_TOKEN`. Empty → fail soft. |

## K EC 4.1 — Internal CRM
| Variable | Used by | Notes |
|---|---|---|
| CRM_ENABLED | api | Default `false` (local/CI/demo). §1.6 Q2a **consent applied** 2026-08-02 — production may set `true`. See `docs/legal/crm-controller-responsibility.md`. |
| CRM_DORMANT_RETENTION_MONTHS | api | Dormant seeker anonymisation window (default `24`). Confirmed for enablement with Q2a consent; counsel may refine later. |

## EC-15 — Demo environment
| Variable | Used by | Notes |
|---|---|---|
| DEMO_MODE | api | `true` on demo stack only. Forces email noop (ignores SMTP/HTTP), disables WhatsApp Cloud send. Compose also blanks outbound secrets. |
| NEXT_PUBLIC_DEMO_MODE | web (build) | Permanent Italian demo banner + `robots` disallow + meta noindex. |
| DEMO_DOMAIN | compose demo | Traefik host, default `demo.easycasaita.com`. See `.env.demo.example`. |

## Phase 39 — observability
| Variable | Used by | Notes |
|---|---|---|
| SENTRY_DSN | api | Sentry DSN for 5xx reporting. Empty → fail-soft noop (logs only). |
| PUSHGATEWAY_URL | backup-restore-drill.sh | Prometheus Pushgateway for backup freshness metrics. |
| CRITICAL_TABLES | backup-restore-drill.sh | Space-separated tables to verify after restore (default includes `consent_records`). |

## Phase 13 — admin console
| Variable | Used by | Notes |
|---|---|---|
| VITE_API_BASE_URL | admin (build) | API base for the SPA (e.g. `https://easycasaita.com/api`). |
| VITE_OIDC_ISSUER / VITE_OIDC_CLIENT_ID | admin (build) | Required PKCE. Do **not** set any client auth bypass variable — absent, not false. |

## EC-S Phase 1 — seller listing (T06–T12)
| Variable | Used by | Notes |
|---|---|---|
| SELLER_ONBOARDING_ENABLED | api | Default `false`. Enable only after signed T05 Layer 1. Routes 404 when off. |
| INFORMATIVA_SELLER_VERSION | api | Version id stored on `seller_profile`. Empty ⇒ refuse onboarding insert. |
| MEDIA_CDN_ENABLED | api | Default `false` until Bunny DPA (T05). `MEDIA_ORIGIN=bunny` refused while false. **Live `true` as of PK-4 / K EC 1.55 (2026-08-15)** — listing masters on Bunny; `users/` private docs stay MinIO. **DPA cited 2026-08-15** (`docs/legal/vendors/bunny-dpa-2026-08-15.pdf`). See `docs/audits/EC-S-pk4-cdn-enablement.md`. |
| IMAGE_DUPDETECT_ENFORCE | api | Default `false` (flag-only week). When true, DUPLICATE uploads are blocked. |
| SELLER_MESSAGING_ENABLED | api | Default `false`. EC-S-T25 enquiry thread messages (`GET/POST /enquiries/:id/messages`) return 404 when off. Inbox list includes `messagingEnabled` so web needs no `NEXT_PUBLIC_*`. Enable after T05 §6.5. |
| SELLER_MAX_ACTIVE_LISTINGS | api | Default `5`. Hard 429 on listing create when seller has this many **published** listings. Art. 6(1)(b) — not LIA-gated. Soft-parse invalid → default. |
| SELLER_MAX_UPLOADS_PER_DAY | api | Default `20`. Hard 429 on media upload/confirm/presign per Europe/Rome calendar day. Soft-parse invalid → default. |
| NOMINATIM_URL / GEOCODER_USER_AGENT | api | Runtime geocode for `POST /omi/resolve` (T08). |

## EC-S Phase 2 — Verified Owner (T14–T16)
| Variable | Used by | Notes |
|---|---|---|
| VERIFIED_OWNER_ENABLED | api | Default `false`. VO routes 404 when off. **Live `true` as of PK-1 / K EC 1.54 (2026-08-15)** — see `docs/audits/EC-S-pk1-vo-enablement.md`. |
| VERIFIED_OWNER_VALIDITY_MONTHS | api | Default `12`. Sets `expires_at` on VERIFY (T05 retention window). Live value: `12`. |
| SELLER_CHECKLIST_ENABLED | api | Default `false`. T18 private-seller checklist (P6); not fascicolo. |

## EC-S Phase 3 — seller inbox (T20)
| Variable | Used by | Notes |
|---|---|---|
| SELLER_INBOX_ENABLED | api | Default `false`. Seller enquiry inbox (`/seller/enquiries`) returns 404 when off. Enable after G1. |
| NEXT_PUBLIC_SELLER_INBOX_ENABLED | web (build) | EC-S-T20 — show `/[locale]/seller/enquiries` inbox UI. Must match API `SELLER_INBOX_ENABLED`. Default `false` → route 404. **Must be a Docker build ARG** (`apps/web/Dockerfile` + `infra/docker-compose.yml` `web.build.args`) — runtime `.env` alone does not bake Next `NEXT_PUBLIC_*`. |

## EC-S Phase 3 — seller viewings (T21–T22)
| Variable | Used by | Notes |
|---|---|---|
| SELLER_VIEWINGS_ENABLED | api | Default `false`. Seller-conducted viewings + open-house capacity routes (`/seller/...`) return 404 when off. Public/agent viewing routes unchanged. |

## EC-S Phase 3 — seller analytics (T23/T24)
| Variable | Used by | Notes |
|---|---|---|
| SELLER_ANALYTICS_ENABLED | api | Default `false`. T23 seller listing analytics **and** T24 nudges (shared flag). Also requires `SELLER_ONBOARDING_ENABLED`. Routes 404 when either flag is off. |

## EC-S Phase 4 — premium seller tier (T27)
| Variable | Used by | Notes |
|---|---|---|
| SELLER_PREMIUM_ENABLED | api | Default `false`. T27 premium seller tier (subscriptions → entitlements/quota raises + VO queue priority). When off, quota uses env floor only (ignores `seller_subscription`); `GET /seller/entitlements` 404s; checkout for plan key `seller_premium` is refused (404). Entitlements always read the local webhook-maintained `seller_subscription` row — never live Stripe (staleness ≈ webhook SLA). Reuses the existing Stripe subscription rail unchanged (see `docs/billing.md`) — no rail extension was needed. |

## EC-S Phase 4 — listing boost (T26)
| Variable | Used by | Notes |
|---|---|---|
| LISTING_BOOST_ENABLED | api | Default `false`. T26 listing boost checkout/UI. When off, purchase paths 404; **existing active boosts still ranked + labelled**. |
| STRIPE_PRICE_BOOST_7D | api | Optional Stripe Price ID for fixed 7-day boost (flat fee). Empty → Checkout `price_data` with fixed cents from shared `BOOST_FLAT_PRICE_CENTS`. |
| STRIPE_PRICE_BOOST_30D | api | Optional Stripe Price ID for fixed 30-day boost (flat fee). |

## EC-S Phase 4 — partner directory (T28/T29 + PP-1)
| Variable | Used by | Notes |
|---|---|---|
| PARTNER_DIRECTORY_ENABLED | api | Default `false`. T28/T29 partner directory + G3 paid placement. When off, public + partner self-serve APIs → **404**; web page tolerates dark API. |
| *(plans row)* `partner_directory_placement` | api/db | PP-1 flat listing fee. Migration `0065` seeds empty `stripe_price_id`. **Backfilled 2026-08-15 (live):** `price_1U4dyaD5t2lALalHXqDTLh8k` (€49.00 one-time) + `price_cents=4900` — see `docs/audits/EC-S-pp1-stripe-price-backfill.md`. Revise via new Stripe Price + SQL UPDATE (Prices are immutable). |
