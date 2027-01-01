package com.waylo.flightseatinventoryservice.supplier;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class SupplierDtos {
    private SupplierDtos() {}

    /**
     * cabin: ECONOMY, PREMIUM_ECONOMY, BUSINESS or FIRST (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 1); null = not given:
     * Duffel asks economy, INTERNAL keeps every cabin as before D112.
     */
    public record OfferSearch(String from, String to, LocalDate date, int adults, String cabin, List<Integer> childAges,
                              List<Integer> infantAges) {
        public static final List<String> CABINS = List.of("ECONOMY", "PREMIUM_ECONOMY", "BUSINESS", "FIRST");

        public OfferSearch {
            cabin = normaliseCabin(cabin);
            requireParty(adults, childAges, infantAges);
            childAges = childAges == null ? List.of() : List.copyOf(childAges);
            infantAges = infantAges == null ? List.of() : List.copyOf(infantAges);
        }

        public OfferSearch(String from, String to, LocalDate date, int adults, String cabin) {
            this(from, to, date, adults, cabin, null, null);
        }

        public OfferSearch(String from, String to, LocalDate date, int adults) {
            this(from, to, date, adults, null);
        }

        public int children() { return childAges.size(); }

        public int infants() { return infantAges.size(); }

        /** Passengers who take a seat (FLIGHT-CHILDREN-CONTRACT.md 1). */
        public int seated() { return adults + childAges.size(); }

        public static final String INVALID_PASSENGERS_TEXT = "Yolcu sayısı veya yaşları geçersiz.";

        /**
         * FLIGHT-CHILDREN-CONTRACT.md 1: childAges 0-8 values of 2..17 (section 7, D119), infantAges 0..1 each, at most one infant per
         * adult, adults + children at most 9; else 422 INVALID_PASSENGERS. The adults range itself stays the D112 rule
         * (PASSENGER_COUNT_UNSUPPORTED) so one-type parties answer exactly as before.
         */
        public static void requireParty(int adults, List<Integer> childAges, List<Integer> infantAges) {
            List<Integer> c = childAges == null ? List.of() : childAges;
            List<Integer> i = infantAges == null ? List.of() : infantAges;
            if (c.isEmpty() && i.isEmpty()) return;
            boolean ok = c.size() <= 8 && c.stream().allMatch(a -> a != null && a >= 2 && a <= 17)
                    && i.stream().allMatch(a -> a != null && a >= 0 && a <= 1);
            if (adults >= 1 && adults <= 9) ok = ok && i.size() <= adults && adults + c.size() <= 9;
            if (!ok) {
                throw new com.waylo.flightseatinventoryservice.exception.BusinessRuleException("INVALID_PASSENGERS",
                        INVALID_PASSENGERS_TEXT);
            }
        }

        public static String normaliseCabin(String cabin) {
            if (cabin == null || cabin.isBlank()) return null;
            String c = cabin.trim().toUpperCase(java.util.Locale.ROOT);
            if (!CABINS.contains(c)) {
                throw new com.waylo.flightseatinventoryservice.exception.BusinessRuleException("INVALID_CABIN",
                        "cabin must be one of " + CABINS);
            }
            return c;
        }

        /** The cabin Duffel is asked for. */
        public String cabinOrEconomy() { return cabin == null ? "ECONOMY" : cabin; }
    }

    /** One day of the low-fare strip; minPrice/currency null and flights 0 when the day has no sellable offer. */
    public record FareDay(LocalDate date, java.math.BigDecimal minPrice, String currency, int flights) {}

    /** One flown leg (DUFFEL-ADAPTER-CONTRACT.md 2.5). */
    /**
     * technicalStops (i2-aile-3): airports where the plane lands on the way without a change of flight (Duffel segment
     * stops), empty or null when none. Two offers with one flight number and different times then say why.
     */
    /**
     * i6 (hog 01.01): departureZone/arrivalZone are the airports' own time zones; departureLocal/arrivalLocal are the
     * hours a passenger reads at each airport ("2027-02-06T00:55:00", no zone) next to the instants. A zone missing from
     * the supplier is taken from AirportZones (Turkish airports), never silently UTC.
     */
    public record Segment(String flightNumber, String carrierName, String carrierIata, String operatingCarrierName,
                          String departureAirport, String arrivalAirport, Instant departureTime, Instant arrivalTime,
                          java.util.List<String> technicalStops, String departureZone, String arrivalZone) {
        public Segment(String flightNumber, String carrierName, String carrierIata, String operatingCarrierName,
                       String departureAirport, String arrivalAirport, Instant departureTime, Instant arrivalTime,
                       java.util.List<String> technicalStops) {
            this(flightNumber, carrierName, carrierIata, operatingCarrierName, departureAirport, arrivalAirport, departureTime,
                    arrivalTime, technicalStops, AirportZones.zoneOf(departureAirport), AirportZones.zoneOf(arrivalAirport));
        }

        public Segment(String flightNumber, String carrierName, String carrierIata, String operatingCarrierName,
                       String departureAirport, String arrivalAirport, Instant departureTime, Instant arrivalTime) {
            this(flightNumber, carrierName, carrierIata, operatingCarrierName, departureAirport, arrivalAirport, departureTime,
                    arrivalTime, java.util.List.of());
        }

        @com.fasterxml.jackson.annotation.JsonProperty("departureLocal")
        public String departureLocal() { return AirportZones.local(departureTime, departureZone != null ? departureZone : AirportZones.zoneOf(departureAirport)); }

        @com.fasterxml.jackson.annotation.JsonProperty("arrivalLocal")
        public String arrivalLocal() { return AirportZones.local(arrivalTime, arrivalZone != null ? arrivalZone : AirportZones.zoneOf(arrivalAirport)); }
    }

    /** Bags included per passenger; null when the supplier does not say. */
    public record Baggage(Integer carryOn, Integer checked) {}

    /** Refund or change rule before departure; penaltyTry null when unknown or not allowed. */
    public record FareCondition(Boolean allowed, BigDecimal penaltyTry) {}

    /**
     * totalAmount is per passenger, what each passenger pays; groupTotal = totalAmount x adults. D115
     * (FLIGHT-CHILDREN-CONTRACT.md 1): children and infants of the party; groupTotal is everyone's price, totalAmount is
     * the per-seat fare for INTERNAL and groupTotal / passengers for a mixed Duffel party (not shown). availableSeats is null
     * when the supplier does not say (DUFFEL).
     * The fields after groupTotal are nullable (DUFFEL-ADAPTER-CONTRACT.md 2.5); INTERNAL fills one direct segment.
     * testMode: DUFFEL with a test key, every booking is a test ("Test modu: gerçek bilet kesilmez"); false for INTERNAL.
     */
    public record FlightOffer(String offerId, String supplier, String flightNumber, String airline,
                              String departureAirport, String arrivalAirport, Instant departureTime,
                              Instant arrivalTime, String cabin, String currency, BigDecimal totalAmount,
                              Integer availableSeats, Instant expiresAt, int adults, BigDecimal groupTotal,
                              List<Segment> segments, Integer stops, Integer durationMinutes, String airlineIata,
                              String airlineLogoUrl, String conditionsOfCarriageUrl, Boolean international,
                              Baggage baggage, FareCondition refund, FareCondition change, String supplierCurrency,
                              BigDecimal supplierTotal, BigDecimal fxRate, LocalDate fxDate, Boolean testAirline,
                              List<String> passengerFields, Boolean testMode, int children, int infants,
                              BigDecimal childFare) {

        /** i6 (hog 01.01): the local hours and zones of the first departure and the last arrival (see Segment). */
        @com.fasterxml.jackson.annotation.JsonProperty("departureLocal")
        public String departureLocal() {
            return segments == null || segments.isEmpty() ? AirportZones.local(departureTime, AirportZones.zoneOf(departureAirport)) : segments.get(0).departureLocal();
        }

        @com.fasterxml.jackson.annotation.JsonProperty("arrivalLocal")
        public String arrivalLocal() {
            return segments == null || segments.isEmpty() ? AirportZones.local(arrivalTime, AirportZones.zoneOf(arrivalAirport)) : segments.get(segments.size() - 1).arrivalLocal();
        }

        @com.fasterxml.jackson.annotation.JsonProperty("departureZone")
        public String departureZone() {
            return segments == null || segments.isEmpty() ? AirportZones.zoneOf(departureAirport) : segments.get(0).departureZone();
        }

        @com.fasterxml.jackson.annotation.JsonProperty("arrivalZone")
        public String arrivalZone() {
            return segments == null || segments.isEmpty() ? AirportZones.zoneOf(arrivalAirport) : segments.get(segments.size() - 1).arrivalZone();
        }

        /**
         * Before D124 (FLIGHT-CHILDREN-CONTRACT.md 8): no child fare. childFare is the INTERNAL per-child fare
         * (always filled), null for DUFFEL.
         */
        public FlightOffer(String offerId, String supplier, String flightNumber, String airline,
                           String departureAirport, String arrivalAirport, Instant departureTime,
                           Instant arrivalTime, String cabin, String currency, BigDecimal totalAmount,
                           Integer availableSeats, Instant expiresAt, int adults, BigDecimal groupTotal,
                           List<Segment> segments, Integer stops, Integer durationMinutes, String airlineIata,
                           String airlineLogoUrl, String conditionsOfCarriageUrl, Boolean international,
                           Baggage baggage, FareCondition refund, FareCondition change, String supplierCurrency,
                           BigDecimal supplierTotal, BigDecimal fxRate, LocalDate fxDate, Boolean testAirline,
                           List<String> passengerFields, Boolean testMode, int children, int infants) {
            this(offerId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime,
                    cabin, currency, totalAmount, availableSeats, expiresAt, adults, groupTotal, segments, stops,
                    durationMinutes, airlineIata, airlineLogoUrl, conditionsOfCarriageUrl, international, baggage, refund,
                    change, supplierCurrency, supplierTotal, fxRate, fxDate, testAirline, passengerFields, testMode,
                    children, infants, null);
        }

        /** Adults only (before D115). */
        public FlightOffer(String offerId, String supplier, String flightNumber, String airline,
                           String departureAirport, String arrivalAirport, Instant departureTime,
                           Instant arrivalTime, String cabin, String currency, BigDecimal totalAmount,
                           Integer availableSeats, Instant expiresAt, int adults, BigDecimal groupTotal,
                           List<Segment> segments, Integer stops, Integer durationMinutes, String airlineIata,
                           String airlineLogoUrl, String conditionsOfCarriageUrl, Boolean international,
                           Baggage baggage, FareCondition refund, FareCondition change, String supplierCurrency,
                           BigDecimal supplierTotal, BigDecimal fxRate, LocalDate fxDate, Boolean testAirline,
                           List<String> passengerFields, Boolean testMode) {
            this(offerId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime,
                    cabin, currency, totalAmount, availableSeats, expiresAt, adults, groupTotal, segments, stops,
                    durationMinutes, airlineIata, airlineLogoUrl, conditionsOfCarriageUrl, international, baggage, refund,
                    change, supplierCurrency, supplierTotal, fxRate, fxDate, testAirline, passengerFields, testMode, 0, 0);
        }
    }

    /** Passenger fields after nationality are the DUFFEL ones (DUFFEL-ADAPTER-CONTRACT.md 5); INTERNAL ignores them. */
    public record HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                              String passengerLastName, UUID principalUserId, String idempotencyKey,
                              String orderCorrelationId, String identityType, String identityNumber,
                              String nationality, String passengerGender, LocalDate passengerBirthDate,
                              String passengerEmail, String passengerPhone, String passportNumber,
                              String passportCountry, LocalDate passportExpiry, List<SeatChoice> seats,
                              List<PassengerInput> passengers, List<BagChoice> bags, String passengerType) {

        public static final List<String> PASSENGER_TYPES = List.of("ADULT", "CHILD", "INFANT");

        /** i2-4: the same hold on another offer (the same flight found again at the same price). */
        public HoldCommand withOffer(String newOfferId) {
            return new HoldCommand(newOfferId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, seats, passengers, bags,
                    passengerType);
        }

        /** FLIGHT-CHILDREN-CONTRACT.md 8: null = ADULT (an old caller); an unknown type is 422, never a child. */
        public HoldCommand {
            if (passengerType == null || passengerType.isBlank()) {
                passengerType = "ADULT";
            } else {
                passengerType = passengerType.trim().toUpperCase(java.util.Locale.ROOT);
                if (!PASSENGER_TYPES.contains(passengerType)) {
                    throw new com.waylo.flightseatinventoryservice.exception.BusinessRuleException(
                            "INVALID_PASSENGER_TYPE", "passengerType must be one of " + PASSENGER_TYPES);
                }
            }
        }

        /** Before D124: no passengerType (ADULT). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                           String passengerLastName, UUID principalUserId, String idempotencyKey,
                           String orderCorrelationId, String identityType, String identityNumber,
                           String nationality, String passengerGender, LocalDate passengerBirthDate,
                           String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry, List<SeatChoice> seats,
                           List<PassengerInput> passengers, List<BagChoice> bags) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, seats, passengers,
                    bags, null);
        }

        /** With seats, without the D112 passengers list and bags. */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                           String passengerLastName, UUID principalUserId, String idempotencyKey,
                           String orderCorrelationId, String identityType, String identityNumber,
                           String nationality, String passengerGender, LocalDate passengerBirthDate,
                           String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry, List<SeatChoice> seats) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, seats, null, null);
        }

        public List<PassengerInput> passengersOrEmpty() { return passengers == null ? List.of() : passengers; }

        public List<BagChoice> bagsOrEmpty() { return bags == null ? List.of() : bags; }

        /** Without seats (DUFFEL-ADAPTER-CONTRACT.md 5 fields only). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName,
                           String passengerLastName, UUID principalUserId, String idempotencyKey,
                           String orderCorrelationId, String identityType, String identityNumber,
                           String nationality, String passengerGender, LocalDate passengerBirthDate,
                           String passengerEmail, String passengerPhone, String passportNumber,
                           String passportCountry, LocalDate passportExpiry) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, passengerGender, passengerBirthDate,
                    passengerEmail, passengerPhone, passportNumber, passportCountry, passportExpiry, null);
        }

        public List<SeatChoice> seatsOrEmpty() { return seats == null ? List.of() : seats; }

        /** INTERNAL-only command (no DUFFEL passenger fields). */
        public HoldCommand(String offerId, String seatNumber, String passengerFirstName, String passengerLastName,
                           UUID principalUserId, String idempotencyKey, String orderCorrelationId,
                           String identityType, String identityNumber, String nationality) {
            this(offerId, seatNumber, passengerFirstName, passengerLastName, principalUserId, idempotencyKey,
                    orderCorrelationId, identityType, identityNumber, nationality, null, null, null, null, null, null,
                    null, null);
        }
    }

    /**
     * supplierNetAmount is what we pay the supplier at ticketing in TRY, 0.00 for INTERNAL. The fields after
     * nationality are nullable (DUFFEL-ADAPTER-CONTRACT.md 3.2); ticketNumber holds every e-ticket, comma separated.
     */
    public record FlightHold(UUID holdId, String supplier, String flightNumber, String airline,
                             String departureAirport, String arrivalAirport, Instant departureTime,
                             Instant arrivalTime, String cabin, String seatNumber,
                             String passengerFirstName, String passengerLastName, String currency,
                             BigDecimal totalAmount, BigDecimal supplierNetAmount, String status,
                             Instant expiresAt, String pnr, String ticketNumber, String identityType,
                             String identityNumber, String nationality, String supplierCurrency,
                             BigDecimal supplierAmount, BigDecimal fxRate, Boolean international,
                             List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode,
                             List<HeldSeat> seats, BigDecimal seatsAmount, Boolean seatsRefused,
                             BigDecimal seatsRefundAmount, List<HeldPassenger> passengers, List<HeldBag> bags,
                             BigDecimal bagsAmount, Integer adults, BigDecimal servicesRefundAmount) {

        /**
         * With Duffel seats, without the D112 fields. seatsRefused / seatsRefundAmount cover every refused service
         * (seats and bags) since D112; servicesRefundAmount is the same amount under its new name.
         */
        public FlightHold(UUID holdId, String supplier, String flightNumber, String airline,
                          String departureAirport, String arrivalAirport, Instant departureTime,
                          Instant arrivalTime, String cabin, String seatNumber,
                          String passengerFirstName, String passengerLastName, String currency,
                          BigDecimal totalAmount, BigDecimal supplierNetAmount, String status,
                          Instant expiresAt, String pnr, String ticketNumber, String identityType,
                          String identityNumber, String nationality, String supplierCurrency,
                          BigDecimal supplierAmount, BigDecimal fxRate, Boolean international,
                          List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode,
                          List<HeldSeat> seats, BigDecimal seatsAmount, Boolean seatsRefused,
                          BigDecimal seatsRefundAmount) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime,
                    cabin, seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount,
                    status, expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, supplierCurrency,
                    supplierAmount, fxRate, international, segments, conditionsOfCarriageUrl, testMode, seats,
                    seatsAmount, seatsRefused, seatsRefundAmount, null, null, null, null, null);
        }

        /** Without Duffel seats (INTERNAL, or a Duffel hold without seat choice). */
        public FlightHold(UUID holdId, String supplier, String flightNumber, String airline,
                          String departureAirport, String arrivalAirport, Instant departureTime,
                          Instant arrivalTime, String cabin, String seatNumber,
                          String passengerFirstName, String passengerLastName, String currency,
                          BigDecimal totalAmount, BigDecimal supplierNetAmount, String status,
                          Instant expiresAt, String pnr, String ticketNumber, String identityType,
                          String identityNumber, String nationality, String supplierCurrency,
                          BigDecimal supplierAmount, BigDecimal fxRate, Boolean international,
                          List<Segment> segments, String conditionsOfCarriageUrl, Boolean testMode) {
            this(holdId, supplier, flightNumber, airline, departureAirport, arrivalAirport, departureTime, arrivalTime,
                    cabin, seatNumber, passengerFirstName, passengerLastName, currency, totalAmount, supplierNetAmount,
                    status, expiresAt, pnr, ticketNumber, identityType, identityNumber, nationality, supplierCurrency,
                    supplierAmount, fxRate, international, segments, conditionsOfCarriageUrl, testMode, null, null, null,
                    null);
        }
    }

    // ---------- Duffel extras (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 2) ----------

    /** One extra bag option; price per piece in TRY. kind CHECKED or CARRY_ON. */
    public record ExtraBag(String id, int passengerIndex, List<Integer> segmentIndexes, String kind, Integer maxWeightKg,
                           int maxQuantity, BigDecimal price) {}

    public record OfferExtras(String currency, List<ExtraBag> bags) {}

    /** A chosen bag of a hold request. */
    public record BagChoice(String id, Integer quantity) {}

    /** A bag booked with the hold: price is per piece in TRY, amount = price x quantity. */
    public record HeldBag(String id, int passengerIndex, List<Integer> segmentIndexes, String kind, Integer maxWeightKg,
                          int quantity, BigDecimal price, BigDecimal amount, Boolean refused) {}

    /**
     * One passenger of a Duffel hold (DUFFEL-PASSENGERS-BAGS-CONTRACT.md 3). title MR, MRS or MS (optional, else from
     * gender); e-mail and phone are needed on the lead (index 0) only.
     */
    public record PassengerInput(String firstName, String lastName, String title, String gender, LocalDate birthDate,
                                 String nationality, String email, String phone, String passportNumber,
                                 String passportCountry, LocalDate passportExpiry, String type, Integer infantOf) {

        /** An adult (before D115). */
        public PassengerInput(String firstName, String lastName, String title, String gender, LocalDate birthDate,
                              String nationality, String email, String phone, String passportNumber,
                              String passportCountry, LocalDate passportExpiry) {
            this(firstName, lastName, title, gender, birthDate, nationality, email, phone, passportNumber,
                    passportCountry, passportExpiry, null, null);
        }

        /** ADULT, CHILD or INFANT (FLIGHT-CHILDREN-CONTRACT.md 2); null or blank = ADULT. */
        public String typeOrAdult() {
            return type == null || type.isBlank() ? PassengerTypes.ADULT : type.trim().toUpperCase(java.util.Locale.ROOT);
        }
    }

    /** Passenger types and the age rule of FLIGHT-CHILDREN-CONTRACT.md 2. */
    public static final class PassengerTypes {
        public static final String ADULT = "ADULT";
        public static final String CHILD = "CHILD";
        public static final String INFANT = "INFANT";
        public static final List<String> ORDER = List.of(ADULT, CHILD, INFANT);
        public static final String AGE_MISMATCH_TEXT = "Yolcunun yaşı seçtiğiniz yolcu türüne uymuyor.";

        private PassengerTypes() {}

        /**
         * Whether a birth date fits the type on the travel date (FLIGHT-CHILDREN-CONTRACT.md 7): INFANT under 2,
         * CHILD 2-17, ADULT 12+ (12-17 fit both CHILD and ADULT; Duffel's 18+ adult rule is PassengerRules').
         */
        public static boolean fits(LocalDate birthDate, String type, LocalDate travelDate) {
            int age = java.time.Period.between(birthDate, travelDate).getYears();
            if (INFANT.equals(type)) return age >= 0 && age < 2;
            if (CHILD.equals(type)) return age >= 2 && age <= 17;
            return ADULT.equals(type) && age >= 12;
        }
    }

    /** A passenger as shown on the hold; ticketNumber when ticketed (one per passenger, in order when known). */
    public record HeldPassenger(int index, String firstName, String lastName, String ticketNumber, String type,
                                Integer infantOf) {
        public HeldPassenger(int index, String firstName, String lastName, String ticketNumber) {
            this(index, firstName, lastName, ticketNumber, PassengerTypes.ADULT, null);
        }
    }

    // ---------- Duffel seat map (SEAT-MAP-CONTRACT.md 6.2, 6.3) ----------

    /** One chosen seat of a hold request: at most one per segment and passenger; passengerIndex default 0. */
    public record SeatChoice(Integer segmentIndex, String designator, Integer passengerIndex) {
        public SeatChoice(Integer segmentIndex, String designator) {
            this(segmentIndex, designator, null);
        }

        public int passengerIndexOrZero() { return passengerIndex == null ? 0 : passengerIndex; }
    }

    /** A seat booked with the hold; price in TRY (0.00 free). refused: the airline did not confirm it at ticketing. */
    public record HeldSeat(int segmentIndex, String flightNumber, String designator, BigDecimal price, Boolean refused,
                           Integer passengerIndex) {
        public HeldSeat(int segmentIndex, String flightNumber, String designator, BigDecimal price, Boolean refused) {
            this(segmentIndex, flightNumber, designator, price, refused, null);
        }
    }

    public record SeatMap(String offerId, String currency, List<SeatMapSegment> segments) {}

    public record SeatMapSegment(int segmentIndex, String flightNumber, String departureAirport, String arrivalAirport,
                                 List<SeatCabin> cabins) {}

    public record SeatCabin(String cabinClass, Integer deck, Integer aisles, Integer wingFirstRow, Integer wingLastRow,
                            List<SeatRow> rows) {}

    public record SeatRow(Integer number, boolean exitRow, List<List<SeatElement>> sections) {}

    /** PERSONA-FIXES-CONTRACT 7.4: a DUFFEL seat sold to passenger `passengerIndex` (offer order) at `price` TRY. */
    public record SeatPassengerPrice(int passengerIndex, BigDecimal price) {}

    /**
     * One cell. A SEAT has every field (price null when not available); other types are written as {"type": ...} only.
     * available / price are the first passenger's (old clients); passengers (DUFFEL, 7.4) lists every passenger the seat
     * is sold to with that passenger's price, null when not known (INTERNAL).
     */
    public record SeatElement(String type, String designator, Boolean available, BigDecimal price, String name,
                              List<String> disclosures, List<SeatPassengerPrice> passengers) {
        public SeatElement(String type, String designator, Boolean available, BigDecimal price, String name,
                           List<String> disclosures) {
            this(type, designator, available, price, name, disclosures, null);
        }

        public static SeatElement of(String type) { return new SeatElement(type, null, null, null, null, null); }

        @com.fasterxml.jackson.annotation.JsonValue
        public java.util.Map<String, Object> json() {
            java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
            m.put("type", type);
            if ("SEAT".equals(type)) {
                m.put("designator", designator);
                m.put("available", available);
                m.put("price", price);
                m.put("name", name);
                m.put("disclosures", disclosures == null ? List.of() : disclosures);
                if (passengers != null) m.put("passengers", passengers);
            }
            return m;
        }
    }

    /**
     * INTERNAL fills the first five fields. DUFFEL (DUFFEL-ADAPTER-CONTRACT.md 3.5) adds the supplier quote:
     * customerRefundAmount is refundTry, supplierRecoverableAmount is the supplier refund in supplierCurrency.
     */
    public record RefundQuote(UUID holdId, String currency, BigDecimal customerRefundAmount,
                              BigDecimal supplierRecoverableAmount, String rule, String quoteId, String refundTo,
                              Instant expiresAt, String supplierCurrency) {

        public RefundQuote(UUID holdId, String currency, BigDecimal customerRefundAmount,
                           BigDecimal supplierRecoverableAmount, String rule) {
            this(holdId, currency, customerRefundAmount, supplierRecoverableAmount, rule, null, null, null, null);
        }
    }
}
