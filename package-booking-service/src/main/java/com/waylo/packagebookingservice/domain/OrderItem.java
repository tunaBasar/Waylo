package com.waylo.packagebookingservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Siparis kalemi. PRODUCT-ARCHITECTURE.md SS5: OrderItem(vertical, supplierOrganizationId,
 * productRef, fulfillmentRef, commercialSnapshot). commercialSnapshot burada tipli alanlara
 * acilmistir (description/unitAmount/quantity/currency), JSONB kullanilmaz (repo genelinde
 * JSONB kolon ornegi yok).
 *
 * fulfillmentRef, dikeyin fulfillment kaydina (orn. ileride hotel-service reservation) isaret
 * eder; bugun hotel-service'te reservation modeli olmadigi icin null kalir (hotel
 * hold/reservation modelleri planli degil).
 */
@Entity
@Table(name = "order_items")
public class OrderItem {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "order_id", nullable = false, updatable = false)
    private UUID orderId;

    @Enumerated(EnumType.STRING)
    @Column(name = "vertical", nullable = false, length = 20)
    private OrderItemVertical vertical;

    @Column(name = "supplier_organization_id")
    private UUID supplierOrganizationId;

    @Column(name = "product_ref", nullable = false)
    private UUID productRef;

    @Column(name = "fulfillment_ref")
    private UUID fulfillmentRef;

    @Column(name = "description", nullable = false, length = 500)
    private String description;

    @Column(name = "unit_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal unitAmount;

    @Column(name = "quantity", nullable = false)
    private int quantity;

    @Column(name = "currency", nullable = false, length = 3, columnDefinition = "bpchar(3)")
    private String currency;

    @Column(name = "check_in")
    private LocalDate checkIn;

    @Column(name = "check_out")
    private LocalDate checkOut;

    @Column(name = "pickup_at") private LocalDateTime pickupAt;
    @Column(name = "return_at") private LocalDateTime returnAt;

    @Column(name = "flight_number", length = 10) private String flightNumber;
    @Column(name = "departure_at") private Instant departureAt;
    @Column(name = "arrival_at") private Instant arrivalAt;
    @Column(name = "seat_number", length = 200) private String seatNumber;
    /** D110: TRY hold price of Duffel seats refused at ticketing (V25); null when none. */
    @Column(name = "seat_refund_amount", precision = 12, scale = 2) private BigDecimal seatRefundAmount;
    @Column(name = "passenger_first_name", length = 80) private String passengerFirstName;
    @Column(name = "passenger_last_name", length = 80) private String passengerLastName;
    @Column(name = "passenger_identity_type", length = 10) private String passengerIdentityType;
    @Column(name = "passenger_identity_number", length = 30) private String passengerIdentityNumber;
    @Column(name = "passenger_nationality", length = 2) private String passengerNationality;
    @Column(name = "adults") private Integer adults;
    @Column(name = "children_count") private Integer childrenCount;
    @Column(name = "pnr", length = 20) private String pnr;
    @Column(name = "ticket_number", length = 400) private String ticketNumber;
    @Column(name = "supplier", length = 20) private String supplier;
    @Column(name = "supplier_order_ref", length = 100) private String supplierOrderRef;

    @Column(name = "gross_amount", precision = 12, scale = 2) private BigDecimal grossAmount;
    @Column(name = "discount_amount", nullable = false, precision = 12, scale = 2) private BigDecimal discountAmount = BigDecimal.ZERO;
    @Column(name = "discount_funded_by", length = 20) private String discountFundedBy;
    @Column(name = "net_amount", precision = 12, scale = 2) private BigDecimal netAmount;
    @Column(name = "tax_amount", precision = 12, scale = 2) private BigDecimal taxAmount;
    @Column(name = "tax_lines_json") private String taxLinesJson;
    /** D121: [{adults, childrenAges}] per room as the hotel split the group at the hold; null on old rows and other verticals. */
    @Column(name = "room_guests_json") private String roomGuestsJson;
    @Column(name = "promo_code", length = 50) private String promoCode;

    /** Policy snapshot taken at order creation, never re-read (CANCELLATION-CONTRACT.md). */
    @Column(name = "cancellation_policy", nullable = false, length = 20) private String cancellationPolicy = "FREE_CANCELLATION";
    @Column(name = "cancel_free_hours_before") private Integer cancelFreeHoursBefore;
    /** REFUND | NO_REFUND | NO_SHOW | OPEN_TICKET (late bus cancel) once the item left escrow through cancellation or the no-show job. */
    @Column(name = "cancel_outcome", length = 20) private String cancelOutcome;
    @Column(name = "refund_amount", precision = 12, scale = 2) private BigDecimal refundAmount;
    /** BUS-COMPLIANCE section 5.2: the "Açık bilet" coupon code issued for a late bus cancellation. */
    @Column(name = "open_ticket_code", length = 50) private String openTicketCode;
    /** FLIGHT-AGENT-CONTRACT.md section 1: service fee of this passenger leg, outside the subtotal (null = none). */
    @Column(name = "service_fee_amount", precision = 12, scale = 2) private BigDecimal serviceFeeAmount;
    /** FLIGHT-AGENT 1.4: cancelled by the airline or Waylo, so the service fee is refunded too. */
    @Column(name = "carrier_cancelled", nullable = false) private boolean carrierCancelled;
    /** COMPANY-CANCEL-HELP-CONTRACT (V53): CUSTOMER, SELLER (company, agency, airline) or WAYLO; null on older rows. */
    @Column(name = "cancelled_by", length = 12) private String cancelledBy;
    /** V53: the seller's or Waylo's text as the customer read it; null for a customer cancel. */
    @Column(name = "cancel_reason", length = 1000) private String cancelReason;
    @Column(name = "cancelled_at") private Instant cancelledAt;
    /** FLIGHT-AGENT 2: carrier name at the sale ("Taşıyıcı" line). */
    @Column(name = "airline_name", length = 100) private String airlineName;
    /** DUFFEL-ADAPTER-CONTRACT.md 6 (D93): international flight, no FLIGHT KDV, the exemption note instead. */
    @Column(name = "international", nullable = false) private boolean international;
    /** DUFFEL-ADAPTER-CONTRACT.md 2.5: flown segments as returned by the seat service (JSON array), null for old items. */
    @Column(name = "flight_segments_json") private String flightSegmentsJson;
    /** D112 (V27): Duffel passengers with their seats and bags, JSON; null for older items and INTERNAL. */
    @Column(name = "duffel_passengers_json", columnDefinition = "TEXT") private String duffelPassengersJson;
    /** PERSONA-FIXES 6.4 (V31): BUS passengers [{name, seat}] for the confirmation mail, no identity data; null for old rows. */
    @Column(name = "bus_passengers_json", columnDefinition = "TEXT") private String busPassengersJson;
    /** DECISIONS-3112 8.3 (V38): [{name, type}] of a TOUR item, never identity or birth date. */
    @Column(name = "tour_passengers_json", columnDefinition = "TEXT") private String tourPassengersJson;
    /** DECISIONS-3112 8 (V39): TOUR snapshot for the seller box and order documents. */
    @Column(name = "tour_id") private UUID tourId;
    @Column(name = "tour_agency_name", length = 120) private String tourAgencyName;
    @Column(name = "tour_tursab_number", length = 100) private String tourTursabNumber;
    /** V40: the tour's meeting point at the sale. */
    @Column(name = "tour_meeting_point", length = 300) private String tourMeetingPoint;
    /** V48 (TOUR-TRUST-CONTRACT 1, 3): what the buyer of the tour was shown at the sale, JSON; null on old rows. */
    @Column(name = "tour_sale_json", columnDefinition = "TEXT") private String tourSaleJson;
    @Column(name = "conditions_of_carriage_url", length = 500) private String conditionsOfCarriageUrl;
    /** fox 08.12: PENDING while a DUFFEL ticket's outcome is unknown, then TICKETED or FAILED; null otherwise. */
    @Column(name = "ticketing_status", length = 20) private String ticketingStatus;
    /** DUFFEL items have no voucher: when the loyalty earn (redeemed) event was published 24 h after departure. */
    @Column(name = "earn_event_published_at") private Instant earnEventPublishedAt;
    /** DECISIONS-3112 1: CAR scanned at pickup (escrow stays HELD), return recorded by the company, escrow released. */
    @Column(name = "picked_up_at") private Instant pickedUpAt;
    @Column(name = "return_recorded_at") private Instant returnRecordedAt;
    @Column(name = "return_released_at") private Instant returnReleasedAt;
    @Column(name = "return_release_blocked", length = 60) private String returnReleaseBlocked;
    /** fox 08.12: DUFFEL item booked with a test key (no real ticket). */
    @Column(name = "test_mode", nullable = false) private boolean testMode;
    /** LOYALTY-CONTRACT.md 3.3: points spent on this item (TL value is inside discountAmount, PLATFORM funded). */
    @Column(name = "loyalty_points") private Integer loyaltyPoints;
    /** BUS-COMPLIANCE 10.2: the promo was an open-ticket coupon from this source order, worth openTicketAmount. */
    @Column(name = "open_ticket_source_order_id") private UUID openTicketSourceOrderId;
    @Column(name = "open_ticket_amount", precision = 12, scale = 2) private BigDecimal openTicketAmount;
    /** D120: hotel of a HOTEL item, from its hold. */
    @Column(name = "hotel_id") private UUID hotelId;
    /** D120: return branch of a CAR item, from its hold (the pickup branch is productRef). */
    @Column(name = "return_branch_id") private UUID returnBranchId;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public OrderItem() {}

    public BigDecimal getSubtotal() {
        return unitAmount.multiply(BigDecimal.valueOf(quantity));
    }

    public BigDecimal getGrossAmount() { return grossAmount; }
    public void setGrossAmount(BigDecimal v) { this.grossAmount = v; }
    public BigDecimal getDiscountAmount() { return discountAmount; }
    public void setDiscountAmount(BigDecimal v) { this.discountAmount = v; }
    public String getDiscountFundedBy() { return discountFundedBy; }
    public void setDiscountFundedBy(String v) { this.discountFundedBy = v; }
    public BigDecimal getNetAmount() { return netAmount; }
    public void setNetAmount(BigDecimal v) { this.netAmount = v; }
    public BigDecimal getTaxAmount() { return taxAmount; }
    public void setTaxAmount(BigDecimal v) { this.taxAmount = v; }
    public String getTaxLinesJson() { return taxLinesJson; }
    public void setTaxLinesJson(String v) { this.taxLinesJson = v; }
    public String getRoomGuestsJson() { return roomGuestsJson; }
    public void setRoomGuestsJson(String v) { this.roomGuestsJson = v; }
    public String getPromoCode() { return promoCode; }
    public void setPromoCode(String v) { this.promoCode = v; }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public UUID getOrderId() { return orderId; }
    public void setOrderId(UUID orderId) { this.orderId = orderId; }

    public OrderItemVertical getVertical() { return vertical; }
    public void setVertical(OrderItemVertical vertical) { this.vertical = vertical; }

    public UUID getSupplierOrganizationId() { return supplierOrganizationId; }
    public void setSupplierOrganizationId(UUID supplierOrganizationId) { this.supplierOrganizationId = supplierOrganizationId; }

    public UUID getProductRef() { return productRef; }
    public void setProductRef(UUID productRef) { this.productRef = productRef; }

    public UUID getFulfillmentRef() { return fulfillmentRef; }
    public void setFulfillmentRef(UUID fulfillmentRef) { this.fulfillmentRef = fulfillmentRef; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public BigDecimal getUnitAmount() { return unitAmount; }
    public void setUnitAmount(BigDecimal unitAmount) { this.unitAmount = unitAmount; }

    public int getQuantity() { return quantity; }
    public void setQuantity(int quantity) { this.quantity = quantity; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public LocalDate getCheckIn() { return checkIn; }
    public void setCheckIn(LocalDate checkIn) { this.checkIn = checkIn; }

    public LocalDate getCheckOut() { return checkOut; }
    public void setCheckOut(LocalDate checkOut) { this.checkOut = checkOut; }
    public LocalDateTime getPickupAt() { return pickupAt; }
    public void setPickupAt(LocalDateTime pickupAt) { this.pickupAt = pickupAt; }
    public LocalDateTime getReturnAt() { return returnAt; }
    public void setReturnAt(LocalDateTime returnAt) { this.returnAt = returnAt; }

    public String getFlightNumber() { return flightNumber; }
    public void setFlightNumber(String v) { this.flightNumber = v; }
    public Instant getDepartureAt() { return departureAt; }
    public void setDepartureAt(Instant v) { this.departureAt = v; }
    public Instant getArrivalAt() { return arrivalAt; }
    public void setArrivalAt(Instant v) { this.arrivalAt = v; }
    public String getSeatNumber() { return seatNumber; }
    public void setSeatNumber(String v) { this.seatNumber = v; }
    public Integer getAdults() { return adults; }
    public void setAdults(Integer v) { this.adults = v; }
    public Integer getChildrenCount() { return childrenCount; }
    public void setChildrenCount(Integer v) { this.childrenCount = v; }
    public String getPassengerFirstName() { return passengerFirstName; }
    public void setPassengerFirstName(String v) { this.passengerFirstName = v; }
    public String getPassengerLastName() { return passengerLastName; }
    public void setPassengerLastName(String v) { this.passengerLastName = v; }
    public String getPassengerIdentityType() { return passengerIdentityType; }
    public void setPassengerIdentityType(String v) { this.passengerIdentityType = v; }
    public String getPassengerIdentityNumber() { return passengerIdentityNumber; }
    public void setPassengerIdentityNumber(String v) { this.passengerIdentityNumber = v; }
    public String getPassengerNationality() { return passengerNationality; }
    public void setPassengerNationality(String v) { this.passengerNationality = v; }
    public String getPnr() { return pnr; }
    public void setPnr(String v) { this.pnr = v; }
    public String getTicketNumber() { return ticketNumber; }
    public void setTicketNumber(String v) { this.ticketNumber = v; }
    public String getSupplier() { return supplier; }
    public void setSupplier(String v) { this.supplier = v; }
    public String getSupplierOrderRef() { return supplierOrderRef; }
    public void setSupplierOrderRef(String v) { this.supplierOrderRef = v; }

    public String getCancellationPolicy() { return cancellationPolicy; }
    public void setCancellationPolicy(String v) { this.cancellationPolicy = v; }
    public Integer getCancelFreeHoursBefore() { return cancelFreeHoursBefore; }
    public void setCancelFreeHoursBefore(Integer v) { this.cancelFreeHoursBefore = v; }
    public String getCancelOutcome() { return cancelOutcome; }
    public void setCancelOutcome(String v) { this.cancelOutcome = v; }
    public BigDecimal getRefundAmount() { return refundAmount; }
    public void setRefundAmount(BigDecimal v) { this.refundAmount = v; }
    public String getOpenTicketCode() { return openTicketCode; }
    public void setOpenTicketCode(String v) { this.openTicketCode = v; }
    public BigDecimal getServiceFeeAmount() { return serviceFeeAmount; }
    public void setServiceFeeAmount(BigDecimal v) { this.serviceFeeAmount = v; }
    public boolean isCarrierCancelled() { return carrierCancelled; }
    public void setCarrierCancelled(boolean v) { this.carrierCancelled = v; }
    public String getCancelledBy() { return cancelledBy; }
    public void setCancelledBy(String v) { this.cancelledBy = v; }
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String v) { this.cancelReason = v; }
    public Instant getCancelledAt() { return cancelledAt; }
    public void setCancelledAt(Instant v) { this.cancelledAt = v; }
    public String getAirlineName() { return airlineName; }
    public void setAirlineName(String v) { this.airlineName = v; }
    public boolean isInternational() { return international; }
    public void setInternational(boolean v) { this.international = v; }
    public String getFlightSegmentsJson() { return flightSegmentsJson; }
    public void setFlightSegmentsJson(String v) { this.flightSegmentsJson = v; }
    public String getDuffelPassengersJson() { return duffelPassengersJson; }
    public void setDuffelPassengersJson(String v) { this.duffelPassengersJson = v; }
    public String getBusPassengersJson() { return busPassengersJson; }
    public void setBusPassengersJson(String v) { this.busPassengersJson = v; }
    public String getTourPassengersJson() { return tourPassengersJson; }
    public void setTourPassengersJson(String v) { this.tourPassengersJson = v; }
    public UUID getTourId() { return tourId; }
    public void setTourId(UUID v) { this.tourId = v; }
    public String getTourAgencyName() { return tourAgencyName; }
    public void setTourAgencyName(String v) { this.tourAgencyName = v; }
    public String getTourTursabNumber() { return tourTursabNumber; }
    public void setTourTursabNumber(String v) { this.tourTursabNumber = v; }
    public String getTourMeetingPoint() { return tourMeetingPoint; }
    public void setTourMeetingPoint(String v) { this.tourMeetingPoint = v; }
    public String getTourSaleJson() { return tourSaleJson; }
    public void setTourSaleJson(String v) { this.tourSaleJson = v; }
    public String getConditionsOfCarriageUrl() { return conditionsOfCarriageUrl; }
    public void setConditionsOfCarriageUrl(String v) { this.conditionsOfCarriageUrl = v; }
    public String getTicketingStatus() { return ticketingStatus; }
    public void setTicketingStatus(String v) { this.ticketingStatus = v; }
    public Instant getEarnEventPublishedAt() { return earnEventPublishedAt; }
    public void setEarnEventPublishedAt(Instant v) { this.earnEventPublishedAt = v; }
    public Instant getPickedUpAt() { return pickedUpAt; }
    public void setPickedUpAt(Instant v) { this.pickedUpAt = v; }
    public Instant getReturnRecordedAt() { return returnRecordedAt; }
    public void setReturnRecordedAt(Instant v) { this.returnRecordedAt = v; }
    public Instant getReturnReleasedAt() { return returnReleasedAt; }
    public void setReturnReleasedAt(Instant v) { this.returnReleasedAt = v; }
    public String getReturnReleaseBlocked() { return returnReleaseBlocked; }
    public void setReturnReleaseBlocked(String v) { this.returnReleaseBlocked = v; }
    public BigDecimal getSeatRefundAmount() { return seatRefundAmount; }
    public void setSeatRefundAmount(BigDecimal v) { this.seatRefundAmount = v; }
    public boolean isTestMode() { return testMode; }
    public void setTestMode(boolean v) { this.testMode = v; }
    public Integer getLoyaltyPoints() { return loyaltyPoints; }
    public void setLoyaltyPoints(Integer v) { this.loyaltyPoints = v; }
    public UUID getOpenTicketSourceOrderId() { return openTicketSourceOrderId; }
    public void setOpenTicketSourceOrderId(UUID v) { this.openTicketSourceOrderId = v; }
    public BigDecimal getOpenTicketAmount() { return openTicketAmount; }
    public UUID getHotelId() { return hotelId; }
    public void setHotelId(UUID hotelId) { this.hotelId = hotelId; }
    public UUID getReturnBranchId() { return returnBranchId; }
    public void setReturnBranchId(UUID returnBranchId) { this.returnBranchId = returnBranchId; }
    public void setOpenTicketAmount(BigDecimal v) { this.openTicketAmount = v; }

    public Instant getCreatedAt() { return createdAt; }
}
