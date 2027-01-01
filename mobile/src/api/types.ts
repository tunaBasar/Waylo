/** Wire contracts, mirrored from frontend/src/lib/*.ts. No business logic here. */
import type { DuffelSegment, FareCondition, OfferBaggage } from '@/features/flights/duffel';
export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message: string | null;
  timestamp?: string;
  code?: string;
}

export interface AuthData {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
}

export interface Profile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  emailVerified: boolean;
  createdAt: string;
  /** DECISIONS-3112 9.3: "tr", "en" or null when the account never chose. */
  language?: string | null;
}

export interface Hotel {
  id: string;
  name: string;
  city: string;
  country: string;
  address: string;
  starRating: number;
  description: string | null;
  averageScore?: number | null;
  reviewCount?: number | null;
  coverMediaId?: string | null;
  /** Credit line of the cover photo (null for photos that need none). */
  coverCredit?: string | null;
  /** Cheapest offer for the searched stay (dated search only; absent on old servers). */
  cheapestOffer?: CheapestOffer | null;
  /** Map pin (HOTEL-MAP-CONTRACT 1); null when the partner has not set it. */
  latitude?: number | null;
  longitude?: number | null;
}

export interface CheapestOffer {
  totalAmount: number;
  currency: string;
  nights: number;
  roomTypeName?: string | null;
  ratePlanName?: string | null;
  mealPlan?: string | null;
  cancellationPolicy?: string | null;
  freeCancellationDaysBefore?: number | null;
}

export interface StayQuery {
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  childrenAges: number[];
}

export interface AvailableOffer {
  roomTypeId: string;
  roomTypeName: string;
  maxAdults?: number | null;
  maxChildren?: number | null;
  ratePlanId: string;
  ratePlanName: string;
  mealPlan: string;
  cancellationPolicy: string;
  freeCancellationDaysBefore: number | null;
  nights: number;
  currency: string;
  totalAmount: number;
  /** PERSONA-FIXES 13.2: who sleeps in which room (room order); absent on old servers. */
  roomGuests?: { adults: number; children: number }[] | null;
}

export interface Availability {
  hotelId: string;
  nights: number;
  offers: AvailableOffer[];
  emptyReason?: { code: 'NO_STOCK' | 'NO_PRICE_FOR_OCCUPANCY' | 'NO_ROOM_TYPE_FOR_GROUP'; date: string | null; largestRoomGuests?: number | null; freeRooms?: number | null; roomsNeeded?: number | null } | null;
  nextAvailableCheckIn?: string | null;
}

export interface Quote {
  quoteId: string;
  hotelId: string;
  /** sent by the server; D146 makes one-room quotes of the same room type and rate plan */
  roomTypeId: string;
  ratePlanId: string;
  roomTypeName: string;
  ratePlanName: string;
  mealPlan: string;
  cancellationPolicy: string;
  freeCancellationDaysBefore: number | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: number;
  adults: number;
  /** Children ages 0..17 of the offer (the server sends them; persona y9: they travel on with the plan). */
  childrenAges?: number[] | null;
  roomGuests?: { adults: number; children: number }[] | null;
  currency: string;
  totalAmount: number;
  expiresAt: string;
  expired: boolean;
}

