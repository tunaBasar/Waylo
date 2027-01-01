package com.waylo.packagebookingservice.tour;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Request and response shapes of the tour endpoints (DECISIONS-3112-CONTRACT 8.2, docs/API-DOCS.md "Tours"). */
public final class TourDtos {

    private TourDtos() { }

    /** breakfast, lunch, dinner (TOUR-TRUST-CONTRACT 2): ticks of the day, null = not stated (old plans). */
    public record PlanDay(int day, String title, String text, Boolean breakfast, Boolean lunch, Boolean dinner) {
        public PlanDay(int day, String title, String text) {
            this(day, title, text, null, null, null);
        }
    }

    /**
     * TOUR-TRUST-CONTRACT 2: what a buyer asks (hotel, vehicle, room mate rule SINGLE_SUPPLEMENT or SHARE_SAME_GENDER,
     * phone on the way, where to complain). Every field optional; null as a whole on old tours.
     */
    /** salesCloseHours (V59): sales close this many hours before the start, 2..168; null from older clients = 24. */
    public record BuyerFacts(String hotel, String vehicle, String roommateRule, String tripPhone, String complaintContact,
                             Integer salesCloseHours) {
        public BuyerFacts(String hotel, String vehicle, String roommateRule, String tripPhone, String complaintContact) {
            this(hotel, vehicle, roommateRule, tripPhone, complaintContact, null);
        }
    }

    /** Partner draft. freeCancelDays null = no free cancellation. Prices in TRY, tax included. */
    public record Request(String title, String summary, String description, String departureCity, List<String> places,
                          Integer days, Integer nights, List<PlanDay> plan, List<String> included, List<String> excluded,
                          String meetingPoint, String languages, Integer minAge, Integer maxAge, String accessibilityNote,
                          Integer freeCancelDays, BigDecimal priceAdult, BigDecimal priceChild, Integer childMaxAge,
                          BigDecimal singleSupplement, BuyerFacts facts) {
        public Request(String title, String summary, String description, String departureCity, List<String> places,
                       Integer days, Integer nights, List<PlanDay> plan, List<String> included, List<String> excluded,
                       String meetingPoint, String languages, Integer minAge, Integer maxAge, String accessibilityNote,
                       Integer freeCancelDays, BigDecimal priceAdult, BigDecimal priceChild, Integer childMaxAge,
                       BigDecimal singleSupplement) {
            this(title, summary, description, departureCity, places, days, nights, plan, included, excluded, meetingPoint,
                    languages, minAge, maxAge, accessibilityNote, freeCancelDays, priceAdult, priceChild, childMaxAge,
                    singleSupplement, null);
        }
    }

    public record Photo(UUID id, int position, String review, String rejectReason, String url) { }

    public record Departure(UUID id, LocalDate date, LocalTime time, int capacity, int free, int sold,
                            BigDecimal priceAdult, BigDecimal priceChild, Integer minPeople, String state,
                            String cancelReason, LocalDate freeCancelUntil, int refundsRunning, LocalDate decisionDate,
                            boolean decisionPending) {
        /** freeCancelUntil: last day of free cancellation (Istanbul, end of that day). refundsRunning: paid holds of a
         * CANCELLED departure the refund job still works on. decisionDate (DECISIONS-3112 8.4): last day the agency decides
         * about the minimum (start minus 20 days), null without a minimum. decisionPending: the day has passed, the minimum
         * is not reached and the agency has not decided, so no new bookings until it runs the departure or cancels it. */
        public Departure(UUID id, LocalDate date, LocalTime time, int capacity, int free, int sold, BigDecimal priceAdult,
                         BigDecimal priceChild, Integer minPeople, String state, String cancelReason, LocalDate freeCancelUntil,
                         int refundsRunning) {
            this(id, date, time, capacity, free, sold, priceAdult, priceChild, minPeople, state, cancelReason, freeCancelUntil,
                    refundsRunning, null, false);
        }

        public Departure(UUID id, LocalDate date, LocalTime time, int capacity, int free, int sold, BigDecimal priceAdult,
                         BigDecimal priceChild, Integer minPeople, String state, String cancelReason) {
            this(id, date, time, capacity, free, sold, priceAdult, priceChild, minPeople, state, cancelReason, null, 0, null, false);
        }
    }

    public record DepartureRequest(LocalDate date, LocalTime time, Integer capacity, BigDecimal priceAdult,
                                   BigDecimal priceChild, Integer minPeople) { }

    public record StateRequest(String state) { }

    /** DECISIONS-3112 8.4, operations list: departures whose minimum decision is due, with the agency to call. */
    public record MinDecision(UUID tourId, String tourTitle, UUID organizationId, String agencyName, UUID departureId,
                              LocalDate date, LocalTime time, Integer minPeople, int sold, LocalDate decisionDate,
                              boolean overdue) { }

    public record CancelRequest(String reason) { }

    public record RejectRequest(String reason) { }

