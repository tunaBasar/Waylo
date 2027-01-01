# D134: car return dispute case file

A support case with subject "Araç iadesi ve hasar" on an order is a dispute. Waylo records information only and moves no money.

## Who sees what
| | Customer | Company | Waylo |
|---|---|---|---|
| Return record (pickup/return photos, km, fuel, times, amounts by kind, note, versions, deposit rule) | as today (order page) | support page, "İade kaydı" | support page, case file |
| Normal messages | yes | yes | yes |
| "Firmaya sor" question (`kind=COMPANY_QUESTION`) and the answer (`COMPANY_ANSWER`, with photos) | yes | yes | yes |
| Internal note (`internal=true`) | no | no | yes |
| Outcome | yes | yes | yes |

## API (crm-service, V14)
- `POST /api/admin/support-cases/{id}/messages` `{ body, internal? }`: internal notes change no status and send no mail.
- `POST /api/admin/support-cases/{id}/company-question` `{ body }`: sets `companyAskedAt`, event `COMPANY_QUESTION` (mail to the company's owners and managers). 409 `SUPPORT_NO_COMPANY` without a company.
- `POST /api/partner/organizations/{org}/support-cases/{id}/photos` (multipart `file`, JPEG or PNG by the first bytes, metadata such as GPS removed with the rule of the car return photos, 5 MB, at most 12 unsent and 40 per case), then `POST .../messages` `{ body, photoIds }`. While `companyAskedAt` is set, the company's message is a `COMPANY_ANSWER` and clears it.
- Photo files: `GET /api/me|partner/.../support-cases/{id}/photos/{photoId}`, `GET /api/admin/support-cases/{id}/photos/{photoId}`. Customer and Waylo see sent photos only.
- `POST /api/admin/support-cases/{id}/outcome` `{ outcome: CUSTOMER_RIGHT|COMPANY_RIGHT|SETTLED, amount?, currency?, reason (5-1000) }`. `SETTLED` needs an amount (0 allowed). Event `DECIDED`: mail to the customer (as an answer) and the company. Can be changed while the case is open.
- `GET /api/admin/support-cases/disputes-waiting`: `{ count, oldestCreatedAt, caseIds }` of open disputes without an outcome older than 3 days. First row of "Bekleyen işler".
- `GET /api/admin/orders/{orderId}/car-returns` (package-booking-service): the case file finds the rental of the disputed item.

## How long the photos stay
Like the car return photos: nothing deletes them today. They stay in crm's database (`support_message_photos`) as long as the case does, and no job removes cases or return photos. A retention rule for both is open (decision needed, not built).

## Links
- Support case row: "Siparişi aç" (`/admin/bookings?q=<order no>`) and "Müşteriyi aç" (`/admin/customers?q=<e-mail>`).
- Customer row: "Siparişleri" and "Destek talepleri" with the same `?q=`.
- The support list order (createdAt desc, id) belongs to the paged list (yonetim lane).