export interface FlightOffer {
  /** i6: the hours at the departure and arrival airport (no zone) and their zones */
  departureLocal?: string | null;
  arrivalLocal?: string | null;
  departureZone?: string | null;
  arrivalZone?: string | null;
  offerId: string;
  supplier: string;
  flightNumber: string;
  airline: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
  cabin: string;
  currency: string;
  totalAmount: number;
  /** null on DUFFEL offers: never shown */
  availableSeats: number | null;
  expiresAt: string;
  /** Passengers the offer was priced for (1..9). totalAmount stays the per-passenger price. */
  adults?: number;
  /** totalAmount x adults. */
  groupTotal?: number;
  /** FLIGHT-CHILDREN-CONTRACT 1: children and lap infants the offer was priced for; groupTotal is for everyone. */
  children?: number;
  infants?: number;
  /** FLIGHT-CHILDREN-CONTRACT 8: fare of one child (INTERNAL, always filled); null on DUFFEL, missing from an old server. */
  childFare?: number | null;
  /** DUFFEL-ADAPTER-CONTRACT 2.5, all nullable (INTERNAL fills segments with one direct segment and international=false) */
  segments?: DuffelSegment[] | null;
  stops?: number | null;
  durationMinutes?: number | null;
  airlineIata?: string | null;
  airlineLogoUrl?: string | null;
  conditionsOfCarriageUrl?: string | null;
  international?: boolean | null;
  baggage?: OfferBaggage | null;
  refund?: FareCondition | null;
  change?: FareCondition | null;
  supplierCurrency?: string | null;
  supplierTotal?: number | null;
  fxRate?: number | null;
  fxDate?: string | null;
  testAirline?: boolean | null;
  /** true on the Duffel test API: no real ticket is issued */
  testMode?: boolean | null;
  /** subset of BIRTH_DATE, GENDER, EMAIL, PHONE, PASSPORT */
  passengerFields?: string[] | null;
}

export interface Branch {
  id: string;
  name: string;
  city: string;
  address: string;
  /** "09:00:00", sent by the car service; absent on older payloads */
  openTime?: string;
  closeTime?: string;
}

export interface CarOffer {
  pickupBranchId: string;
  returnBranchId: string;
  category: string;
  transmission: string;
  exampleModel: string;
  seatCount: number;
  fuelType: string;
  chargeableDays: number;
  dailyRate: number;
  totalAmount: number;
  currency: string;
  depositAmount: number;
  /** D125: the server's price lines; more than one = season prices, dailyRate is then their average */
  priceLines?: { days: number; dailyRate: number; season?: string | null }[] | null;
}

export interface CarUnavailable {
  category: string;
  transmission: string;
  exampleModel: string;
  seatCount: number;
  fuelType: string;
  dailyRate: number;
  currency: string;
  reason: 'FULLY_BOOKED' | 'DRIVER_TOO_YOUNG';
  minDriverAge: number | null;
  freeFrom: string | null;
  freeUntil: string | null;
}

export interface AirportSuggestion { iataCode: string; name: string; city: string; country?: string }
export interface CitySuggestion { city: string; country?: string; hotelCount: number; label?: string | null }

export interface Terminal {
  id: string;
  city: string;
  name: string;
}

export type SeatLayout = 'TWO_PLUS_TWO' | 'TWO_PLUS_ONE';
export type Gender = 'FEMALE' | 'MALE';
export interface SeatState { seatNo: number; available: boolean; occupantGender: Gender | null }
/** allowMixedGenderNeighbours: the company's seat rule (BUS-COMPLIANCE section 4); missing on older responses = false. */
export interface SeatMap { tripId: string; layout: SeatLayout; rowCount: number; fromSeq: number; toSeq: number; seats: SeatState[]; allowMixedGenderNeighbours?: boolean; saleInfo?: BusSaleInfo | null }
/** Section 6.1: carrier and seller shown before payment; fields null when unknown. */
export interface BusSaleInfo {
  carrierName: string | null; carrierAuthorizationType: string | null; carrierAuthorizationNumber: string | null;
  agentTradeName: string | null; agentMersisNumber: string | null; agentAuthorizationNumber: string | null; agentAddress: string | null;
  /** The carrier's own address from its bus settings (BUS-COMPLIANCE 10.2 d); missing on older responses. */
  carrierAddress?: string | null;
}
export interface PassengerInput { seatNo: number; name: string; gender: Gender; identityType: 'TCKN' | 'PASSPORT'; identityNumber: string; nationality?: string; disabled?: boolean;
  /** DECISIONS-3112 3.1 (features/bus/guardian) */
  birthDate?: string; guardianName?: string; guardianPhone?: string; guardianSeatNo?: number }

export interface TripStop {
  seq: number;
  city: string;
  terminalName: string;
  /** Local "yyyy-MM-ddTHH:mm:ss"; null at the first stop. */
  arrivalAt: string | null;
  /** Local "yyyy-MM-ddTHH:mm:ss"; null at the last stop. */
  departureAt: string | null;
}

