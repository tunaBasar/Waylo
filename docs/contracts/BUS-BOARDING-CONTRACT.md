# Bus boarding (D126, 01.01.2027)

Asked by the bus company twice: a booking of three passengers has one QR code and nobody can tell who really got on.

## 1. What the conductor sees
- New partner page `/partner/bus/boarding`: today's and tomorrow's trips (departure from 6 hours ago to 36 hours ahead),
  then one trip's list: seat, name, boarding and alighting stop, a big "Bindi" button per passenger (at least 56 px, one
  hand on a phone). On top "12 yolcunun 9'u bindi".
- Tapping "Bindi" again takes the tick back while boarding is open for that passenger.
- V14 (z1 01.01.2027): next to "Bindi" a "Gelmedi" button. A row is Bindi, Gelmedi or nothing; setting one clears the
  other, tapping the set one again clears it. A passenger's special request shows as "Yolcu yardım istiyor: …" only.
- Boarding of a passenger is open until 30 minutes after the departure of **his** boarding stop. After that the row is
  read only and an unmarked passenger reads "Binmedi" ("Gelmedi" when marked so).
- The page says: "Bindi ve Gelmedi yalnız bilgi içindir: ödemeyi, iadeyi ve hak edişi etkilemez." Nothing in money,
  refunds, earnings or loyalty reads these columns. The order NO_SHOW job of package-booking keeps its own rule and never
  reads the conductor's "Gelmedi": the payment rule wins, the tick is information for the company.
- A tick that the server has not confirmed stays visible as waiting. A failed save shows "Kaydedilmedi, yeniden deneyin"
  on the row with a retry button, so a slow connection never loses a tick silently.
- Only CONFIRMED tickets are listed and counted. Cancelled tickets and unpaid holds are not passengers. V14: seats the
  company sold itself (active seat blocks) are listed as "Firma satışı" rows, ticked the same way and counted (the
  conductor counts everybody on the bus). "Hepsi bindi" stays per Waylo booking.

## 2. Scan
- The QR stays one per booking and is redeemed in package-booking-service exactly as today (money, escrow, loyalty
  unchanged; an already used code answers ALREADY_REDEEMED as today).
- Same way as the car pickup (DECISIONS-3112 1.1): after a successful BUS redeem, package-booking calls bus-service once
  per booking: `POST /internal/bus-bookings/{bookingId}/arrived {userId}`. With one passenger bus-service ticks him;
  with several it ticks nobody and answers the passenger count.
- Unlike the car pickup, a failure of this call does **not** roll the redeem back (boarding is information only): the
  redeem answer carries `bus.recorded=false` and the scan screen says "Biniş kaydedilmedi, listeden işaretleyin".
- The redeem answer gets `bus {bookingId, tripId, passengers, boarded, recorded}`. Several passengers: the scan screen
  opens the booking's passengers with "Hepsi bindi" and single ticks.

## 3. Data (bus-service, V13)
- `tickets.boarded_at TIMESTAMPTZ NULL`, `tickets.boarded_by UUID NULL`. Existing RLS of tickets applies.
- A tick is one statement `UPDATE tickets SET boarded_at = now, boarded_by = user WHERE id = ? AND boarded_at IS NULL
  AND status = 'CONFIRMED'`; taking back sets both to null. Two conductors ticking at once end with one tick, the first
  time and person stay. Repeating a tick is answered with the current state (idempotent, safe to retry).

- V14: `tickets.no_show_at/no_show_by`, `seat_blocks.boarded_at/boarded_by/no_show_at/no_show_by`, each pair null
  together and never both Bindi and Gelmedi (CHECK). Same single statements as above; seat blocks only while active.

## 4. Who
- BUS_MANAGE (company owner, reads the manifest today) or RESERVATION_REDEEM (the roles that scan today, also the
  conductor's restricted staff account) on a BUS organization. The boarding list has no identity numbers and no contact
  data, so the restricted account sees only what it needs.

## 5. Endpoints (`/api/bus-partner/organizations/{orgId}`, gateway route exists)
- `GET /boarding/trips`: `[{tripId, code, departureAt, route, passengers, boarded}]`
- `GET /trips/{tripId}/boarding`: `{tripId, code, departureAt, tripStatus, passengers, boarded, rows[{ticketId, bookingId,
  seatNo, passengerName, boardingStop, alightingStop, boardingAt, boardedAt, open, noShowAt, companySale}]}`; a company
  sale row has the seat block id as ticketId and bookingId null
- `PUT /tickets/{ticketId}/boarding {boarded}` or V14 `{state: BOARDED | NO_SHOW | NONE}` (state wins), V14
  `PUT /seat-blocks/{blockId}/boarding {state}`, and `PUT /bookings/{bookingId}/boarding {boarded}` ("Hepsi bindi"):
  the changed rows. 409 BOARDING_CLOSED after the window, 404 for another company's ticket.
