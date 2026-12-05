# Contact actions — Book a call and WhatsApp

**EC-CONTACT-1.** Public buttons on Easy Casa Italia and the Easy Legenda pages that live in this repo. T04 rows touched: none of 10–12. The buttons do not collect an offer, a *proposta*, or a *caparra*, and they do not advise on a negotiation.

## Flag

`CONTACT_ACTIONS_ENABLED=true` renders the buttons. The default is off, and the value is read when the web image is built. Rebuild `web` to change it. Leave it off until the phone smoke test has passed.

`NEXT_PUBLIC_EC_WA_NUMBER` is digits only, no `+`. Empty, invalid, or one of the denied lines hides the WhatsApp button. There is no fallback to `WHATSAPP_BUSINESS_NUMBER` or to any other number.

`NEXT_PUBLIC_EC_PHONE` is an optional staffed `tel:` link. Unset hides it.

Denied lines, even if pasted into those variables: `393793306605` and `393792749294`. The repo’s `.env.example` names `393792749294` as the Banks4All number. `393793306605` is the EasyCasa voice line elsewhere in this repo; these buttons still refuse it.

## Where it mounts

One layout wraps the public locale pages: `apps/web/app/[locale]/layout.tsx`. The floating launcher is `ContactActionsFloat` in that layout.

Easy Legenda is not a second app. `legenda.easycasaita.com` is linked as another host. The Legenda pages in this repo are `/aste` (home and FAQ) and `/aste/guida` (procedure). A host whose name starts with `legenda.` is treated as Easy Legenda for the prefill.

The report view is `/aste/analisi/[id]/report`, where `AsteReportChat` is mounted from `AsteReportPage`. Both buttons are hidden on `/aste/analisi`, `/aste/lab`, `/admin`, `/owner`, `/seller`, `/pagamento`, `/account` and `/auth`, and on any path ending in `/report` or `/fascicolo`. There is no EL Assist widget in this repo, so the buttons are not placed inside another chat header.

## Book a call

The public form already exists at `/{locale}/prenota-chiamata`. The button links there with `product` and `lang`. Easy Legenda also sets `motivo=easy-legenda`, which the form already accepts. The form creates a callback request. It does not confirm a slot by itself.

## Analytics

Events go through the existing beacon (`sendEvent` → `POST /api/collect`): `contact_open`, `contact_whatsapp_click`, `contact_call_click`. Props are `product`, `locale`, `page_type`, and when relevant `placement` and `target`. A listing id is not stored on these events.