export interface TripOffer {
  tripId: string;
  fromSeq: number;
  toSeq: number;
  layout: SeatLayout;
  companyName: string | null;
  code: string;
  fromCity: string;
  toCity: string;
  departureAt: string;
  arrivalAt: string;
  price: number;
  currency: string;
  availableSeats: number;
  /** y2: the company's statement for this bus, YES / NO / null = not stated */
  wheelchairSpace?: 'YES' | 'NO' | null;
  rampOrLift?: 'YES' | 'NO' | null;
  /** Section 27; optional so older responses still render. */
  fromTerminalName?: string | null;
  toTerminalName?: string | null;
  stops?: TripStop[] | null;
  /** D143: the company, for its pet rule */
  organizationId?: string | null;
}

export interface OrderItem {
  id: string;
  vertical: string;
  description: string;
  subtotal: number;
  currency: string;
  cancellationPolicy?: string | null;
  cancelFreeHoursBefore?: number | null;
  freeCancellationUntil?: string | null;
  taxLines?: { type: string; rate: number; amount: number }[] | null;
  cancelOutcome?: string | null;
  /** COMPANY-CANCEL-HELP-CONTRACT (D139): CUSTOMER | SELLER | WAYLO, the seller's text and the time of the cancel. */
  cancelledBy?: string | null; cancelReason?: string | null; cancelledAt?: string | null;
  refundAmount?: number | null;
  /** DUFFEL ticketing: PENDING | TICKETED | FAILED, with the airline's Turkish reason on FAILED */
  ticketingStatus?: 'PENDING' | 'TICKETED' | 'FAILED' | null;
  ticketingMessage?: string | null;
  /** DUFFEL test API: no real ticket is issued */
  testMode?: boolean | null;
  /** BUS-COMPLIANCE 5.2: "Açık bilet" code of a late bus cancellation */
  openTicketCode?: string | null;
  /** FLIGHT-AGENT 1: service fee of this passenger leg, kept on a customer cancel */
  serviceFeeAmount?: number | null;
  pickupAt?: string | null;
  returnAt?: string | null;
  /** NEXT-TRIP-CONTRACT 1: hotel stay dates (yyyy-MM-dd), null for other verticals */
  checkIn?: string | null;
  checkOut?: string | null;
  /** D120: structured hotel and car facts (null on old orders and other verticals) */
  hotelId?: string | null;
  pickupBranchId?: string | null;
  returnBranchId?: string | null;
  adults?: number | null;
  childrenCount?: number | null;
  /** DECISIONS-3112 8.3: tour items (null for other verticals). */
  tourId?: string | null;
  agencyName?: string | null;
  tursabNumber?: string | null;
  tourTravellers?: { name: string; type: 'ADULT' | 'CHILD' }[] | null;
  tourMeetingPoint?: string | null;
  /** DECISIONS-3112 8.2/8.4: live departure of a TOUR item. */
  tourDeparture?: { minPeople?: number | null; sold?: number | null; state: string; decisionDate?: string | null } | null;
  /** TOUR-TRUST-CONTRACT 1, 3: what the buyer was shown at the sale (features/tours/tourTrust TourSale). */
  tourSale?: import('@/features/tours/tourTrust').TourSale | null;
  guestFirstName?: string | null;
  guestLastName?: string | null;
  /** D121: who sleeps in which room of a HOTEL item; `names` once the hotel form asks for them. */
  roomGuests?: { adults: number; childrenAges?: number[] | null; names?: string[] | null }[] | null;
  /** Id of the booking in the vertical service (bus: bus booking id, used for GET /api/bus-bookings/{id}/e-ticket) */
  fulfillmentRef?: string | null;
  /** DUFFEL-ADAPTER-CONTRACT 6: international items carry taxNote instead of tax lines */
  international?: boolean | null;
  taxNote?: string | null;
  flight?: {
    departureAt?: string | null; arrivalAt?: string | null; supplier?: string | null; airline?: string | null; flightNumber: string;
    /** i6: the hours at the departure and arrival airport, no zone */
    departureLocal?: string | null; arrivalLocal?: string | null;
    passengerFirstName: string; passengerLastName: string; seatNumber: string | null; pnr: string | null; ticketNumber: string | null;
    /** DUFFEL: e-ticket numbers, segments and the carrier's Conditions of Carriage link */
    ticketNumbers?: string[] | null; segments?: DuffelSegment[] | null; conditionsOfCarriageUrl?: string | null;
    /** DUFFEL (D112): passengers with their seats and extra bags; null for INTERNAL and old items */
    passengers?: import('@/features/flights/extras').OrderPassenger[] | null;
  } | null;
}

