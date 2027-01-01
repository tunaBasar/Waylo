package com.waylo.busservice.dto;

import com.waylo.busservice.domain.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Request and response records of the bus API. Local times are Europe/Istanbul. */
public final class BusDtos {

    private BusDtos() { }

    // ---- requests ----

    public record TerminalRequest(@NotBlank @Size(max = 100) String city, @NotBlank @Size(max = 150) String name,
                                  Boolean active) { }

    public record BusRequest(@NotBlank @Size(max = 20) String plateNumber, @NotBlank @Size(max = 100) String brand,
                             @NotBlank @Size(max = 100) String model, @Min(1980) @Max(2100) int year,
                             @NotNull SeatLayout layout, @Min(5) @Max(20) int rowCount, Boolean active,
                             /** y2: YES, NO or null (not stated) */ @jakarta.validation.constraints.Pattern(regexp = "YES|NO") String wheelchairSpace,
                             @jakarta.validation.constraints.Pattern(regexp = "YES|NO") String rampOrLift) { }

    public record StopItem(@NotNull UUID terminalId, @NotNull LocalDateTime arrivalAt, @NotNull LocalDateTime departureAt) { }

    public record FareItem(@Min(0) int fromSeq, @Min(1) int toSeq, @NotNull @DecimalMin("0.01") BigDecimal price) { }

    public record TripRequest(@NotNull UUID busId, @NotBlank @Size(max = 40) String code,
                              @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
                              @NotNull @Size(min = 2, max = 20) List<@Valid StopItem> stops,
                              @NotNull @Size(min = 1, max = 200) List<@Valid FareItem> fares) { }

    public record ScheduleStopItem(@NotNull UUID terminalId, @Min(0) int arrivalOffsetMinutes,
                                   @Min(0) int departureOffsetMinutes) { }

    public record ScheduleRequest(@NotNull UUID busId, @NotBlank @Size(max = 40) String code,
                                  @NotBlank @Pattern(regexp = "[A-Z]{3}") String currency,
                                  @NotNull List<DayOfWeek> weekdays, @NotNull LocalTime departureTime,
                                  @NotNull LocalDate validFrom, LocalDate validTo, @NotNull Integer horizonDays,
                                  @NotNull @Size(min = 2, max = 20) List<@Valid ScheduleStopItem> stops,
                                  @NotNull @Size(min = 1, max = 200) List<@Valid FareItem> fares,
                                  Long expectedVersion) { }

    public record RejectRequest(@NotBlank @Size(max = 500) String reason) { }

    /** Agent identity (BUS-COMPLIANCE-CONTRACT.md section 1). Every field is required: one gap closes bus sales. */
    public record AgentProfileRequest(@NotBlank @Size(max = 200) String tradeName, @NotBlank @Size(max = 500) String address,
                                      @NotBlank @Size(max = 100) String authorizationNumber,
                                      @NotBlank @Size(max = 100) String taxOffice,
                                      @NotBlank @Pattern(regexp = "\\d{10,11}") String taxNumber,
                                      @NotBlank @Pattern(regexp = "\\d{16}") String mersisNumber,
                                      @NotBlank @Size(max = 30) String phone,
                                      @NotBlank @Email @Size(max = 200) String email) { }

    public record AgentProfileResponse(String tradeName, String address, String authorizationNumber, String taxOffice,
                                       String taxNumber, String mersisNumber, String phone, String email,
                                       boolean complete, UUID updatedBy, Instant updatedAt) {
        public static AgentProfileResponse of(AgentProfile p) {
            if (p == null) return new AgentProfileResponse(null, null, null, null, null, null, null, null, false, null, null);
            return new AgentProfileResponse(p.tradeName, p.address, p.authorizationNumber, p.taxOffice, p.taxNumber,
                    p.mersisNumber, p.phone, p.email, p.complete(), p.updatedBy, p.updatedAt);
        }
    }

