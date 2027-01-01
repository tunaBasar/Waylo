# Tour attendance (D147, 01.01.2027)

Asked by the guide (notes/feedback/2027-01-01/z3-rehber-2.md). Built like the bus boarding ticks (D126, BUS-BOARDING-CONTRACT.md).

## 1. What the guide sees
- On the departure's participant list (`/partner/tour/{id}/departures/{depId}`): per participant "Geldi" and "Gelmedi". A row
  is Geldi, Gelmedi or nothing; setting one clears the other, tapping the set one again clears it.
- On top "4 / 6 geldi" (", 1 gelmedi" when there are no-shows) and "Geldi ve Gelmedi yalnız bilgi içindir: ödemeyi,
  iadeyi ve hak edişi etkilemez."
- Open from 12 hours before to 12 hours after the departure time (Europe/Istanbul), 24 hours around it. Outside the window
  the column is read only; a write answers 422 `ATTENDANCE_CLOSED`.
- The participant's special request (D129, vertical TOUR, partner endpoint) shows under the name as "Özel istek: …".
- Staff and owner of the agency: permission `TOUR_DESK`, like the participant list.
- Information only: nothing in money, refunds, earnings or loyalty reads the table.

## 2. API (package-booking-service)
- `GET /api/partner/organizations/{orgId}/tours/{id}/departures/{departureId}/attendance` -> `{open, opensAt, closesAt,
  total, arrived, noShow, rows: [{holdId, passengerIndex, name, state, markedAt}]}`; only CONFIRMED holds count.
- `PUT` same path `{holdId, passengerIndex, state}` with state `ARRIVED`, `NO_SHOW` or null; answers the sheet. 404
  `PARTICIPANT_NOT_FOUND` for a hold of another departure, an unconfirmed hold or an index out of the passenger list.

## 3. Data (V56)
- `tour_attendance (id, hold_id, passenger_index, organization_id, state, marked_by, marked_at)`, unique per
  (hold, index), cascade with the hold. RLS like the other tenant tables: partner mode sees only its organizations.

## 4. KVKK
- The privacy text names it under "Hangi verileri hangi amaçla işliyoruz": "Tur katılımı: …".
