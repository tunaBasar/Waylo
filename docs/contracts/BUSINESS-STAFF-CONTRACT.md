# BUSINESS-STAFF-CONTRACT (D128)

Staff accounts for car rental, bus and travel agency partners. Until now those businesses had only the owner account, so a
conductor, a tour guide or the person at the car counter worked with the owner's password and saw earnings and the bank
account.

## 1. Role
- New role `ORGANIZATION_STAFF`, label "Çalışan", scope `ORGANIZATION` only (auth V19 adds it to the role CHECK and
  `chk_organization_staff_scope`).
- Only for `CAR_RENTAL`, `BUS` and `TRAVEL_AGENCY`. These organisations grant nothing else, hotels keep `HOTEL_OWNER`,
  `HOTEL_MANAGER` and `HOTEL_STAFF` and cannot grant `ORGANIZATION_STAFF` (400 in both directions).
- Only the `ORGANIZATION_OWNER` grants and revokes it (`POST/DELETE /api/organizations/{org}/role-grants`, `hotelId` empty).
  A revoke bumps the permission version, so it applies at once.
- Invitation as for hotels: the person registers at Waylo first, then the owner enters the e-mail.

## 2. Permissions (auth-service AccessService)
| Permission | Staff | Used by |
|---|---|---|
| RESERVATION_READ | yes | partner orders, support cases of the orders (read and answer) |
| RESERVATION_REDEEM | yes | QR scan (all types), bus boarding page |
| RENTAL_DESK (car) | yes (owner too) | rentals list, branches and cars to read, pick-up values, return with photos and amounts |
| BUS_DESK (bus) | yes (owner too) | trips list to read, passenger list |
| TOUR_DESK (agency) | yes (owner too) | tours and departures to read, participant list |
| FLEET_MANAGE, BUS_MANAGE, TOUR_MANAGE, FINANCE_READ, PACKAGE_MANAGE, HOTEL_*, ROOM_MANAGE | no | prices, fleet, trips and schedules, tours, seat blocks, documents, settings, earnings, payouts, bank account, team, cancelling a trip or a departure |

The desks are checked in the services (car-rental AuthGateway.requireRentalDesk, bus-service AuthGateway.requireBusDesk,
package-booking TourService.requireTourDesk). Everything else keeps its owner permission, so a staff request gets 403
from the service, not only a hidden menu entry.

## 3. Panel
- Menu "Ekip" for car, bus and agency owners: invite by e-mail, list, "Yetkiyi kaldır", one sentence what the role may do.
- A staff member sees only: Başlangıç, the desk page of his business (car: Kiralamalar), Siparişler, QR Okut, Destek.
- His start page: car: today's pick-ups and returns; bus: today's trips with the passenger list; agency: the next departures
  with the participant list.

## 4. Open
- Bus boarding page (worker butterfly) joins the staff menu when it is on master (its check already accepts RESERVATION_REDEEM).
