# Waylo Channel API v1

Status: D123 section 4.4. For the developer who connects a hotel program to Waylo. Waylo does not name, endorse or
claim a connection to any third party product; any program that speaks HTTPS and JSON can use this API.

## Keys

- The organization owner creates keys on the partner page "Kanal bağlantısı". A key is shown **once**; Waylo stores
  only its SHA-256. Lost key: create a new one and revoke the old one.
- Format: `wlc_<16 hex>_<43 characters>`. The first part (`wlc_<16 hex>`) is the public prefix shown in the list.
- A key reaches every hotel of its own organization and nothing else, and only with the permissions it was given:
  `AVAILABILITY_READ`, `AVAILABILITY_WRITE`, `RATES_READ`, `RATES_WRITE`, `RESERVATIONS_READ`.
- Send it in the `X-Api-Key` header. Do **not** send identity headers (`X-User-Id`, `X-User-Role`, `X-User-Email`,
  `X-Internal-Token`, `X-Service-Token`): the gateway removes them and the hotel service refuses a channel request that
  still carries one (`400 IDENTITY_HEADER_NOT_ALLOWED`). A user token in `Authorization` is ignored on these paths.
- Rate limit: 120 requests per minute per key (gateway, `waylo.gateway.channel-per-minute`). Over the limit:
  `429 RATE_LIMITED` with `Retry-After` in seconds.

## Responses and errors

Success: `{"data": ...}` (reservations add `nextCursor` when there are more). Error:
`{"error": {"code": "...", "message": "..."}}`, messages in English.

| HTTP | code | meaning |
|---|---|---|
| 400 | `BAD_REQUEST`, `IDENTITY_HEADER_NOT_ALLOWED` | wrong parameters or body, forbidden header |
| 401 | `API_KEY_MISSING`, `API_KEY_INVALID`, `API_KEY_REVOKED` | no key, unknown or wrong key, revoked key |
| 403 | `PERMISSION_DENIED` | the key lacks the permission of this call |
| 404 | `NOT_FOUND` | hotel or room type does not exist for this key (also for other organizations' hotels) |
| 409 | `CONFLICT` | the same nights changed at the same moment, retry |
| 422 | `INVENTORY_BELOW_COMMITTED`, `STAY_DATE_OUT_OF_RANGE`, ... | a business rule refused the change |
| 429 | `RATE_LIMITED` | too many requests |

## Endpoints (base `/api/channel/v1`)

### `GET /hotels`
Hotels of the key's organization with room types (`id, code, name, maxOccupancy`) and rate plans (`id, code, name`).

### `GET /hotels/{hotelId}/availability?from=YYYY-MM-DD&to=YYYY-MM-DD` (AVAILABILITY_READ)
At most 366 days. One item per night that has a row:
`roomTypeId, date, allotment, outOfService, sold, available, stopSell`.
`sold` = held + confirmed on Waylo + sold by the hotel itself; `available = allotment - outOfService - sold`.

### `PUT /hotels/{hotelId}/availability` (AVAILABILITY_WRITE)
`{"items":[{"roomTypeId":"...","date":"2027-03-01","allotment":10,"outOfService":0,"stopSell":false}]}`, at most 400
items, all or nothing. Omitted fields stay unchanged. Allotment or out of service that would leave fewer rooms than
are already sold or held is refused with `422 INVENTORY_BELOW_COMMITTED` and the date in the message. Nights written
here are treated like manual entries: the automatic calendar rules do not overwrite them.

### `GET /hotels/{hotelId}/rates?from&to` (RATES_READ)
`roomTypeId, ratePlanId, date, occupancy, amount, currency`.

### `PUT /hotels/{hotelId}/rates` (RATES_WRITE)
`{"items":[{"roomTypeId","ratePlanId","date","occupancy","amount","currency"}]}`, at most 500 items, all or nothing.
The currency must be the hotel's currency.

### `GET /reservations?since=2027-01-01T00:00:00Z` or `?cursor=...` (RESERVATIONS_READ)
Waylo reservations of the organization's hotels that changed after `since`, oldest change first, 100 per page:
`id, hotelId, roomTypeId, ratePlanId, checkIn, checkOut, rooms, status (CONFIRMED | CANCELLED), amount, currency,
confirmedAt, cancelledAt, updatedAt`. `amount` is what the guest paid for the stay. Pass `nextCursor` back as `cursor`
until it is absent; keep the last `updatedAt` for the next poll. No guest personal data is returned.

## Example

```
curl -H "X-Api-Key: $WAYLO_KEY" "https://<waylo-host>/api/channel/v1/hotels"
```
