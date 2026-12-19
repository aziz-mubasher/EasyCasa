# Core API (Phase 2)

NestJS + Drizzle over the Phase 1 Postgres schema. OpenAPI at `/docs`
(externally `/api/docs` behind Caddy).

## Auth
- Global `JwtAuthGuard` verifies OIDC bearer tokens via JWKS; `@Public()` opts out.
- Global `RolesGuard` enforces `@Roles(...)`; `admin` passes everything.
- Production: `DEV_AUTH=false` + `OIDC_ISSUER` / `OIDC_AUDIENCE` / `OIDC_JWKS_URL`. Spoofable `x-dev-*` headers are **ignored**.
- Local dev only: `DEV_AUTH=true`, then send headers:
  `x-dev-user: u1`, `x-dev-roles: agent`, `x-dev-email: a@b.it`.
- Web + Expo seeker clients use Authorization Code + PKCE (`easycasa-web`, `easycasa-app`).

## Endpoints
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | /listings | public | Search + filters + geo bounds (page/pageSize) |
| GET | /listings/:slug | public | Listing detail |
| POST | /listings | seller/agent/partner/pro | Create draft |
| PATCH | /listings/:id | owner/admin | Update |
| POST | /listings/:id/publish | owner/admin | Publish |
| POST | /imports/casafari/preview | admin (or allowlisted importer) | Preview Casafari sharepage → drafts (see `docs/casafari-import.md`) |
| POST | /imports/casafari/create | admin (or allowlisted importer) | Create one draft listing + import ≤20 photos from Casafari |
| POST | /imports/casafari/create-many | admin (or allowlisted importer) | Bulk-create drafts from a Casafari share folder |
| GET | /categories, /regions | public | Taxonomy |
| GET | /me | authed | Current user (auto-provisioned) |
| GET | /agents/:slug | public | Agent profile |
| GET/POST/DELETE | /me/favorites[...] | authed | Favorites |
| GET/POST/PUT/DELETE | /me/saved-searches | authed | Saved searches + alert frequency (Phase 22) |
| POST | /listings/:id/enquiries | authed | Create enquiry (Phase 24) |
| GET | /me/enquiries | authed | Seeker's enquiries |
| GET | /me/inbound-enquiries | authed | Owner inbound enquiries |
| POST | /enquiries/:id/transition | authed | Advance enquiry lifecycle |
| POST | /enquiries/:id/convert | authed | Convert qualified enquiry → order |

| POST | /media/presign | seller+ | Presigned MinIO upload URL |
| POST | /media/confirm | seller+ | Record uploaded media |
| GET/POST/PATCH | /desk/leads[...] | desk grant | Ayni Front Desk leads (`docs/front-desk.md`) |
| GET | /admin/stats | admin | Listing counts by status |
| POST | /admin/listings/:id/archive | admin | Archive a listing |

## Geo search
`GET /listings?minLat&minLng&maxLat&maxLng` uses PostGIS
`ST_MakeEnvelope(...)::geography` against the GIST-indexed `location` column —
this powers the map "search this area". Scalar filters (price, bedrooms,
category/region slug, transaction type) combine with the bounds.

## Media flow (direct-to-MinIO)
1. `POST /media/presign` → `{ uploadUrl, key, publicUrl }`
2. Browser `PUT`s the file straight to MinIO (keeps large uploads off the API).
3. `POST /media/confirm` → inserts the `media` row at the next position.
