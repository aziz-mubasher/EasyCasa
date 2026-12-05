# Contact actions — Book a call and WhatsApp

**EC-CONTACT-1.** Public buttons on Easy Casa Italia. T04 rows touched: none of 10–12. The buttons do not collect an offer, a *proposta*, or a *caparra*, and they do not advise on a negotiation.

## Flag

`CONTACT_ACTIONS_ENABLED=true` renders the buttons. The default in the image is off. Both this flag and `NEXT_PUBLIC_EC_WA_NUMBER` are Docker build args for `web`. Rebuild `web` after changing either one. The running container also receives `CONTACT_ACTIONS_ENABLED` from `.env`.

`NEXT_PUBLIC_EC_WA_NUMBER` is digits only, no `+`. Empty or invalid hides the WhatsApp button. There is no fallback to `WHATSAPP_BUSINESS_NUMBER` or to any other number. The number this repo already uses for that line is `393793306605` (`.env.example`, `VOICE_CALLBACK_NUMBERS`, `packages/shared` `EASY_CASA_VOICE_E164`, and the Contatti `wa.me` href).

`393792749294` is the Banks4All / NIB line. It is refused even if pasted into the variable.

Ci chiami opens `https://wa.me/call/<digits>` whenever the WhatsApp number is set. Meta documents that format and says desktop WhatsApp does not open it: [Call button messages and deep links](https://developers.facebook.com/docs/whatsapp/cloud-api/calling/call-button-messages-deep-links).

`NEXT_PUBLIC_EC_PHONE` is reserved for a future staffed landline. Unset hides the `tel:` link. The WhatsApp number is not a phone line.

## Where it mounts

One layout wraps the public locale pages: `apps/web/app/[locale]/layout.tsx`. The floating launcher is `ContactActionsFloat` in that layout.

Easy Legenda is a separate Next.js app and a separate deploy. The repository is `aziz-mubasher/legenda`. The host is `legenda.easycasaita.com`. The layout that wraps its public pages is `apps/web/app/[locale]/layout.tsx` in that repository. The buttons for that host are added there (pull request #54). The `/aste` and `/aste/guida` pages in this repository are the Easy Casa aste surface, not that host. A hostname that starts with `legenda.` is still treated as Easy Legenda if this image is ever served under that name.

The report view is `/aste/analisi/[id]/report`, where `AsteReportChat` is mounted from `AsteReportPage`. Both buttons are hidden on `/aste/analisi`, `/aste/lab`, `/admin`, `/owner`, `/seller`, `/pagamento`, `/account` and `/auth`, and on any path ending in `/report` or `/fascicolo`. There is no EL Assist widget in this repo, so the buttons are not placed inside another chat header.

## Book a call

The public form already exists at `/{locale}/prenota-chiamata`. The button links there with `product` and `lang`. Easy Legenda also sets `motivo=easy-legenda`, which the form already accepts. The form creates a callback request. It does not confirm a slot by itself. The buttons are Prenota chiamata, Ci scriva, and Ci chiami. The only lines under them are “Lun–Ven 9:00–21:00” and “WhatsApp 24 ore”. Ci chiami opens `https://wa.me/call/<digits>` whenever the WhatsApp number is set.

## Analytics

Events go through the existing beacon (`sendEvent` → `POST /api/collect`): `contact_open`, `contact_whatsapp_click`, `contact_call_click`. Props are `product`, `locale`, `page_type`, and when relevant `placement` and `target`. “Chiama su WhatsApp” sends `contact_call_click` with `target=whatsapp_call`. A listing id is not stored on these events.

## Who answers a text on this number

`docs/ec-chat-train-1.md` and the header of `docs/whatsapp-channel.md` say that since 22 Nov 2026 Meta delivers +39 379 330 6605 only to the ElevenLabs front desk (`agent_4101m7mysnsyfv7v1bwh9gjp0r7b`) and its language assistants. The Nest webhook at `/whatsapp/webhook` is still in the API, and it still has a 6605 signature branch, but those docs say this number is no longer sent there. This PR does not change either path. A smoke test should expect the ElevenLabs front desk, not the Nest language-picker journey.