    public record PassengerItem(@Min(1) int seatNo, @NotBlank @Size(min = 2, max = 150) String name,
                                @NotNull Gender gender, @NotBlank @Size(max = 10) String identityType,
                                @NotBlank @Size(max = 30) String identityNumber, @Size(max = 2) String nationality,
                                Boolean disabled, LocalDate birthDate, @Size(max = 150) String guardianName,
                                @Size(max = 30) String guardianPhone, Integer guardianSeatNo) {
        public PassengerItem(int seatNo, String name, Gender gender, String identityType, String identityNumber,
                             String nationality) {
            this(seatNo, name, gender, identityType, identityNumber, nationality, null);
        }

        public PassengerItem(int seatNo, String name, Gender gender, String identityType, String identityNumber,
                             String nationality, Boolean disabled) {
            this(seatNo, name, gender, identityType, identityNumber, nationality, disabled, null, null, null, null);
        }
    }

    /** contactPhone/contactEmail/kvkkConsent: BUS-COMPLIANCE section 3, required for new holds (checked in HoldService). */
    public record HoldRequest(@NotNull UUID tripId, @Min(0) int fromSeq, @Min(1) int toSeq,
                              @NotNull @Size(min = 1, max = 5) List<@Valid PassengerItem> passengers,
                              @NotNull UUID principalUserId, @NotBlank @Size(max = 100) String idempotencyKey,
                              @Size(max = 100) String orderCorrelationId,
                              @Size(max = 30) String contactPhone, @Size(max = 200) String contactEmail,
                              Boolean kvkkConsent) {
        public HoldRequest(UUID tripId, int fromSeq, int toSeq, List<PassengerItem> passengers, UUID principalUserId,
                           String idempotencyKey, String orderCorrelationId) {
            this(tripId, fromSeq, toSeq, passengers, principalUserId, idempotencyKey, orderCorrelationId, null, null, null);
        }
    }

    // ---- responses ----

    public record TerminalResponse(UUID id, String city, String name, boolean active) {
        public static TerminalResponse of(Terminal t) { return new TerminalResponse(t.id, t.city, t.name, t.active); }
    }

    public record BusResponse(UUID id, UUID organizationId, String plateNumber, String brand, String model, int year,
                              SeatLayout layout, int rowCount, int seatCount, boolean active, boolean sellable,
                              List<DocumentType> missingDocuments, Instant createdAt, Instant updatedAt,
                              String wheelchairSpace, String rampOrLift) {
        public static BusResponse of(Bus b, boolean sellable, List<DocumentType> missing) {
            return new BusResponse(b.id, b.organizationId, b.plateNumber, b.brand, b.model, b.year, b.layout,
                    b.rowCount, b.seatCount, b.active, sellable, missing, b.createdAt, b.updatedAt, b.wheelchairSpace, b.rampOrLift);
        }
    }

    public record StopResponse(int seq, UUID terminalId, String city, String terminalName,
                               LocalDateTime arrivalAt, LocalDateTime departureAt) { }

    public record FareResponse(int fromSeq, int toSeq, BigDecimal price) { }

    public record TripResponse(UUID id, UUID organizationId, UUID busId, String code, TripStatus status,
                               String currency, List<StopResponse> stops, List<FareResponse> fares,
                               long soldSeats, int seatCount, UUID scheduleId) { }

    public record ScheduleStopResponse(int seq, UUID terminalId, String city, String terminalName,
                                       int arrivalOffsetMinutes, int departureOffsetMinutes) { }

    public record ScheduleResponse(UUID id, UUID organizationId, UUID busId, String code, String currency,
                                   List<DayOfWeek> weekdays, String departureTime, LocalDate validFrom,
                                   LocalDate validTo, int horizonDays, boolean active, Long version,
                                   List<ScheduleStopResponse> stops, List<FareResponse> fares,
                                   List<LocalDateTime> nextDepartures, long generatedCount) { }

    /** Counters of one generator run. Fields that do not apply to buses stay 0. */
    public record ScheduleSummary(int created, int updated, int skippedExisting, int skippedManual, int skippedPast) {
        public static final ScheduleSummary ZERO = new ScheduleSummary(0, 0, 0, 0, 0);

