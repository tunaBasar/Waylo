# ORG-SUSPEND-0101: what stops when operations suspends a company (01.01.2027)

Source of the state: auth-service `organizations.status`, read by every service through `/internal/organizations`
(`active-ids` or the batch lookup). Suspend: `POST /api/admin/organizations/{id}/suspend` (reason). Lift it:
`POST /api/admin/organizations/{id}/reinstate` (new, SUSPENDED -> ACTIVE, reason). Nothing is deleted, no customer is
touched automatically: operations decides per paid order.

| Part | Suspended | Cache / auth down |
|---|---|---|
| hotel search, page, city box, quote | hidden / 404 / refused (already before) | 30 s cache, fail closed |
| hotel hold from a quote taken before | refused `HOTEL_NOT_BOOKABLE` (new) | 30 s, fail closed |
| car offers, branch list, hold | hidden / refused (already before, `Sellability.orgSellable`) | direct lookup, fail closed |
| bus offers, hold | hidden / refused (already before) | direct lookup, fail closed |
| tour list, places, page, hold | hidden / 404 / 409 (new, `ActiveOrganizations`) | 30 s, last answer 60 s, then nothing on sale |
| payment of an open order or cart (intent, confirm, share, hosted page) | 422 `SUPPLIER_SUSPENDED` for HOTEL/CAR/BUS/TOUR items (new, `SupplierStatus`) | 30 s, last answer 60 s, then 422 `SUPPLIER_STATUS_UNAVAILABLE` |
| paid orders | stay valid, customer sees them | |
| staff | RESERVATION_READ only (orders, arrivals, requests); no redeem, no own sale, no management, no money (new in `AccessService`) | |
| payouts | refused (`PayoutAccess.requireActive`, FINANCE_READ not granted) | |
| trip ideas | built from the hotel/bus/flight searches, so filtered with them | |

Not changed: price alert mails (crm/notification) are not filtered by company status; flights are sold by the platform
seller and not checked. Live: `scripts/test-org-suspend.py`.