    /** TOUR item of POST /api/orders/package: the departure, the travellers (birth date, guardian under 18), single rooms. */
    public record OrderPart(UUID departureId, List<TourRules.Traveller> travellers, Integer singleRooms) { }

    public record Managed(UUID id, UUID organizationId, String agencyName, String status, String rejectionReason,
                          String title, String summary, String description, String departureCity, List<String> places,
                          int days, int nights, List<PlanDay> plan, List<String> included, List<String> excluded,
                          String meetingPoint, String languages, Integer minAge, Integer maxAge, String accessibilityNote,
                          Integer freeCancelDays, BigDecimal priceAdult, BigDecimal priceChild, Integer childMaxAge,
                          BigDecimal singleSupplement, String currency, List<Photo> photos, List<Departure> departures,
                          Instant submittedAt, Instant publishedAt, Instant updatedAt, BuyerFacts facts) { }

    public record PublicCard(UUID id, String title, String summary, String departureCity, List<String> places, int days,
                             int nights, BigDecimal priceFrom, String currency, String coverUrl, LocalDate nextDeparture,
                             String agencyName, boolean guaranteed, Integer minPeople, Integer sold,
                             /** s4: adult price of nextDeparture (may be above priceFrom), null without a departure. */
                             BigDecimal nextDeparturePrice) { }

    /** D127: a place or departure city of the tours on sale, with the number of tours. */
    public record PublicPlace(String name, int tours) { }

    public record PublicPage(List<PublicCard> items, int page, int size, long total) { }

    /** Detail page: agency name and TÜRSAB number are shown (8.4). Only sellable future departures. */
    public record PublicTour(UUID id, String title, String summary, String description, String departureCity,
                             List<String> places, int days, int nights, List<PlanDay> plan, List<String> included,
                             List<String> excluded, String meetingPoint, String languages, Integer minAge, Integer maxAge,
                             String accessibilityNote, Integer freeCancelDays, BigDecimal priceAdult, BigDecimal priceChild,
                             Integer childMaxAge, BigDecimal singleSupplement, String currency, List<String> photoUrls,
                             List<Departure> departures, String agencyName, String tursabNumber, List<String> photoCredits,
                             Insurance insurance, BuyerFacts facts) {
        /** photoCredits: one entry per photoUrls entry, null when the photo is the agency's own. insurance: the agency's
         * valid compulsory package tour insurance (TOUR-TRUST-CONTRACT 1), null when it has none yet. */
        public PublicTour(UUID id, String title, String summary, String description, String departureCity,
                          List<String> places, int days, int nights, List<PlanDay> plan, List<String> included,
                          List<String> excluded, String meetingPoint, String languages, Integer minAge, Integer maxAge,
                          String accessibilityNote, Integer freeCancelDays, BigDecimal priceAdult, BigDecimal priceChild,
                          Integer childMaxAge, BigDecimal singleSupplement, String currency, List<String> photoUrls,
                          List<Departure> departures, String agencyName, String tursabNumber) {
            this(id, title, summary, description, departureCity, places, days, nights, plan, included, excluded, meetingPoint,
                    languages, minAge, maxAge, accessibilityNote, freeCancelDays, priceAdult, priceChild, childMaxAge,
                    singleSupplement, currency, photoUrls, departures, agencyName, tursabNumber, List.of(), null, null);
        }
    }

    public record ManagedPage(List<Managed> items, int page, int size, long total) { }

    public record Document(UUID id, UUID organizationId, String type, String documentNumber, LocalDate validUntil,
                           String status, String rejectReason, String fileName, Instant createdAt, String insurer,
                           LocalDate validFrom) { }

    /** TOUR-TRUST-CONTRACT 1: the compulsory package tour insurance of the agency (1618 sayılı Kanun m.12). */
    public record Insurance(String insurer, String policyNumber, LocalDate validFrom, LocalDate validUntil) { }

    /** One traveller on the agency's departure list (identity masked, age, guardian). */
    /**
     * Like the bus manifest (BUS-COMPLIANCE 7): the agency sees the full identity of paid travellers, it needs it for the
     * compulsory insurance. identity = masked (older screens); identityNumber full. Never logged.
     */
    public record ManifestRow(UUID holdId, UUID orderId, String name, int age, String identity, String guardian,
                              String status, String contactPhone, String identityType, String identityNumber,
                              String nationality, String birthDate, String contactEmail,
                              /** Single rooms booked in this purchase (the rest share double rooms). */ int singleRooms,
                              /** z3: the traveller's own phone (adults, optional), else null: the buyer's phone is contactPhone. */ String phone,
                              /** This traveller sleeps in a single room (named at the purchase); null when the purchase did not name it. */ Boolean singleRoom,
                              /** z3: 1-based number of the purchase on this departure, the same for everyone who booked together. */ int group,
                              /** D147: position in the hold's passenger list (the attendance key). */ int passengerIndex) { }
}