        public ScheduleSummary plus(ScheduleSummary o) {
            return new ScheduleSummary(created + o.created, updated + o.updated, skippedExisting + o.skippedExisting,
                    skippedManual + o.skippedManual, skippedPast + o.skippedPast);
        }
    }

    public record ScheduleResult(ScheduleResponse schedule, ScheduleSummary summary) { }

    public record ScheduleOnly(ScheduleResponse schedule) { }

    public record DocumentResponse(UUID id, UUID organizationId, UUID busId, DocumentType type,
                                   String documentNumber, LocalDate validUntil, DocumentStatus status,
                                   String rejectReason, UUID reviewedBy, Instant reviewedAt, String fileName,
                                   String contentType, long sizeBytes, UUID uploadedBy,
                                   Instant createdAt, Instant updatedAt,
                                   AuthorizationType authorizationType, String authorizationNumber) {
        public static DocumentResponse of(BusDocument d) {
            return new DocumentResponse(d.id, d.organizationId, d.busId, d.type, d.documentNumber, d.validUntil,
                    d.status, d.rejectReason, d.reviewedBy, d.reviewedAt, d.fileName, d.contentType, d.sizeBytes,
                    d.uploadedBy, d.createdAt, d.updatedAt, d.authorizationType, d.authorizationNumber);
        }
    }

    /** organizationDeleted: auth-service answered without this organization (w1), the admin list says "Silinmiş işletme". */
    public record AdminDocumentResponse(DocumentResponse document, String organizationName, String busLabel, boolean organizationDeleted) { }

    public record AdminBusResponse(BusResponse bus, String organizationName) { }

    public record PartnerStatus(boolean sellable, List<DocumentType> missingOrgDocuments, boolean salesEnabled) { }

    /**
     * identityNumber is masked for customers and full for the partner manifest and admin. guardianName (3.1): the
     * "Veli" line of the e-ticket, null for adults and old tickets. Birth date and guardian phone stay out on purpose.
     */
    public record TicketResponse(UUID id, int seatNo, String passengerName, Gender gender, BigDecimal price,
                                 BookingStatus status, String identityType, String identityNumber, String nationality,
                                 boolean disabled, String guardianName) { }

    /** contactPhone/contactEmail are null on bookings sold before BUS-COMPLIANCE section 3. */
    public record BookingResponse(UUID id, UUID organizationId, UUID customerId, UUID tripId, int fromSeq, int toSeq,
                                  String currency, BigDecimal totalAmount, BookingStatus status,
                                  Instant holdExpiresAt, LocalDateTime boardingAt, List<TicketResponse> tickets,
                                  Instant createdAt, String contactPhone, String contactEmail) { }

    public record TripOffer(UUID tripId, UUID organizationId, String companyName, String code, int fromSeq, int toSeq,
                            UUID fromTerminalId, UUID toTerminalId, String fromCity, String toCity,
                            LocalDateTime departureAt, LocalDateTime arrivalAt, BigDecimal price, String currency,
                            int availableSeats, String busBrand, String busModel, SeatLayout layout,
                            String fromTerminalName, String toTerminalName, List<TripStopView> stops,
                            /** y2: the company's statement for this bus, YES / NO / null = not stated */ String wheelchairSpace, String rampOrLift) { }

    /** One stop of a trip in order; arrivalAt is null at the first stop, departureAt at the last (local time). */
    public record TripStopView(int seq, String city, String terminalName, LocalDateTime arrivalAt,
                               LocalDateTime departureAt) { }

    /** One day of the bus low-fare strip; minPrice/currency are null and trips 0 when nothing is sellable. */
    public record BusFareDay(LocalDate date, BigDecimal minPrice, String currency, int trips) { }

    /**
     * TRIP-BUDGET-CONTRACT (D141): one leg of a city's cheapest trip, price per seat (every passenger has a seat).
     * arrivesLate: an outbound leg that arrives after the check-in day (no same-day arrival exists).
     */
    public record Leg(UUID tripId, int fromSeq, int toSeq, String companyName, LocalDateTime departureAt,
                      LocalDateTime arrivalAt, BigDecimal price, String currency, int availableSeats, boolean arrivesLate) {
        public static Leg of(TripOffer o, boolean late) {
            return new Leg(o.tripId(), o.fromSeq(), o.toSeq(), o.companyName(), o.departureAt(), o.arrivalAt(), o.price(),
                    o.currency(), o.availableSeats(), late);
        }
    }