export interface Order {
  id: string;
  /** The owner's user id (12.11: marks "(siz)" in the payer refund line). */
  customerId?: string | null;
  status: string;
  currency: string;
  totalAmount: number;
  createdAt: string;
  holdExpiresAt?: string | null;
  items?: OrderItem[];
  /** Split bill: true when the caller is a participant (not the owner) of this order. */
  shared?: boolean;
  /** True once the order is split; the split view is fetched only then. */
  split?: boolean;
  ownerDisplayName?: string | null;
  /** D116: when the payment confirmed the order (booking document "Ödeme tarihi"); null before payment and for older orders. */
  paidAt?: string | null;
}

export interface Voucher {
  voucherId: string;
  orderItemId?: string;
  description: string;
  payload: string | null;
  status: 'ACTIVE' | 'REDEEMED' | 'VOID' | 'NO_SHOW';
  validFrom: string;
  validUntil: string;
  /** D140: 8 signs for typing by hand (only while ACTIVE), kept with the offline ticket */
  shortCode?: string | null;
}

export interface CancellationPreview {
  cancellable: boolean;
  blockedReason: string | null;
  currency: string;
  totalRefund: number;
  /** per item outcome: REFUND | NO_REFUND | OPEN_TICKET (late bus cancel, chargedAmount = coupon value) */
  items?: { outcome?: string | null; chargedAmount?: number | null }[];
  /** PERSONA-FIXES-CONTRACT 12.11: every payer's part of totalRefund of a split order, empty for a single payer. */
  payerRefunds?: { userId: string; displayName?: string | null; amount: number }[] | null;
}

export interface PaymentIntent {
  id: string;
  testMode: boolean;
  status: string;
  checkoutMode?: 'TEST_BUTTONS' | 'HOSTED_PAGE';
}

export type CartVertical = 'HOTEL' | 'CAR' | 'FLIGHT' | 'BUS' | 'TOUR';

/** Display-only trip tag of a flight cart item (never sent to the server). departureDate is the departure's local day, YYYY-MM-DD. */
export interface CartTrip { flightNumber: string; departureDate: string; cabin?: string; /** Passengers of the booking; old items lack it (= 1). */ passengers?: number;
  /** Mixed party: the cart builds "2 adults, 1 child" when shown, in the reader's language. */ party?: { adults: number; children: number; infants: number } }

