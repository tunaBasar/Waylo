# Infra review: api-gateway, config-service, discovery-service, compose

Fixed in this pass: gateway `gateway` actuator endpoint removed, order-create and voucher-redeem rate limits, `%00` rejected, infra ports bound to 127.0.0.1. Since then (2026-11-14): Eureka and config-service HTTP basic auth, env-driven CORS. Items marked ~~struck~~ are fixed.

## Prioritized open items

1. ~~**Eureka and config-service have no authentication**~~ FIXED 2026-11-14: spring-security HTTP basic on both (`/actuator/health` permitted), creds from EUREKA_USER/EUREKA_PASSWORD and CONFIG_USER/CONFIG_PASSWORD, all clients updated, compose uses dev-only `:-dev-...` defaults (set real values in .env for any shared deployment). Unauthenticated `/eureka/apps` and `/application/default` return 401. Original finding:
   `discovery-service/src/main/resources/application.yml:1-21` and `config-service/src/main/resources/application.yml:1-20` have no security starter. Anyone on the docker network can register a fake instance (traffic hijack via `lb://`) or read `/application/default`. Now bound to localhost on the host, so only containers reach them.
   Fix: Spring Security basic auth on both, creds via `:?` env, update every `defaultZone` and config import. Open decision: do now or accept network isolation for MVP.
