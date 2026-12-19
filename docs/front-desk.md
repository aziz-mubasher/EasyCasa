# Ayni Front Desk — Easy Casa adapter (Phase 1)

T04 rows: **4** (a person confirms a callback time) and **5** (message transport).
Rows **10–12** stay prohibited. This adapter stores contact-handling stages. It does
not collect offers, draft a *proposta*, handle *caparra*, or advise on negotiation.

Phase 0 survey: Front Desk stages live on `crm.contacts`. WhatsApp `wa_id` is an alias.

## Identity

- Desk and Sportello speak E.164 (`+39379…`).
- Easy Casa WhatsApp stores `wa_id` as digits with no `+`.
- The adapter converts at the boundary (`deskPhone`). A bare `39…` string is wa_id,
  not a local number for `toWaId`.

Phone stays non-unique. The 19 Dec 2026 duplicate group (last 4 `7341`) is not merged.
List returns the oldest contact for a number and reports `duplicateCount`.

## Stages

`new` · `qualified` · `owner_assigned` · `callback_booked` · `human_spoke` ·
`next_step_agreed` · `won` · `lost`

Won requires `wonType`. Lost requires `lostReason`. Auto `lost/unreachable` is off.

If `desk_stage` is null, list may show a **suggested** stage and does not write it:

| Source | Suggested stage |
|---|---|
| Callback `confirmed` | `callback_booked` |
| Callback `done` | `human_spoke` |
| Unconfirmed / no-answer / cancelled | not treated as booked |
| Conversation in the last 30 days, no booked/done callback | `new` |
| Older, no open mapped callback | hidden (`stage` null) |

Sportello 1a Italian labels are not reused.

## Auth

Same desk grant as `/api/desk/voice-callbacks`. HMAC `DESK_TO_EASYCASA_SECRET`.
Empty secret rejects every call. Banks4All never receives this secret.

## Routes

Mounted at `/api/desk/leads`.

| Method | Path | Who |
|---|---|---|
| GET | `/api/desk/leads` | agent, admin |
| GET | `/api/desk/leads/kpis` | agent, admin |
| GET | `/api/desk/leads/migration-dry-run` | admin |
| POST | `/api/desk/leads` | agent, admin |
| GET | `/api/desk/leads/:id` | agent, admin |
| PATCH | `/api/desk/leads/:id` | owner or admin |
| POST | `/api/desk/leads/:id/stage` | owner or admin |
| POST | `/api/desk/leads/:id/won` | owner or admin |
| POST | `/api/desk/leads/:id/lost` | owner or admin |
| POST | `/api/desk/leads/:id/assign` | admin |

## Fields the desk must never receive

- `crm.b4a_referrals.band_max_cents`, `holder_initials`, attestation amounts
- `wa_intake_leads.closed_reason`, including `handed_to_professional`
- transcripts, audio, recording object keys
- credit, income, codice fiscale

A contact with a Banks4All referral row shows only `Transferred to Silvi`.

## Migration

Apply `migration/sql/0087_front_desk_leads.sql`. The file adds columns and fills
`desk_e164` from stored phones. It does not write stages. Use the admin dry-run
before any later apply.

## Out of this PR

Desk shell, Leads Center UI, Banks4All `Lead` fields, Meta Lead Ads, Easy Casa
recording playback, duplicate merge.