/** Request fields of POST /api/orders/package items, flat. The server re-prices everything. */
export interface CartItem {
  id: string;
  /** y4: second or third identical car of a large party; part of the duplicate check, never sent */
  copy?: number;
  vertical: CartVertical;
  label: string;
  amount: number | null;
  currency: string | null;
  request: Record<string, unknown>;
  /** D146 hotel items of 2 rooms and more: "Odaları ayrı ayrı iptal edebileyim" ticked (client only, never sent). */
  splitRooms?: boolean;
  /** D129 HOTEL/CAR/BUS: special request and further guest names, sent after the order exists (never in `request`). */
  special?: import('@/features/specialRequests/specialRequests').SpecialDraft;
  /** Flight items added from an offer: lets the planner show the leg as in the cart. Old items lack it. */
  trip?: CartTrip;
  /** Display-only: Duffel seats chosen with their prices (SEAT-MAP-CONTRACT 6.4); the request carries `seats`, the hold total is the truth. */
  seats?: { segmentIndex: number; designator: string; price: number; passengerIndex?: number }[];
  /** Display-only: Duffel extra bags with their prices (DUFFEL-PASSENGERS-BAGS-CONTRACT 4); the request carries `bags: [{id, quantity}]`. */
  bags?: { id: string; passengerIndex: number; quantity: number; price: number }[];
  /** Display-only: the flight offer came from the Duffel test API (never sent). */
  testMode?: boolean;
  /** D125 display-only: car offer with more than one daily price (the hold decides the total). */
  carPrice?: { dailyRate: number; priceLines: { days: number; dailyRate: number }[] };
  /** Display-only (PERSONA-FIXES-CONTRACT 7.9): outbound leg of a round trip search, its return day (never sent). */
  round?: { returnDate: string };
  /** z4: bus leg of a round trip plan: its return (lib/bus-round), display only, never sent */
  busRound?: { returnDate: string; from: string; to: string; adults: number; children?: number; infants?: number };
  /** Bus item restored from storage without identity numbers: the cart asks for them again (memory only). */
  identityPending?: boolean;
  /** Display-only second line (Turkish dates, nights, branch); old items lack it and are rebuilt for display. */
  detail?: string;
  /** Hotel items: the stay of the offer (planner matching). */
  stay?: { checkIn: string; checkOut: string };
  /** i1-3: guests of a hotel item, for the price per person in the cart */
  people?: number;
  /** y5: hotel items, the offer's cancel rule at add time (display only, never sent; old items = no line) */
  hotelPolicy?: { policy: string; daysBefore: number | null };
  /** Flight/bus items: local departure/arrival ("yyyy-MM-ddTHH:mm") and places, so the car step can follow the trip. */
  /** wall clocks of the place; flights keep the airports' zones too (i6) */
  when?: { departAt: string; arriveAt: string | null; from: string; to: string; departZone?: string | null; arriveZone?: string | null; fromName?: string | null; toName?: string | null };
  /** Car items: pickup branch, tour items: agency (display only, never sent). */
  place?: string;
  /** Tour items (DECISIONS-3112 8.3): display only, never sent. */
  tour?: { tourId: string; departureAt: string; travellers: number; freeCancelUntil?: string | null; freeCancelDays: number; tursabNumber?: string | null; minPeople?: number | null };
}

export interface MoneyAmount { amount: number; currency: string }

/** GET /api/hotels/discover row: the public hotel fields + the cheapest bookable night in the window. */
export interface HotelDiscoveryItem extends Hotel {
  fromPrice: MoneyAmount;
  fromDate: string;
  availableNights: number;
}

/** GET /api/hotels/{id}/calendar: a 1-night stay starting that night is bookable at `price`. */
export interface CalendarDay {
  date: string;
  available: boolean;
  price: MoneyAmount | null;
}

/** Split bill (SPLIT-BILL-CONTRACT.md). */
export interface Friend { userId: string; displayName: string }
export interface FriendRequestRow { id: string; displayName: string; createdAt: string }
export interface FriendRequests { incoming: FriendRequestRow[]; outgoing: FriendRequestRow[] }

export type ShareStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED' | 'PAID' | 'REFUNDED';
export type SplitStatus = 'OPEN' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
export interface SplitShare {
  shareId: string;
  participantId: string;
  displayName: string;
  amount: number;
  currency: string;
  status: ShareStatus;
  paidByDisplayName: string | null;
  paidAt: string | null;
  /** D145: how many people this share pays for (1 = one person). */
  parts?: number;
}
export interface SplitView {
  orderId: string;
  status: SplitStatus;
  ownerId: string;
  ownerDisplayName: string | null;
  deadlineAt: string;
  myShareId: string | null;
  currency: string;
  totalAmount: number;
  shares: SplitShare[];
}
export interface SplitInvitation {
  orderId: string;
  ownerDisplayName: string;
  items: string[];
  totalAmount: number;
  currency: string;
  myShareId: string;
  myShareAmount: number;
  myShareStatus: ShareStatus;
  /** Split status (OPEN ...), not the share status. */
  status: SplitStatus;
  deadlineAt: string;
}
export interface ConsentRequest { shareId: string; expiresAt: string }
export interface ShareIntent { intentId: string; amount: number; currency: string; checkoutMode?: 'TEST_BUTTONS' | 'HOSTED_PAGE' }