2. ~~Config-service health `show-details: always`~~ fixed by coordinator (`when-authorized`).
3. **Rate-limit client IP is the TCP peer** (medium for prod). `api-gateway/.../application.yml` `waylo.gateway.trust-forwarded-for: false`. Spoofed X-Forwarded-For is correctly ignored (verified live). Behind a real LB/CDN all users share one IP and one bucket. Decision: when a trusted proxy exists, set true only if the proxy overwrites XFF.
4. Real Gmail address as default for MAIL_USERNAME removed by coordinator (compose + notification application.yml now default empty; .env keeps the value). Still open: `notification-service application.yml` `from:` address is the same mailbox (user decision: keep or use a domain sender).
5. **0.0.0.0 bindings**: `docker-compose.yml:152` (gateway 8080) and frontend `:706` (3000). Intended per brief. Postgres/redis/pgadmin/config/eureka were changed to 127.0.0.1 in the file but take effect only when those containers are next recreated (not restarted now, per rules).
6. Rate limit fails open when Redis is down (`AuthRateLimitFilter.java` onErrorResume). Deliberate. Limits are per IP, fixed window, in-gateway only: new order/voucher limits (30/min/IP each) are tunable via `waylo.gateway.order-create-per-minute` and `voucher-redeem-per-minute`. Per-user limits are not implemented.
7. ~~CORS hardcoded~~ FIXED 2026-11-14: origins from `WAYLO_CORS_ORIGINS` (comma list, default `http://localhost:3000,http://localhost:8081`), credentials kept. Remaining: `allowed-headers: "*"` and a real prod origin list must be set per environment. Exposed headers: `X-Total-Count`, `X-Waylo-Partial` (08.12, flight search says "DUFFEL" when Duffel did not answer; carries no data, only lets the browser show the partial-results note).
8. Gateway path check rejects any `;`, `//`, `%2e`, `%2f`, `%5c`, `\`, `%00`. Note this also rejects legitimate encoded slashes in IDs. Acceptable.
9. Eureka self-preservation is disabled (`discovery-service application.yml:16`): good for dev, evicts instances on network blips in prod. Dashboard `/` is open (200) on localhost only.
10. `/api/admin/**` and `/api/organizations/**` catch-all routes go to auth-service; authorization is by downstream role checks, gateway only verifies token. `/api/admin/orders` etc. have specific routes first. Verified spoofed ADMIN header without token yields 401.

## Public routes (no token), all GET unless noted
- `/api/auth/**`: login/register/refresh etc. (rate limited).
- `/actuator/health`: liveness, details only when authorized.
- `/api/hotels`, `/api/flights`, `/api/airports`, `/api/seat-inventory`, `/api/flight-offers`, `/api/flight-places`, `/api/car-branches`, `/api/car-offers`, `/api/bus-terminals`, `/api/bus-sales-status`, `/api/bus-trips` and `/seats`, `/api/cancellation-policies`, `/api/service-fees/FLIGHT`: read-only catalog/search. Optional identity forwarded if a valid access token is present.
- OPTIONS: CORS preflight.
- `POST /api/payments/hosted/callback` (IYZICO-CONTRACT.md 3.1): the hosted payment page sends the customer's browser
  here with a form field `token`; no JWT, no identity. It trusts nothing but the token: the result is read from the
  provider by token, checked (signature, conversationId, basketId, amounts, items) and the answer is a 303 to the
  session's stored return URL (allow-listed at checkout: the web result page, `waylo://`, `exp://` only outside prod).
- `GET /api/payments/test-checkout/{sessionId}` (3.7): the TEST hosted mode's page; payment-service answers 404 unless
  `waylo.payments.test.hosted=true` (only `scripts/docker-compose.hosted-test.yml` sets it).
- Everything else needs a valid access token (`typ=access`, issuer `waylo-auth`). Refresh tokens rejected (verified live). `/api/actuator/*`, `/internal/**` return 404/401 from outside (no route; verified live). Note `/actuator/info` is public (200) and harmless.

## Search engines and link previews (D131)
- `WAYLO_PUBLIC_INDEXING` (frontend, default `false`): without `true` every page answers `X-Robots-Tag: noindex, nofollow`
  (src/proxy.ts), robots.txt is `Disallow: /` and the sitemap is empty. Set `true` only on the real production site.
  It is read at request time, one image serves test and production. scripts/check-prod-config.sh fails when the
  default is not `false`.
- `WAYLO_PUBLIC_URL` (frontend, from `WAYLO_APP_BASE_URL` in prod): absolute addresses in previews, canonical tags, sitemap.
- `API_INTERNAL_URL`: the server-side reads of previews and sitemap (1.5 s timeout, cached: previews minutes, sitemap hours;
  a failed read gives the plain title, never an error page).
- Photos in previews use `NEXT_PUBLIC_API_URL`, so the public gateway address must serve `/api/hotels/*/media/*` and
  `/api/tours/*/photos/*` to link preview robots.

## Checked and fine
- X-User-Id/Email/Role/X-Internal-Token stripped on every request (unit tests plus live).
- All services expose only `health,info`; `/actuator/env|heapdump|configprops` 404 via gateway.
- (INTERNAL_API_TOKEN retired, signed service tokens only); healthchecks and memory limits present on all; saga orchestrator is under `profiles: ["legacy-saga"]`.
- Secrets in git: no private keys or real secrets found. Only `.env.example` (placeholders) and `${ENV}` references with no defaults. Not exhaustive for binary or history. `.env` is untracked. No rotation needed from this scan.
- 2026-12-08 (live gate verify88): pricing-service `AdminRoleFilter` let any signed-in user GET `/api/admin/**`
  (campaigns, campaign promo codes, tax rates); writes were already admin-only. Fixed: every method but OPTIONS needs
  `X-User-Role: ADMIN` (AdminRoleFilterTest). The customer-facing reads live outside `/api/admin`
  (`/api/pricing/preview`, `/api/open-tickets/me`, `/api/service-fees/{vertical}`). Other services' admin reads
  checked the same day: payment, package-booking and bus answer 403 to a customer.
- 2026-12-08: flight-service `AdminWriteFilter` and seat-inventory `SeatAccessFilter` leave every GET under
  `/api/flights`, `/api/airports` and `/api/seat-inventory` open on purpose. Checked the reads: flights, schedules,
  airports, seat maps, seat counts; `FlightSeatResponse` carries seat number, type, price and `available` only (no
  holder id), so no personal data is exposed. Writes stay admin-only; seat holds need a customer id and refuse ADMIN;
  `/api/admin/kafka-dlt` is admin-only for every method. Fixed the same day: `/api/flights/schedules` and everything
  below it (the admin schedule list, inactive schedules and cabin set-up included) is now admin-only for every method
  except OPTIONS (401 without `X-User-Id`, 403 for non-ADMIN, `AdminWriteFilterTest`); the other `/api/flights` and
  `/api/airports` GETs stay public.
