package com.waylo.flightseatinventoryservice.domain;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Hold of a paid-supplier (DUFFEL) offer for one passenger (DUFFEL-ADAPTER-CONTRACT.md 3.1). */
@Entity
@Table(name = "supplier_holds")
public class SupplierHold {

    public enum Status { HELD, CONFIRMED, CANCELLED, EXPIRED, TICKETING_UNKNOWN, FAILED, TICKETING_REVIEW }

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "supplier", nullable = false, length = 20)
    private String supplier;

    @Column(name = "idempotency_key", nullable = false, length = 100, updatable = false)
    private String idempotencyKey;

    @Column(name = "order_correlation_id", length = 100)
    private String orderCorrelationId;

    @Column(name = "principal_user_id", nullable = false)
    private UUID principalUserId;

    @Column(name = "duffel_offer_id", nullable = false, length = 80)
    private String duffelOfferId;

    @Column(name = "duffel_order_id", length = 80)
    private String duffelOrderId;

    @Column(name = "duffel_passenger_id", length = 80)
    private String duffelPassengerId;

    @Column(name = "passenger_given_name", nullable = false, length = 80)
    private String passengerGivenName;

    @Column(name = "passenger_family_name", nullable = false, length = 80)
    private String passengerFamilyName;

    @Column(name = "passenger_title", nullable = false, length = 4)
    private String passengerTitle;

    @Column(name = "passenger_gender", nullable = false, length = 1)
    private String passengerGender;

    @Column(name = "passenger_born_on", nullable = false)
    private LocalDate passengerBornOn;

    @Column(name = "passenger_email", nullable = false, length = 254)
    private String passengerEmail;

    @Column(name = "passenger_phone", nullable = false, length = 20)
    private String passengerPhone;

    @Column(name = "passport_number", length = 30)
    private String passportNumber;

    @Column(name = "passport_last3", length = 3)
    private String passportLast3;

    @Column(name = "passport_country", length = 2)
    private String passportCountry;

    @Column(name = "passport_expiry")
    private LocalDate passportExpiry;

    @Column(name = "itinerary_json", nullable = false, columnDefinition = "TEXT")
    private String itineraryJson;

    @Column(name = "conditions_of_carriage_url", length = 500)
    private String conditionsOfCarriageUrl;

    /** D110: seats booked with the hold (JSON list, see V10); null without seats. */
    @Column(name = "seat_services_json", columnDefinition = "TEXT")
    private String seatServicesJson;

    @Column(name = "seats_refused", nullable = false)
    private boolean seatsRefused;

    /** D112: every passenger (JSON list, see V11); null on old one-passenger holds. */
    @Column(name = "passengers_json", columnDefinition = "TEXT")
    private String passengersJson;

    /** D112: the offer's cabin; null on old holds (ECONOMY). */
    @Column(name = "cabin", length = 20)
    private String cabin;

    @Column(name = "airline", nullable = false, length = 100)
    private String airline;

    @Column(name = "flight_number", nullable = false, length = 10)
    private String flightNumber;

    @Column(name = "departure_airport", nullable = false, length = 3)
    private String departureAirport;

    @Column(name = "arrival_airport", nullable = false, length = 3)
    private String arrivalAirport;

    @Column(name = "departure_time", nullable = false)
    private Instant departureTime;

    @Column(name = "arrival_time", nullable = false)
    private Instant arrivalTime;

    @Column(name = "international", nullable = false)
    private boolean international;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "TRY";

    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;

    @Column(name = "supplier_currency", nullable = false, length = 3)
    private String supplierCurrency;

    @Column(name = "supplier_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal supplierAmount;

    @Column(name = "supplier_paid_amount", precision = 12, scale = 2)
    private BigDecimal supplierPaidAmount;

    @Column(name = "fx_rate", nullable = false, precision = 14, scale = 6)
    private BigDecimal fxRate;

    @Column(name = "fx_date", nullable = false)
    private LocalDate fxDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private Status status;

    @Column(name = "hold_expires_at", nullable = false)
    private Instant holdExpiresAt;

    @Column(name = "pnr", length = 20)
    private String pnr;

    @Column(name = "ticket_numbers", length = 400)
    private String ticketNumbers;

    @Column(name = "refund_quote_id", length = 80)
    private String refundQuoteId;

    @Column(name = "refund_amount", precision = 12, scale = 2)
    private BigDecimal refundAmount;

    @Column(name = "refund_currency", length = 3)
    private String refundCurrency;

    @Column(name = "refund_to", length = 30)
    private String refundTo;

    @Column(name = "refund_try", precision = 12, scale = 2)
    private BigDecimal refundTry;

    @Column(name = "refund_quote_expires_at")
    private Instant refundQuoteExpiresAt;

    @Column(name = "ticketing_started_at")
    private Instant ticketingStartedAt;

    @Column(name = "ticketing_failure_code", length = 40)
    private String ticketingFailureCode;

    @Column(name = "ticketing_notified", nullable = false)
    private boolean ticketingNotified = true;

    @Column(name = "ticket_pay_attempts", nullable = false)
    private int ticketPayAttempts;

    @Column(name = "supplier_credit_pending", nullable = false)
    private boolean supplierCreditPending;

    @Column(name = "ticketing_late_warned_at")
    private Instant ticketingLateWarnedAt;

    @Column(name = "ticketing_checked_at")
    private Instant ticketingCheckedAt;

    @Version
    @Column(name = "version", nullable = false)
    private long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    @PreUpdate
    void touch() { this.updatedAt = Instant.now(); }

    public UUID getId() { return id; }
    public void setId(UUID v) { this.id = v; }
    public String getSupplier() { return supplier; }
    public void setSupplier(String v) { this.supplier = v; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String v) { this.idempotencyKey = v; }
    public String getOrderCorrelationId() { return orderCorrelationId; }
    public void setOrderCorrelationId(String v) { this.orderCorrelationId = v; }
    public UUID getPrincipalUserId() { return principalUserId; }
    public void setPrincipalUserId(UUID v) { this.principalUserId = v; }
    public String getDuffelOfferId() { return duffelOfferId; }
    public void setDuffelOfferId(String v) { this.duffelOfferId = v; }
    public String getDuffelOrderId() { return duffelOrderId; }
    public void setDuffelOrderId(String v) { this.duffelOrderId = v; }
    public String getDuffelPassengerId() { return duffelPassengerId; }
    public void setDuffelPassengerId(String v) { this.duffelPassengerId = v; }
    public String getPassengerGivenName() { return passengerGivenName; }
    public void setPassengerGivenName(String v) { this.passengerGivenName = v; }
    public String getPassengerFamilyName() { return passengerFamilyName; }
    public void setPassengerFamilyName(String v) { this.passengerFamilyName = v; }
    public String getPassengerTitle() { return passengerTitle; }
    public void setPassengerTitle(String v) { this.passengerTitle = v; }
    public String getPassengerGender() { return passengerGender; }
    public void setPassengerGender(String v) { this.passengerGender = v; }
    public LocalDate getPassengerBornOn() { return passengerBornOn; }
    public void setPassengerBornOn(LocalDate v) { this.passengerBornOn = v; }
    public String getPassengerEmail() { return passengerEmail; }
    public void setPassengerEmail(String v) { this.passengerEmail = v; }
    public String getPassengerPhone() { return passengerPhone; }
    public void setPassengerPhone(String v) { this.passengerPhone = v; }
    public String getPassportNumber() { return passportNumber; }
    /** Stores the number and its last three characters (kept for display after the number is dropped). */
    public void setPassportNumber(String v) {
        this.passportNumber = v;
        if (v != null) this.passportLast3 = v.length() <= 3 ? v : v.substring(v.length() - 3);
    }
    /** Data minimisation: the full number is dropped once Duffel has it or the hold ends; last3 stays. */
    public void dropPassportNumber() { this.passportNumber = null; }
    public String getPassportLast3() { return passportLast3; }
    public String getPassportCountry() { return passportCountry; }
    public void setPassportCountry(String v) { this.passportCountry = v; }
    public LocalDate getPassportExpiry() { return passportExpiry; }
    public void setPassportExpiry(LocalDate v) { this.passportExpiry = v; }
    public String getItineraryJson() { return itineraryJson; }
    public void setItineraryJson(String v) { this.itineraryJson = v; }
    public String getSeatServicesJson() { return seatServicesJson; }
    public void setSeatServicesJson(String v) { this.seatServicesJson = v; }
    public boolean isSeatsRefused() { return seatsRefused; }
    public void setSeatsRefused(boolean v) { this.seatsRefused = v; }
    public String getPassengersJson() { return passengersJson; }
    public void setPassengersJson(String v) { this.passengersJson = v; }
    public String getCabin() { return cabin; }
    public void setCabin(String v) { this.cabin = v; }
    public String getConditionsOfCarriageUrl() { return conditionsOfCarriageUrl; }
    public void setConditionsOfCarriageUrl(String v) { this.conditionsOfCarriageUrl = v; }
    public String getAirline() { return airline; }
    public void setAirline(String v) { this.airline = v; }
    public String getFlightNumber() { return flightNumber; }
    public void setFlightNumber(String v) { this.flightNumber = v; }
    public String getDepartureAirport() { return departureAirport; }
    public void setDepartureAirport(String v) { this.departureAirport = v; }
    public String getArrivalAirport() { return arrivalAirport; }
    public void setArrivalAirport(String v) { this.arrivalAirport = v; }
    public Instant getDepartureTime() { return departureTime; }
    public void setDepartureTime(Instant v) { this.departureTime = v; }
    public Instant getArrivalTime() { return arrivalTime; }
    public void setArrivalTime(Instant v) { this.arrivalTime = v; }
    public boolean isInternational() { return international; }
    public void setInternational(boolean v) { this.international = v; }
    public String getCurrency() { return currency; }
    public void setCurrency(String v) { this.currency = v; }
    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal v) { this.totalAmount = v; }
    public String getSupplierCurrency() { return supplierCurrency; }
    public void setSupplierCurrency(String v) { this.supplierCurrency = v; }
    public BigDecimal getSupplierAmount() { return supplierAmount; }
    public void setSupplierAmount(BigDecimal v) { this.supplierAmount = v; }
    public BigDecimal getSupplierPaidAmount() { return supplierPaidAmount; }
    public void setSupplierPaidAmount(BigDecimal v) { this.supplierPaidAmount = v; }
    public BigDecimal getFxRate() { return fxRate; }
    public void setFxRate(BigDecimal v) { this.fxRate = v; }
    public LocalDate getFxDate() { return fxDate; }
    public void setFxDate(LocalDate v) { this.fxDate = v; }
    public Status getStatus() { return status; }
    public void setStatus(Status v) { this.status = v; }
    public Instant getHoldExpiresAt() { return holdExpiresAt; }
    public void setHoldExpiresAt(Instant v) { this.holdExpiresAt = v; }
    public String getPnr() { return pnr; }
    public void setPnr(String v) { this.pnr = v; }
    public String getTicketNumbers() { return ticketNumbers; }
    public void setTicketNumbers(String v) { this.ticketNumbers = v; }
    public String getRefundQuoteId() { return refundQuoteId; }
    public void setRefundQuoteId(String v) { this.refundQuoteId = v; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal v) { this.refundAmount = v; }
    public String getRefundCurrency() { return refundCurrency; }
    public void setRefundCurrency(String v) { this.refundCurrency = v; }
    public String getRefundTo() { return refundTo; }
    public void setRefundTo(String v) { this.refundTo = v; }
    public BigDecimal getRefundTry() { return refundTry; }
    public void setRefundTry(BigDecimal v) { this.refundTry = v; }
    public Instant getRefundQuoteExpiresAt() { return refundQuoteExpiresAt; }
    public void setRefundQuoteExpiresAt(Instant v) { this.refundQuoteExpiresAt = v; }
    public Instant getTicketingStartedAt() { return ticketingStartedAt; }
    public void setTicketingStartedAt(Instant v) { this.ticketingStartedAt = v; }
    public String getTicketingFailureCode() { return ticketingFailureCode; }
    public void setTicketingFailureCode(String v) { this.ticketingFailureCode = v; }
    public boolean isTicketingNotified() { return ticketingNotified; }
    public void setTicketingNotified(boolean v) { this.ticketingNotified = v; }
    public int getTicketPayAttempts() { return ticketPayAttempts; }
    public void setTicketPayAttempts(int v) { this.ticketPayAttempts = v; }
    public boolean isSupplierCreditPending() { return supplierCreditPending; }
    public void setSupplierCreditPending(boolean v) { this.supplierCreditPending = v; }
    public Instant getTicketingLateWarnedAt() { return ticketingLateWarnedAt; }
    public void setTicketingLateWarnedAt(Instant v) { this.ticketingLateWarnedAt = v; }
    public Instant getTicketingCheckedAt() { return ticketingCheckedAt; }
    public void setTicketingCheckedAt(Instant v) { this.ticketingCheckedAt = v; }
    public long getVersion() { return version; }

    /**
     * Copies what JPA changed on the managed copy (version, @PreUpdate timestamp) back onto this detached object, so a
     * second save of the same object outside a transaction is not a stale-version update (fox verify103).
     */
    public void syncFrom(SupplierHold saved) {
        this.version = saved.version;
        this.updatedAt = saved.updatedAt;
        this.createdAt = saved.createdAt;
    }
    public Instant getCreatedAt() { return createdAt; }
}
