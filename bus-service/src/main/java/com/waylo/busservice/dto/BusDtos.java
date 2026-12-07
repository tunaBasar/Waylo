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
                             @NotNull SeatLayout layout, @Min(5) @Max(20) int rowCount, Boolean active) { }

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

    public record PassengerItem(@Min(1) int seatNo, @NotBlank @Size(min = 2, max = 150) String name,
                                @NotNull Gender gender, @NotBlank @Size(max = 10) String identityType,
                                @NotBlank @Size(max = 30) String identityNumber, @Size(max = 2) String nationality) { }

    public record HoldRequest(@NotNull UUID tripId, @Min(0) int fromSeq, @Min(1) int toSeq,
                              @NotNull @Size(min = 1, max = 5) List<@Valid PassengerItem> passengers,
                              @NotNull UUID principalUserId, @NotBlank @Size(max = 100) String idempotencyKey,
                              @Size(max = 100) String orderCorrelationId) { }

    // ---- responses ----

    public record TerminalResponse(UUID id, String city, String name, boolean active) {
        public static TerminalResponse of(Terminal t) { return new TerminalResponse(t.id, t.city, t.name, t.active); }
    }

    public record BusResponse(UUID id, UUID organizationId, String plateNumber, String brand, String model, int year,
                              SeatLayout layout, int rowCount, int seatCount, boolean active, boolean sellable,
                              List<DocumentType> missingDocuments, Instant createdAt, Instant updatedAt) {
        public static BusResponse of(Bus b, boolean sellable, List<DocumentType> missing) {
            return new BusResponse(b.id, b.organizationId, b.plateNumber, b.brand, b.model, b.year, b.layout,
                    b.rowCount, b.seatCount, b.active, sellable, missing, b.createdAt, b.updatedAt);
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
                                   Instant createdAt, Instant updatedAt) {
        public static DocumentResponse of(BusDocument d) {
            return new DocumentResponse(d.id, d.organizationId, d.busId, d.type, d.documentNumber, d.validUntil,
                    d.status, d.rejectReason, d.reviewedBy, d.reviewedAt, d.fileName, d.contentType, d.sizeBytes,
                    d.uploadedBy, d.createdAt, d.updatedAt);
        }
    }

    public record AdminDocumentResponse(DocumentResponse document, String organizationName, String busLabel) { }

    public record AdminBusResponse(BusResponse bus, String organizationName) { }

    public record PartnerStatus(boolean sellable, List<DocumentType> missingOrgDocuments, boolean salesEnabled) { }

    /** identityNumber is masked for customers and full for the partner manifest and admin. */
    public record TicketResponse(UUID id, int seatNo, String passengerName, Gender gender, BigDecimal price,
                                 BookingStatus status, String identityType, String identityNumber, String nationality) { }

    public record BookingResponse(UUID id, UUID organizationId, UUID customerId, UUID tripId, int fromSeq, int toSeq,
                                  String currency, BigDecimal totalAmount, BookingStatus status,
                                  Instant holdExpiresAt, LocalDateTime boardingAt, List<TicketResponse> tickets,
                                  Instant createdAt) { }

    public record TripOffer(UUID tripId, UUID organizationId, String companyName, String code, int fromSeq, int toSeq,
                            UUID fromTerminalId, UUID toTerminalId, String fromCity, String toCity,
                            LocalDateTime departureAt, LocalDateTime arrivalAt, BigDecimal price, String currency,
                            int availableSeats, String busBrand, String busModel, SeatLayout layout,
                            String fromTerminalName, String toTerminalName, List<TripStopView> stops) { }

    /** One stop of a trip in order; arrivalAt is null at the first stop, departureAt at the last (local time). */
    public record TripStopView(int seq, String city, String terminalName, LocalDateTime arrivalAt,
                               LocalDateTime departureAt) { }

    /** One day of the bus low-fare strip; minPrice/currency are null and trips 0 when nothing is sellable. */
    public record BusFareDay(LocalDate date, BigDecimal minPrice, String currency, int trips) { }

    public record SeatState(int seatNo, boolean available, Gender occupantGender) { }

    public record SeatMap(UUID tripId, SeatLayout layout, int rowCount, int fromSeq, int toSeq,
                          List<SeatState> seats) { }

    public record HoldDto(UUID holdId, UUID organizationId, UUID tripId, int fromSeq, int toSeq,
                          UUID fromTerminalId, UUID toTerminalId, String fromCity, String toCity,
                          String fromTerminalName, String toTerminalName, String companyName,
                          LocalDateTime boardingAt, LocalDateTime arrivalAt, List<Integer> seatNos,
                          String currency, BigDecimal totalAmount, BookingStatus status, Instant expiresAt) { }

    public static LocalDateTime local(Instant i) {
        return LocalDateTime.ofInstant(i, com.waylo.busservice.config.BusSettings.ZONE);
    }
}