    /** D141: out = origin to city on the check-in day, back = city to origin on the check-out day; null = none. */
    public record CityTrips(String city, Leg out, Leg back) { }

    public record SeatState(int seatNo, boolean available, Gender occupantGender) { }

    /**
     * seats: occupancy; allowMixedGenderNeighbours: the company's seat rule (section 4) for the UI hint; saleInfo: the
     * pre-contract information shown before payment (section 6.1).
     */
    public record SeatMap(UUID tripId, SeatLayout layout, int rowCount, int fromSeq, int toSeq,
                          List<SeatState> seats, boolean allowMixedGenderNeighbours, SaleInfo saleInfo) { }

    /**
     * BUS-COMPLIANCE-CONTRACT.md section 6.1: carrier name and authorization number, the seller (Waylo as agent) line.
     * Null fields when the data is missing (sales are closed then anyway).
     */
    public record SaleInfo(String carrierName, String carrierAuthorizationType, String carrierAuthorizationNumber,
                           String agentTradeName, String agentMersisNumber, String agentAuthorizationNumber,
                           String agentAddress, String carrierAddress) { }

    /**
     * Partner bus settings (BUS-COMPLIANCE-CONTRACT.md section 4, 10.2 d). address is the carrier's address for the e-ticket:
     * null on a PUT leaves it as it is, an empty string clears it.
     */
    public record CompanySettings(boolean allowMixedGenderNeighbours, String address, String petRule) {
        public CompanySettings(boolean allowMixedGenderNeighbours, String address) { this(allowMixedGenderNeighbours, address, null); }
    }

    /**
     * One seat on the carrier's trip manifest (BUS-COMPLIANCE-CONTRACT.md section 7, for U-ETDS): full identity,
     * contact of the booking, disability flag, booking time and the ticket status (cancellations show at once).
     * companySale (DECISIONS-3112 3.3): a seat the company sold itself, "Firma satışı"; bookingId, identity and price
     * are null then, passengerName is the company's optional note name.
     */
    public record ManifestRow(UUID ticketId, UUID bookingId, int seatNo, String passengerName, Gender gender,
                              String identityType, String identityNumber, String nationality, boolean disabled,
                              String contactPhone, String contactEmail, String boardingStop, String alightingStop,
                              BigDecimal price, BookingStatus status, Instant bookedAt,
                              Integer age, String guardianName, String guardianPhone, boolean companySale) { }

    /** closedSeats: s3-otobus-firmasi-3, seats the company closed without a passenger name; no passengers, listed apart. */
    public record TripManifest(UUID tripId, String code, LocalDateTime departureAt, TripStatus tripStatus,
                               List<ManifestRow> rows, List<Integer> closedSeats) { }

    /**
     * E-ticket (BUS-COMPLIANCE-CONTRACT.md section 6.2): the booking with masked identities, a ticket number per seat
     * (ticket id) and the booking PNR, the boarding and alighting stops, the carrier and the agent (Waylo) data.
     */
    public record ETicket(BookingResponse booking, String pnr, String boardingStop, LocalDateTime boardingAt,
                          String alightingStop, LocalDateTime arrivalAt, SaleInfo sale, String agentTaxOffice,
                          String agentTaxNumber) { }

    public record HoldDto(UUID holdId, UUID organizationId, UUID tripId, int fromSeq, int toSeq,
                          UUID fromTerminalId, UUID toTerminalId, String fromCity, String toCity,
                          String fromTerminalName, String toTerminalName, String companyName,
                          LocalDateTime boardingAt, LocalDateTime arrivalAt, List<Integer> seatNos,
                          String currency, BigDecimal totalAmount, BookingStatus status, Instant expiresAt) { }

    public static LocalDateTime local(Instant i) {
        return LocalDateTime.ofInstant(i, com.waylo.busservice.config.BusSettings.ZONE);
    }
}
